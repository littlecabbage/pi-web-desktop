mod server;

use anyhow::{ensure, Result};
use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use server::{log, Server};
use std::{fs, process::Command, sync::atomic::Ordering, thread};
use tauri::{
    menu::{Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    tray::TrayIconBuilder,
    webview::{Cookie, DownloadEvent, NewWindowResponse, PageLoadEvent},
    AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry,
};

const TITLE: &str = "Pi Web Desktop";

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

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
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

fn open_window(app: &AppHandle, port: u16, token: String) -> Result<()> {
    let home = Url::parse(&format!("http://127.0.0.1:{port}/"))?;
    let origin = home.origin();
    let page_origin = origin.clone();
    let [width, height] = saved_size(app).unwrap_or([1300, 840]);
    let window =
        WebviewWindowBuilder::new(app, "main", WebviewUrl::External("about:blank".parse()?))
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
                "if (location.origin === '{}') {{ {} }}",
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
                if web_link(&url) && url.origin() != origin {
                    thread::spawn(move || {
                        let _ = Command::new("/usr/bin/open")
                            .args(["-a", "Google Chrome", "--", url.as_str()])
                            .status();
                    });
                }
                NewWindowResponse::Deny
            })
            .on_page_load(move |window, event| {
                if event.event() == PageLoadEvent::Finished && event.url().origin() == page_origin {
                    let status = match event.url().path() {
                        "/" => "Main page loaded",
                        "/login" => {
                            // Only the launcher knows the password. On explicit logout or
                            // expiry, offer a fresh session instead of a password prompt.
                            window
                                .state::<Server>()
                                .signed_out
                                .store(true, Ordering::Release);
                            "Local session ended"
                        }
                        _ => "Page loaded",
                    };
                    log(window.app_handle(), status);
                }
            })
            .build()?;
    // Install the session in WKWebView's cookie store before the first request.
    let cookie = Cookie::build(("pi_web_session", token.clone()))
        .domain("127.0.0.1")
        .path("/")
        .http_only(true)
        .build();
    window.set_cookie(cookie)?;
    // cookies_for_url uses Url::domain(), which is None for an IP literal.
    ensure!(
        window
            .cookies()?
            .iter()
            .any(|c| c.name() == "pi_web_session"
                && c.domain() == Some("127.0.0.1")
                && c.value() == token
                && c.http_only() == Some(true)),
        "无法建立 WebKit 私有会话"
    );
    window.navigate(home)?;
    show(app);
    Ok(())
}

fn supervise(app: AppHandle) {
    let server = app.state::<Server>();
    loop {
        let result = server
            .start(&app)
            .and_then(|(port, token)| open_window(&app, port, token))
            .and_then(|_| {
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
            if let Some(tray) = app.tray_by_id("desktop") {
                let _ = tray.set_title(Some("π !"));
            }
            let answer = MessageDialog::new()
                .set_level(MessageLevel::Error)
                .set_title(TITLE)
                .set_description(format!("{error:#}\n可从菜单栏查看运行日志。"))
                .set_buttons(MessageButtons::OkCancelCustom("重试".into(), "退出".into()))
                .show();
            if answer != MessageDialogResult::Custom("重试".into()) {
                app.exit(1);
                return;
            }
        }
    }
}

fn menu_action(app: &AppHandle, id: &str) {
    match id {
        "show" => show(app),
        "quit" => app.exit(0),
        "log" => {
            if let Ok(dir) = app.path().app_log_dir() {
                let _ = Command::new("/usr/bin/open")
                    .arg("-R")
                    .arg(dir.join("server.log"))
                    .spawn();
            }
        }
        "new" | "reload" | "settings" => {
            if let Some(window) = app.get_webview_window("main") {
                show(app);
                if id == "settings" {
                    let _ = window.eval("window.dispatchEvent(new Event('pi-desktop-settings'))");
                } else if id == "new" {
                    // Delegate to Pi Web's existing shortcut and its active-project logic.
                    let _ = window.eval("window.dispatchEvent(new KeyboardEvent('keydown',{key:'n',code:'KeyN',ctrlKey:true,altKey:true,cancelable:true}))");
                } else {
                    let _ = window.reload();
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
            TrayIconBuilder::with_id("desktop")
                .title("π …")
                .tooltip(TITLE)
                .menu(&menu)
                .build(app)?;
            let handle = app.handle().clone();
            thread::spawn(move || supervise(handle));
            Ok(())
        })
        .build(tauri::generate_context!())?;
    app.run(|app, event| match event {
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
