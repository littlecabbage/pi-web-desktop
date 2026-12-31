#[cfg(windows)]
use crate::windows::Launcher;
use anyhow::{bail, ensure, Context, Result};
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Write},
    net::TcpListener,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    thread,
    time::Duration,
};
#[cfg(unix)]
use std::{
    os::unix::fs::{DirBuilderExt, OpenOptionsExt},
    process::Child,
    time::Instant,
};
use tauri::{AppHandle, Manager};

const LAUNCHER: &str = "app/node_modules/@littlecabbage/pi-web-desktop/bin/pi-web.js";
const NODE: &str = if cfg!(windows) {
    "node/node.exe"
} else {
    "node/bin/node"
};
const DEFAULT_PORT: u16 = 30142;

fn log_file(app: &AppHandle) -> Result<File> {
    let dir = app.path().app_log_dir()?;
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    builder.mode(0o700);
    builder.recursive(true).create(&dir)?;
    let path = dir.join("server.log");
    if path.metadata().is_ok_and(|m| m.len() > 2_000_000) {
        let _ = fs::rename(&path, dir.join("server.log.old"));
    }
    let mut options = OpenOptions::new();
    #[cfg(unix)]
    options.mode(0o600);
    Ok(options.append(true).create(true).open(path)?)
}

pub fn log(app: &AppHandle, message: &str) {
    if let Ok(mut file) = log_file(app) {
        let _ = writeln!(file, "[desktop] {message}");
    }
}

fn valid_runtime(dir: &Path) -> bool {
    [
        NODE,
        LAUNCHER,
        "exit-with-app.cjs",
        "app/node_modules/@littlecabbage/pi-web-desktop/.next/BUILD_ID",
    ]
    .iter()
    .all(|file| dir.join(file).is_file())
}

#[cfg(windows)]
fn resources(_: &AppHandle) -> Result<PathBuf> {
    // The installer can rename the executable. Never use the shortcut's cwd.
    Ok(env::current_exe()?
        .parent()
        .context("找不到安装目录")?
        .to_owned())
}

#[cfg(unix)]
fn resources(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().resource_dir()?)
}

fn valid_payload_id(id: &str) -> bool {
    id.strip_prefix(env!("CARGO_PKG_VERSION"))
        .is_some_and(|suffix| suffix.is_empty() || suffix.starts_with('-'))
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b))
}

fn runtime(_app: &AppHandle, root: &Path) -> Result<PathBuf> {
    ensure!(root.join("bootstrap.cjs").is_file(), "找不到 bootstrap.cjs");
    let payload = root.join("payload");
    let id = fs::read_to_string(payload.join("payload-id"))?;
    let id = id.trim();
    ensure!(valid_payload_id(id), "运行包标识无效");
    #[cfg(windows)]
    {
        // The Windows preload stages the Next project before the CLI starts.
        ensure!(valid_runtime(&payload), "运行包不完整");
        Ok(payload)
    }
    #[cfg(unix)]
    private_runtime(_app, &payload, id)
}

// The server rotates .next secrets on launch. Never write into a signed app.
// Stage a complete copy before publishing the cache entry, even on non-APFS.
#[cfg(unix)]
fn private_runtime(app: &AppHandle, payload: &Path, id: &str) -> Result<PathBuf> {
    let root = app.path().app_cache_dir()?.join("runtime");
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&root)?;
    let dir = root.join(id);
    if valid_runtime(&dir) {
        return Ok(dir);
    }
    log(app, "Preparing private runtime");
    let stage = root.join(format!(".stage-{}", std::process::id()));
    if stage.exists() {
        fs::remove_dir_all(&stage)?;
    }
    if !Command::new("/bin/cp")
        .arg("-cR")
        .arg(payload)
        .arg(&stage)
        .status()?
        .success()
    {
        ensure!(
            Command::new("/usr/bin/ditto")
                .arg(payload)
                .arg(&stage)
                .status()?
                .success(),
            "无法复制运行包"
        );
    }
    ensure!(valid_runtime(&stage), "运行包不完整");
    if dir.exists() {
        fs::remove_dir_all(&dir)?;
    }
    fs::rename(&stage, &dir)?;
    Ok(dir)
}

fn port_candidates(previous: Option<u16>) -> impl Iterator<Item = u16> {
    // localStorage belongs to an origin, including its port. Prefer the last
    // verified Windows origin even if the original conflict has gone away.
    previous
        .filter(|&port| port >= DEFAULT_PORT)
        .into_iter()
        .chain((DEFAULT_PORT..=DEFAULT_PORT + 20).filter(move |&port| Some(port) != previous))
        // Hyper-V can reserve the entire block. Only then ask Windows for a port.
        .chain(cfg!(windows).then_some(0))
}

fn available_port(previous: Option<u16>) -> Result<u16> {
    port_candidates(previous)
        .find_map(|port| {
            // Pass the actual port to the CLI: --port 0 has no run record.
            let listener = TcpListener::bind(("127.0.0.1", port)).ok()?;
            Some(listener.local_addr().ok()?.port())
        })
        .context("找不到可用的本地端口")
}

