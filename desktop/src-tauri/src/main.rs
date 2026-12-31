#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]

mod server;
#[cfg(windows)]
mod windows;

use anyhow::Result;
use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use server::{log, Server};
#[cfg(target_os = "macos")]
use std::process::Command;
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpStream},
    sync::{atomic::Ordering, mpsc, OnceLock},
    thread,
    time::Duration,
};
#[cfg(windows)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
use tauri::{
    menu::{Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    tray::TrayIconBuilder,
    webview::{DownloadEvent, NewWindowResponse, PageLoadEvent},
    AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry,
};

const TITLE: &str = "Pi Web Desktop";

#[cfg(target_os = "macos")]
fn menus(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let new = MenuItemBuilder::with_id("new", "新建会话")
        .accelerator("Cmd+N")
        .build(app)?;
    let reload = MenuItemBuilder::with_id("reload", "重新加载")
        .accelerator("Cmd+R")
        .build(app)?;
    let settings = MenuItemBuilder::with_id("settings", "设置…")
        .accelerator("Cmd+Comma")
        .build(app)?;
    let application = SubmenuBuilder::new(app, TITLE)
        .about(None)
        .separator()
        .item(&settings)
        .text("log", "查看运行日志")
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;
    let session = SubmenuBuilder::new(app, "会话")
        .item(&new)
        .item(&reload)
        .build()?;
    let edit = SubmenuBuilder::new(app, "编辑")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let window = SubmenuBuilder::new(app, "窗口")
        .text("show", "显示主窗口")
        .minimize()
        .fullscreen()
        .separator()
        .close_window()
        .build()?;
    MenuBuilder::new(app)
        .items(&[&application, &session, &edit, &window])
        .build()
}

#[cfg(windows)]
fn menus(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let mut menu = SubmenuBuilder::new(app, TITLE);
    for (id, text, key) in [
        ("new", "新建会话", "Ctrl+N"),
        ("settings", "设置…", "Ctrl+Comma"),
        ("reload", "重新加载", "Ctrl+R"),
        ("hide", "隐藏窗口", "Ctrl+W"),
        ("quit", "退出 Pi Web Desktop", "Ctrl+Q"),
    ] {
        let item = MenuItemBuilder::with_id(id, text)
            .accelerator(key)
            .build(app)?;
        menu = menu.item(&item);
    }
    MenuBuilder::new(app).item(&menu.build()?).build()
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        #[cfg(target_os = "macos")]
        let _ = app.show();
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn save_size(app: &AppHandle) -> Result<()> {
    if let Some(window) = app.get_webview_window("main") {
        if !window.is_maximized()? && !window.is_fullscreen()? && !window.is_minimized()? {
            let size = window
                .inner_size()?
                .to_logical::<u32>(window.scale_factor()?);
            let dir = app.path().app_config_dir()?;
            fs::create_dir_all(&dir)?;
            fs::write(
                dir.join("window.json"),
                serde_json::to_vec(&[size.width, size.height])?,
            )?;
        }
    }
    Ok(())
}

fn saved_size(app: &AppHandle) -> Option<[u32; 2]> {
    let data = fs::read(app.path().app_config_dir().ok()?.join("window.json")).ok()?;
    serde_json::from_slice(&data).ok()
}

fn web_link(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.username().is_empty()
        && url.password().is_none()
}

fn open_external(url: Url) {
    #[cfg(windows)]
    windows::open(url.as_str().as_ref());
    #[cfg(target_os = "macos")]
    thread::spawn(move || {
        let _ = Command::new("/usr/bin/open")
            .args(["--", url.as_str()])
            .status();
    });
}

// Only the local main frame gets this per-launch fragment prefix. A link in
// embedded content must not be able to create an application window.
fn tunnel_target(request: &Url, home: &Url, prefix: &str) -> Option<(String, Option<Url>)> {
    if request.origin() != home.origin()
        || request.path() != "/"
        || request.query().is_some()
        || !web_link(request)
    {
        return None;
    }
    let (id, address) = request.fragment()?.strip_prefix(prefix)?.split_once('/')?;
    if id.is_empty()
        || !id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return None;
    }
    if address.is_empty() {
        return Some((id.to_owned(), None));
    }
    let target = Url::parse(address).ok()?;
    let host = target.host_str()?;
    if !web_link(&target)
        || target.origin() == home.origin()
        || address != target.origin().ascii_serialization()
        || target.port() == Some(0)
        || !(matches!(host, "localhost" | "[::1]")
            || host
                .parse::<std::net::Ipv4Addr>()
                .is_ok_and(|ip| ip.is_loopback()))
    {
        return None;
    }
    Some((id.to_owned(), Some(target)))
}

// Only the supervised server can confirm that this bundled component is still enabled.
// HEAD requires no JSON parsing and a redirect must never grant permission.
fn tunnel_allowed(port: u16, id: &str) -> Result<bool> {
    let timeout = Duration::from_secs(2);
    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let mut stream = TcpStream::connect_timeout(&addr, timeout)?;
    stream.set_read_timeout(Some(timeout))?;
    stream.set_write_timeout(Some(timeout))?;
    write!(stream, "HEAD /api/components?id={id}&protocol=1&capability=tunnel HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n")?;
    let mut status = String::new();
    BufReader::new(stream.take(128)).read_line(&mut status)?;
    Ok(status.starts_with("HTTP/1.1 204 ") && status.ends_with("\r\n"))
}

fn show_tunnel(app: &AppHandle, id: &str, target: Url) -> Result<()> {
    let origin = target.origin();
    let label = format!(
        "tunnel-{id}_{}",
        origin
            .ascii_serialization()
            .replace(['.', '[', ']', ':', '/'], "_")
    );
    if let Some(window) = app.get_webview_window(&label) {
        window.unminimize()?;
        window.show()?;
        window.set_focus()?;
        return Ok(());
    }

    // A separate top-level document works with frame-ancestors 'self'. Never
    // inject the desktop script or expose the local window to its opener.
    WebviewWindowBuilder::new(app, label, WebviewUrl::External(target))
        .title(format!("{TITLE} · {}", origin.ascii_serialization()))
        .inner_size(1200., 800.)
        .prevent_overflow()
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            matches!(url.scheme(), "about" | "blob" | "data")
                || (web_link(url) && url.origin() == origin)
        })
        .on_new_window(|url, _| {
            if web_link(&url) {
                open_external(url);
            }
            NewWindowResponse::Deny
        })
        .build()?;
    Ok(())
}

