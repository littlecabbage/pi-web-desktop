#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]

mod server;
#[cfg(windows)]
mod windows;

use anyhow::Result;
use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use server::{log, Server};
#[cfg(target_os = "macos")]
use std::process::Command;
use std::{fs, sync::atomic::Ordering, thread};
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

fn open_window(app: &AppHandle, port: u16) -> Result<()> {
    let home = Url::parse(&format!("http://127.0.0.1:{port}/"))?;
    let origin = home.origin();
    let page_origin = origin.clone();
    let [width, height] = saved_size(app).unwrap_or([1300, 840]);
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(home))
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
            "if (window === window.top && location.origin === '{}') {{ {} }}",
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
