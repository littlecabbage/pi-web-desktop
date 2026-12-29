use anyhow::{bail, ensure, Context, Result};
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    os::unix::fs::{DirBuilderExt, OpenOptionsExt},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

const LAUNCHER: &str = "app/node_modules/@littlecabbage/pi-wb-desktop/bin/pi-web.js";
const NODE: &str = "node/bin/node";
const DEFAULT_PORT: u16 = 30142;

fn log_file(app: &AppHandle) -> Result<File> {
    let dir = app.path().app_log_dir()?;
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&dir)?;
    let path = dir.join("server.log");
    if path.metadata().is_ok_and(|m| m.len() > 2_000_000) {
        let _ = fs::rename(&path, dir.join("server.log.old"));
    }
    Ok(OpenOptions::new()
        .append(true)
        .create(true)
        .mode(0o600)
        .open(path)?)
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
        "app/node_modules/@littlecabbage/pi-wb-desktop/.next/BUILD_ID",
    ]
    .iter()
    .all(|file| dir.join(file).is_file())
}

// The server rotates .next secrets on launch. Never write into a signed app.
// Stage a complete copy before publishing the cache entry, even on non-APFS.
fn runtime(app: &AppHandle) -> Result<PathBuf> {
    let payload = app.path().resource_dir()?.join("payload");
    let id = fs::read_to_string(payload.join("payload-id"))?;
    let id = id.trim();
    ensure!(
        !id.is_empty()
            && id.starts_with(env!("CARGO_PKG_VERSION"))
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b)),
        "运行包标识无效"
    );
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
        .arg(&payload)
        .arg(&stage)
        .status()?
        .success()
    {
        ensure!(
            Command::new("/usr/bin/ditto")
                .arg(&payload)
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

fn available_port(start: u16) -> Result<u16> {
    (start..=start.saturating_add(20))
        .find(|&port| TcpListener::bind(("127.0.0.1", port)).is_ok())
        .context("找不到可用的本地端口")
}

// Neither Finder nor a parent CLI may configure the private server.
// bootstrap.cjs enforces the same boundary when merging the login shell.
fn host_option(name: &str) -> bool {
    name.starts_with("PI_WB_")
        || name.starts_with("PI_WEB_")
        || name.starts_with("PI_DESKTOP_")
        || matches!(name, "PORT" | "HOSTNAME" | "NODE_OPTIONS" | "NODE_PATH")
}

#[derive(Default)]
pub struct Server {
    child: Mutex<Option<Child>>,
    pub quitting: AtomicBool,
    pub signed_out: AtomicBool,
}

impl Server {
    pub fn start(&self, app: &AppHandle) -> Result<(u16, String)> {
        self.signed_out.store(false, Ordering::Release);
        let dir = runtime(app).context("准备本地运行环境失败")?;
        let port = available_port(DEFAULT_PORT)?;
        let mut command = Command::new(dir.join(NODE));
        for (name, _) in env::vars_os() {
            if host_option(&name.to_string_lossy()) {
                command.env_remove(name);
            }
        }
        command
            .current_dir(app.path().home_dir()?)
            .env("PI_WB_APP_PID", std::process::id().to_string())
            .env("PI_WB_DESKTOP_PORT", port.to_string())
            .env("NEXT_TELEMETRY_DISABLED", "1")
            .arg("-r")
            .arg(dir.join("exit-with-app.cjs"))
            .arg("-r")
            .arg(app.path().resource_dir()?.join("bootstrap.cjs"))
            .arg(dir.join(LAUNCHER))
            .args(["--hostname", "127.0.0.1", "--no-open", "--port"])
            .arg(port.to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(log_file(app)?);
        let stdout = {
            let mut slot = self.child.lock().unwrap();
            ensure!(
                !self.quitting.load(Ordering::Acquire) && slot.is_none(),
                "服务已停止或已启动"
            );
            let mut child = command.spawn().context("无法启动内置 Node")?;
            log(app, &format!("Launcher {} on 127.0.0.1:{port}", child.id()));
            let stdout = child.stdout.take().unwrap();
            *slot = Some(child);
            stdout
        };
        // Keep draining stdout after sign-in. Never log the private session.
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            for line in reader.by_ref().lines().map_while(Result::ok) {
                if let Some(value) = line.strip_prefix("PI_DESKTOP_SESSION=") {
                    let _ = tx.send(value.to_owned());
                    break;
                }
            }
            drop(tx);
            let _ = std::io::copy(&mut reader, &mut std::io::sink());
        });
        let token = rx
            .recv_timeout(Duration::from_secs(55))
            .context("本地服务未能完成认证")?;
        ensure!(
            token.starts_with("v1.")
                && token.len() < 256
                && token
                    .bytes()
                    .all(|b| b.is_ascii_hexdigit() || b == b'.' || b == b'v'),
            "会话格式错误"
        );
        Ok((port, token))
    }

    pub fn monitor(&self) -> Result<()> {
        while !self.quitting.load(Ordering::Acquire) {
            thread::sleep(Duration::from_millis(500));
            if self.signed_out.load(Ordering::Acquire) {
                bail!("已退出本地会话。选择重试以重新登录。");
            }
            if let Some(child) = self.child.lock().unwrap().as_mut() {
                if let Some(status) = child.try_wait()? {
                    bail!("本地服务已退出 ({status})");
                }
            }
        }
        Ok(())
    }

    pub fn stop(&self) {
        let Some(mut child) = self.child.lock().unwrap().take() else {
            return;
        };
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
        for prefix in ["PI_WB_", "PI_WEB_"] {
            for key in [
                "PASSWORD",
                "HOSTNAME",
                "DESKTOP_PORT",
                "APP_PID",
                "ALLOWED_HOSTS",
            ] {
                assert!(host_option(&format!("{prefix}{key}")));
            }
        }
        for name in [
            "PORT",
            "HOSTNAME",
            "PI_DESKTOP_SESSION",
            "NODE_OPTIONS",
            "NODE_PATH",
        ] {
            assert!(host_option(name));
        }
        for name in ["PI_CODING_AGENT_DIR", "PATH", "HOME"] {
            assert!(!host_option(name));
        }
    }

    #[test]
    fn skips_an_existing_listener() {
        let occupied = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let first = occupied.local_addr().unwrap().port();
        assert!(available_port(first).unwrap() > first);
        assert!(occupied.local_addr().is_ok());
    }

    #[test]
    fn stopping_is_idempotent_and_reaps_the_child() {
        let server = Server::default();
        let child = Command::new("/bin/sleep").arg("30").spawn().unwrap();
        let id = child.id() as libc::pid_t;
        *server.child.lock().unwrap() = Some(child);
        server.stop();
        server.stop();
        assert!(server.child.lock().unwrap().is_none());
        assert_eq!(unsafe { libc::kill(id, 0) }, -1);
    }
}