fn open_window(app: &AppHandle, port: u16) -> Result<()> {
    let home = Url::parse(&format!("http://127.0.0.1:{port}/"))?;
    let origin = home.origin();
    let page_origin = origin.clone();
    let prefix = format!("tunnel-{}/", uuid::Uuid::new_v4());
    let handle = app.clone();
    let tunnels = OnceLock::new();
    let [width, height] = saved_size(app).unwrap_or([1300, 840]);
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(home.clone()))
        .title(TITLE)
        .visible(false)
        .inner_size(width.into(), height.into())
        .min_inner_size(850., 540.)
        .prevent_overflow()
        .center()
        .disable_drag_drop_handler()
        // Navigation callbacks also see iframe requests (machines and previews).
        // Only this main-frame script handles external links, without native IPC.
        .initialization_script(format!(
            "if (window === window.top && location.origin === '{}') {{
                window.piDesktopTunnel = (id, address = '') => window.open(location.origin + '/#{prefix}' + id + '/' + address, '_blank', 'noopener,noreferrer');
                {}
            }}",
            origin.ascii_serialization(),
            include_str!("../../window.js")
        ))
        .on_navigation(|url| matches!(url.scheme(), "about" | "blob" | "data") || web_link(url))
        .on_download(|_, event| {
            if let DownloadEvent::Requested { destination, .. } = event {
                let Some(name) = destination.file_name() else {
                    return false;
                };
                let Some(file) = rfd::FileDialog::new()
                    .set_file_name(name.to_string_lossy())
                    .save_file()
                else {
                    return false;
                };
                *destination = file;
            }
            true
        })
        .on_new_window(move |url, _| {
            if let Some(request) = tunnel_target(&url, &home, &prefix) {
                // Keep opens and revocations ordered, off the WebView2 callback thread.
                let sender = tunnels.get_or_init(|| {
                    let app = handle.clone();
                    let (sender, commands) = mpsc::channel::<(String, Option<Url>)>();
                    thread::spawn(move || {
                        for (id, target) in commands {
                            if let Some(target) = target {
                                if tunnel_allowed(port, &id).unwrap_or(false) {
                                    if let Err(error) = show_tunnel(&app, &id, target) {
                                        log(&app, &format!("Remote window: {error:#}"));
                                    }
                                }
                            } else {
                                let prefix = format!("tunnel-{id}_");
                                for (label, window) in app.webview_windows() {
                                    if label.starts_with(&prefix) {
                                        let _ = window.destroy();
                                    }
                                }
                            }
                        }
                    });
                    sender
                });
                let _ = sender.send(request);
            } else if web_link(&url) && url.origin() != origin {
                open_external(url);
            }
            NewWindowResponse::Deny
        })
        .on_page_load(move |window, event| {
            if event.event() == PageLoadEvent::Finished && event.url().origin() == page_origin {
                log(window.app_handle(), "Page loaded");
            }
        })
        .build()?;
    show(app);
    Ok(())
}