// Neither Finder nor a parent CLI may configure the private server.
// bootstrap.cjs enforces the same boundary when merging the login shell.
fn host_option(name: &str) -> bool {
    // Windows environment names are case-insensitive. PI_WEB_ also covers
    // the current PI_WEB_DESKTOP_ namespace.
    let name = name.to_ascii_uppercase();
    name.starts_with("PI_WEB_")
        || name.starts_with("PI_DESKTOP_")
        || matches!(
            name.as_str(),
            "PORT" | "HOSTNAME" | "NODE_OPTIONS" | "NODE_PATH"
        )
}

fn launcher_command(root: &Path, dir: &Path, port: u16) -> Command {
    let mut command = Command::new(dir.join(NODE));
    for (name, _) in env::vars_os() {
        if host_option(&name.to_string_lossy()) {
            command.env_remove(name);
        }
    }
    command
        .env("PI_WEB_DESKTOP_APP_PID", std::process::id().to_string())
        .env("PI_WEB_DESKTOP_PORT", port.to_string())
        .env("NEXT_TELEMETRY_DISABLED", "1")
        .arg("-r")
        .arg(dir.join("exit-with-app.cjs"))
        .arg("-r")
        .arg(root.join("bootstrap.cjs"))
        .arg(dir.join(LAUNCHER))
        .args(["--hostname", "127.0.0.1", "--no-open", "--port"])
        .arg(port.to_string())
        .stdout(Stdio::piped());
    command
}

#[derive(Default)]
pub struct Server {
    child: Mutex<Option<Launcher>>,
    pub quitting: AtomicBool,
}

fn wait_for_ready(reader: &mut impl BufRead, port: u16) -> bool {
    let marker = format!("PI_DESKTOP_READY={port}");
    reader
        .lines()
        .map_while(Result::ok)
        .any(|line| line == marker)
}

impl Server {
    pub fn start(&self, app: &AppHandle) -> Result<u16> {
        let root = resources(app)?;
        let dir = runtime(app, &root).context("准备本地运行环境失败")?;
        let port_dir = if cfg!(windows) {
            Some(app.path().app_local_data_dir()?)
        } else {
            None
        };
        let previous = port_dir
            .as_ref()
            .and_then(|dir| fs::read_to_string(dir.join("server-port")).ok())
            .and_then(|value| value.trim().parse().ok());
        let port = available_port(previous)?;
        let mut command = launcher_command(&root, &dir, port);
        command
            .current_dir(app.path().home_dir()?)
            .stderr(log_file(app)?);
        let stdout = {
            let mut slot = self.child.lock().unwrap();
            ensure!(
                !self.quitting.load(Ordering::Acquire) && slot.is_none(),
                "服务已停止或已启动"
            );
            let mut launcher = Launcher::spawn(&mut command).context("无法启动内置 Node")?;
            log(
                app,
                &format!("Launcher {} on 127.0.0.1:{port}", launcher.child.id()),
            );
            let stdout = launcher.child.stdout.take().unwrap();
            *slot = Some(launcher);
            stdout
        };
        // Next prints "Ready" before serving pages. Wait for bootstrap's own
        // signal for this port, then keep draining the child pipe.
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            if wait_for_ready(&mut reader, port) {
                let _ = tx.send(());
            }
            drop(tx);
            let _ = std::io::copy(&mut reader, &mut std::io::sink());
        });
        rx.recv_timeout(Duration::from_secs(if cfg!(windows) { 75 } else { 55 }))
            .context("本地服务未能就绪")?;
        if let Some(dir) = port_dir.filter(|_| previous != Some(port)) {
            if let Err(error) = fs::create_dir_all(&dir)
                .and_then(|_| fs::write(dir.join("server-port"), port.to_string()))
            {
                log(app, &format!("Cannot save server port: {error}"));
            }
        }
        Ok(port)
    }

    pub fn monitor(&self) -> Result<()> {
        while !self.quitting.load(Ordering::Acquire) {
            thread::sleep(Duration::from_millis(500));
            if let Some(launcher) = self.child.lock().unwrap().as_mut() {
                if let Some(status) = launcher.child.try_wait()? {
                    bail!("本地服务已退出 ({status})");
                }
            }
        }
        Ok(())
    }

    pub fn stop(&self) {
        if let Some(launcher) = self.child.lock().unwrap().take() {
            launcher.stop();
        }
    }
}

#[cfg(unix)]
struct Launcher {
    child: Child,
}

#[cfg(unix)]
impl Launcher {
    fn spawn(command: &mut Command) -> Result<Self> {
        Ok(Self {
            child: command.stdin(Stdio::null()).spawn()?,
        })
    }