fn supervise(app: AppHandle) {
    let server = app.state::<Server>();
    loop {
        let result = server
            .start(&app)
            .and_then(|port| open_window(&app, port))
            .and_then(|_| {
                #[cfg(target_os = "macos")]
                if let Some(tray) = app.tray_by_id("desktop") {
                    let _ = tray.set_title(Some("π"));
                }
                server.monitor()
            });
        if server.quitting.load(Ordering::Acquire) {
            return;
        }
        if let Err(error) = result {
            log(&app, &format!("{error:#}"));
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.destroy();
            }
            server.stop();
            #[cfg(target_os = "macos")]
            if let Some(tray) = app.tray_by_id("desktop") {
                let _ = tray.set_title(Some("π !"));
            }
            let menu = if cfg!(windows) {
                "系统托盘"
            } else {
                "菜单栏"
            };
            let answer = MessageDialog::new()
                .set_level(MessageLevel::Error)
                .set_title(TITLE)
                .set_description(format!("{error:#}\n可从{menu}查看运行日志。"))
                .set_buttons(MessageButtons::OkCancelCustom("重试".into(), "退出".into()))
                .show();
            if answer != MessageDialogResult::Ok
                && answer != MessageDialogResult::Custom("重试".into())
            {
                app.exit(1);
                return;
            }
        }
    }
}

fn menu_action(app: &AppHandle, id: &str) {
    if matches!(id, "hide" | "reload") {
        if let Some((_, remote)) = app
            .webview_windows()
            .into_iter()
            .find(|(label, win)| label != "main" && win.is_focused().unwrap_or(false))
        {
            let _ = if id == "hide" {
                remote.close()
            } else {
                remote.reload()
            };
            return;
        }
    }
    match id {
        "show" => show(app),
        "hide" => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.close(); // CloseRequested saves the size and hides.
            }
        }
        "quit" => app.exit(0),
        "log" => {
            if let Ok(dir) = app.path().app_log_dir() {
                let path = dir.join("server.log");
                #[cfg(windows)]
                windows::open(path.as_os_str());
                #[cfg(target_os = "macos")]
                let _ = Command::new("/usr/bin/open").arg("-R").arg(path).spawn();
            }
        }
        "new" | "reload" | "settings" => {
            if let Some(window) = app.get_webview_window("main") {
                show(app);
                if id == "reload" {
                    let _ = window.reload();
                } else {
                    let _ = window.eval(format!(
                        "window.dispatchEvent(new Event('pi-desktop-{id}'))"
                    ));
                }
            }
        }
        _ => {}
    }
}

fn main() -> Result<()> {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .manage(Server::default())
        .menu(menus)
        .on_menu_event(|app, event| menu_action(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = save_size(window.app_handle());
                let _ = window.hide();
            }
        })
        .setup(|app| {
            let menu = MenuBuilder::new(app)
                .text("show", "显示 Pi Web Desktop")
                .text("log", "查看运行日志")
                .separator()
                .text("quit", "退出 Pi Web Desktop")
                .build()?;
            let tray = TrayIconBuilder::with_id("desktop")
                .tooltip(TITLE)
                .menu(&menu);
            #[cfg(target_os = "macos")]
            let tray = tray.title("π …");
            #[cfg(windows)]
            let tray = tray
                .icon(app.default_window_icon().ok_or("缺少托盘图标")?.clone())
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show(tray.app_handle());
                    }
                });
            tray.build(app)?;
            let handle = app.handle().clone();
            thread::spawn(move || supervise(handle));
            Ok(())
        })
        .build(tauri::generate_context!())?;
    app.run(|app, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => show(app),
        RunEvent::ExitRequested {
            code: None, api, ..
        } if app.get_webview_window("main").is_none() => {
            // Destroying a failed window while offering Retry must not end the event loop.
            api.prevent_exit();
        }
        RunEvent::ExitRequested { .. } => {
            let _ = save_size(app);
        }
        RunEvent::Exit => {
            let server = app.state::<Server>();
            server.quitting.store(true, Ordering::Release);
            server.stop();
            log(app, "Stopped");
        }
        _ => {}
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tunnel_requests_require_the_main_origin_launch_prefix_and_a_bare_loopback_origin() {
        let home: Url = "http://127.0.0.1:30143".parse().unwrap();
        let request = |prefix: &str, target: &str| {
            let link = home.join(&format!("#{prefix}/sample/{target}")).unwrap();
            tunnel_target(&link, &home, "test/").and_then(|(_, target)| target)
        };
        for address in [
            "http://localhost:30142",
            "https://127.1.2.3",
            "http://[::1]:9000",
        ] {
            assert_eq!(request("test", address), Some(address.parse().unwrap()));
            assert!(request("stale", address).is_none());
        }
        for address in [
            "http://127.0.0.1:30143",
            "http://localhost:0",
            "http://localhost.example",
            "http://127.0.0.1.example",
            "http://127.0.0.1/file",
            "http://localhost?token",
            "http://localhost#hash",
            "http://a@localhost",
            "ftp://localhost",
        ] {
            assert!(request("test", address).is_none(), "{address}");
        }
        let foreign = "http://localhost:9999/#test/http://localhost:30142"
            .parse()
            .unwrap();
        assert!(tunnel_target(&foreign, &home, "test/").is_none());
    }

    #[test]
    fn tunnel_revocation_requires_an_unambiguous_component_id_and_main_origin() {
        let home: Url = "http://127.0.0.1:30143".parse().unwrap();
        let check = |suffix: &str| {
            tunnel_target(
                &home.join(&format!("#test/{suffix}")).unwrap(),
                &home,
                "test/",
            )
        };
        assert_eq!(check("sample/"), Some(("sample".to_owned(), None)));
        for request in ["/", "sample&other/", "sample%0d/", "sample_/"] {
            assert!(check(request).is_none());
        }
    }

    #[test]
    fn tunnel_open_requires_a_fresh_local_capability_check() {
        let listener = std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = thread::spawn(move || {
            for status in [
                "204 No Content",
                "403 Forbidden",
                "404 Not Found",
                "302 Redirect",
            ] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                assert_eq!(
                    line,
                    "HEAD /api/components?id=sample&protocol=1&capability=tunnel HTTP/1.1\r\n"
                );
                while !line.ends_with("\r\n\r\n") {
                    assert!(reader.read_line(&mut line).unwrap() > 0);
                }
                write!(stream, "HTTP/1.1 {status}\r\nConnection: close\r\n\r\n").unwrap();
            }
        });
        assert!(tunnel_allowed(port, "sample").unwrap());
        for _ in 0..3 {
            assert!(!tunnel_allowed(port, "sample").unwrap());
        }
        server.join().unwrap();
    }

    #[test]
    fn only_plain_web_links_can_leave_the_app() {
        for link in ["https://example.com/", "http://localhost:8080/"] {
            assert!(web_link(&link.parse().unwrap()));
        }
        for link in [
            "file:///tmp/file",
            "javascript:alert(1)",
            "data:text/html,test",
            "https://a:b@example.com/",
        ] {
            assert!(!web_link(&link.parse().unwrap()));
        }
    }
}