    fn stop(self) {
        let mut child = self.child;
        if !matches!(child.try_wait(), Ok(None)) {
            return;
        }
        // This is our own unreaped child. pi-web.js forwards TERM and gives
        // Next five seconds to flush, so allow an extra second before KILL.
        unsafe {
            libc::kill(child.id() as libc::pid_t, libc::SIGTERM);
        }
        let deadline = Instant::now() + Duration::from_secs(6);
        while Instant::now() < deadline {
            if !matches!(child.try_wait(), Ok(None)) {
                return;
            }
            thread::sleep(Duration::from_millis(50));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn private_server_ignores_both_host_namespaces_but_keeps_sdk_settings() {
        for prefix in ["PI_WEB_DESKTOP_", "PI_WEB_", "Pi_Web_Desktop_"] {
            for key in ["HOSTNAME", "PORT", "APP_PID", "ALLOWED_HOSTS", "PASSWORD"] {
                assert!(host_option(&format!("{prefix}{key}")));
            }
        }
        for name in [
            "PORT",
            "HOSTNAME",
            "PI_DESKTOP_NODE",
            "NODE_OPTIONS",
            "NODE_PATH",
            "Node_Options",
        ] {
            assert!(host_option(name));
        }
        for name in ["PI_CODING_AGENT_DIR", "PATH", "HOME"] {
            assert!(!host_option(name));
        }
    }

    #[test]
    fn payload_id_belongs_to_this_build_and_is_a_single_component() {
        let version = env!("CARGO_PKG_VERSION");
        assert!(valid_payload_id(&format!("{version}-arm64-1234")));
        for suffix in ["1-arm64", "-../payload", "-..\\payload", "-a:b"] {
            assert!(!valid_payload_id(&format!("{version}{suffix}")));
        }
        assert!(!valid_payload_id(""));
    }

    #[test]
    fn launcher_uses_the_bundled_node_preloads_and_an_explicit_private_port() {
        let root = Path::new("Pi Web Desktop");
        let dir = root.join("payload");
        let command = launcher_command(root, &dir, 51842);
        let node = if cfg!(windows) {
            "node/node.exe"
        } else {
            "node/bin/node"
        };
        assert_eq!(command.get_program(), dir.join(node));
        let args: Vec<_> = command.get_args().collect();
        assert_eq!(args[0], "-r");
        assert_eq!(args[1], dir.join("exit-with-app.cjs"));
        assert_eq!(args[2], "-r");
        assert_eq!(args[3], root.join("bootstrap.cjs"));
        assert_eq!(
            args[4],
            dir.join("app/node_modules/@littlecabbage/pi-web-desktop/bin/pi-web.js")
        );
        assert_eq!(
            &args[5..],
            ["--hostname", "127.0.0.1", "--no-open", "--port", "51842"]
        );
        for (key, value) in [
            ("PI_WEB_DESKTOP_PORT", "51842".into()),
            ("PI_WEB_DESKTOP_APP_PID", std::process::id().to_string()),
        ] {
            assert!(command
                .get_envs()
                .any(|(name, v)| name == key && v == Some(value.as_ref())));
        }
    }

    #[test]
    fn only_the_bootstrap_marker_for_this_port_opens_the_window() {
        let mut unrelated = &b"Ready\nPI_DESKTOP_READY=30143\nPI_DESKTOP_READY=301420\n"[..];
        assert!(!wait_for_ready(&mut unrelated, 30142));
        let mut ready = &b"Ready\r\nPI_DESKTOP_READY=30142\r\nmore output\n"[..];
        assert!(wait_for_ready(&mut ready, 30142));
        assert_eq!(ready, b"more output\n");
    }

    #[test]
    fn stable_origin_precedes_conflict_fallbacks() {
        assert_eq!(port_candidates(None).next(), Some(30142));
        assert_eq!(port_candidates(Some(0)).next(), Some(30142));
        assert_eq!(port_candidates(Some(51842)).next(), Some(51842));
        let ports: Vec<_> = port_candidates(Some(30143)).collect();
        assert_eq!(&ports[..3], &[30143, 30142, 30144]);
        assert_eq!(ports[20], 30162);
        assert_eq!(ports.get(21).copied(), cfg!(windows).then_some(0));
    }

    #[test]
    fn skips_an_existing_listener() {
        let occupied = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let first = occupied.local_addr().unwrap().port();
        let port = available_port(Some(first)).unwrap();
        assert_ne!(port, first);
        assert_ne!(port, 0);
        assert!(occupied.local_addr().is_ok());
    }

    #[cfg(unix)]
    #[test]
    fn stopping_is_idempotent_and_reaps_the_child() {
        let server = Server::default();
        let launcher = Launcher::spawn(Command::new("/bin/sleep").arg("30")).unwrap();
        let id = launcher.child.id() as libc::pid_t;
        *server.child.lock().unwrap() = Some(launcher);
        server.stop();
        server.stop();
        assert!(server.child.lock().unwrap().is_none());
        assert_eq!(unsafe { libc::kill(id, 0) }, -1);
    }
}
