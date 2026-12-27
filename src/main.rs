#![windows_subsystem = "windows"]
mod files;
mod media;

use serde_json::{Value as V, json};
use std::{sync::atomic::Ordering, thread};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    platform::windows::{WindowBuilderExtWindows, WindowExtWindows},
    window::{Icon, WindowBuilder},
};
use wry::{WebContext, WebViewBuilder, WebViewBuilderExtWindows, http::Response};
fn asset(path: &str) -> Response<Vec<u8>> {
    macro_rules! file {
        ($name:literal,$ty:literal) => {
            ($ty, include_bytes!(concat!("../ui/", $name)).as_slice())
        };
    }
    let (mime, bytes) = match path {
        "/" | "/index.html" => file!("index.html", "text/html; charset=utf-8"),
        "/style.css" => file!("style.css", "text/css"),
        "/app.js" => file!("app.js", "text/javascript"),
        "/icons.js" => file!("icons.js", "text/javascript"),
        "/glass.png" => file!("glass.png", "image/png"),
        "/anime.png" => file!("anime.png", "image/png"),
        "/orbit.mp3" => file!("orbit.mp3", "audio/mpeg"),
        "/favicon.ico" => file!("luma.ico", "image/x-icon"),
        "/tap.wav" => file!("tap.wav", "audio/wav"),
        _ => return Response::builder().status(404).body(vec![]).unwrap(),
    };
    Response::builder()
        .header("Content-Type", mime)
        .header("Cache-Control", "no-store")
        .body(bytes.to_vec())
        .unwrap()
}
fn main() -> wry::Result<()> {
    let ev = EventLoopBuilder::<V>::with_user_event().build();
    let proxy = ev.create_proxy();
    let icon = Icon::from_rgba(include_bytes!("../ui/luma.rgba").to_vec(), 64, 64).unwrap();
    let screen = ev
        .primary_monitor()
        .map(|m| m.size().to_logical::<f64>(m.scale_factor()))
        .unwrap_or(LogicalSize::new(1440., 900.));
    let win = WindowBuilder::new()
        .with_title("Luma")
        .with_inner_size(LogicalSize::new(
            (screen.width * 0.9).min(1350.),
            (screen.height * 0.88).min(880.),
        ))
        .with_min_inner_size(LogicalSize::new(850., 560.))
        .with_decorations(false)
        .with_undecorated_shadow(true)
        .with_window_icon(Some(icon))
        .build(&ev)
        .unwrap();
    let mut ctx = WebContext::new(dirs::data_local_dir().map(|d| d.join("Luma").join("WebView")));
    let view = WebViewBuilder::new_with_web_context(&mut ctx)
        .with_asynchronous_custom_protocol("luma".into(), |_, req, reply| {
            let path = req.uri().path();
            if path == "/local.mp3" {
                thread::spawn(move || {
                    let res =
                        media::stream(req.headers().get("range").and_then(|s| s.to_str().ok()))
                            .unwrap_or_else(|_| {
                                Response::builder().status(404).body(vec![]).unwrap()
                            });
                    reply.respond(res);
                });
            } else {
                reply.respond(asset(path))
            }
        })
        .with_background_color((10, 15, 34, 255))
        .with_autoplay(true)
        .with_devtools(false)
        .with_browser_accelerator_keys(false)
        .with_navigation_handler(|s| {
            matches!(
                s.as_str(),
                "http://luma.localhost/"
                    | "luma://localhost/"
                    | "luma://localhost"
                    | "http://luma.localhost"
            )
        })
        .with_new_window_req_handler(|_, _| wry::NewWindowResponse::Deny)
        .with_drag_drop_handler(|_| true)
        .with_ipc_handler(move |req| {
            let Ok(q) = serde_json::from_str::<V>(req.body()) else {
                return;
            };
            let Some(id) = q["id"].as_u64() else { return };
            let p = proxy.clone();
            match q["op"].as_str().unwrap_or("") {
                "win" | "pick" => {
                    let _ = p.send_event(q);
                    return;
                }
                "cancel" => {
                    files::SCAN.store(0, Ordering::Relaxed);
                    return;
                }
                "scan" => files::SCAN.store(id, Ordering::Relaxed),
                _ => {}
            }
            thread::spawn(move || {
                let result = if q["op"] == "track" {
                    Ok(json!(media::set_track(q["path"].as_str().unwrap_or(""))))
                } else {
                    files::dispatch(&q, |v| {
                        let _ = p.send_event(json!({"id":id,"progress":v}));
                    })
                };
                let _ = p.send_event(match result {
                    Ok(data) => json!({"id":id,"data":data}),
                    Err(e) => json!({"id":id,"error":e.to_string()}),
                });
            });
        })
        .with_url("luma://localhost/")
        .build(&win)?;
    ev.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => *flow = ControlFlow::Exit,
            Event::UserEvent(mut v) => {
                if v["op"] == "win" {
                    match v["action"].as_str().unwrap_or("") {
                        "close" => *flow = ControlFlow::Exit,
                        "min" => win.set_minimized(true),
                        "max" => win.set_maximized(!win.is_maximized()),
                        "resize" if !win.is_maximized() => {
                            use tao::window::ResizeDirection::*;
                            let dir = match v["edge"].as_str().unwrap_or("") {
                                "s" => South,
                                "n" => North,
                                "w" => West,
                                "e" => East,
                                "sw" => SouthWest,
                                "se" => SouthEast,
                                "nw" => NorthWest,
                                _ => NorthEast,
                            };
                            let _ = win.drag_resize_window(dir);
                        }
                        "drag" => {
                            let _ = win.drag_window();
                        }
                        _ => {}
                    }
                    return;
                }
                if v["op"] == "pick" {
                    v = json!({"id":v["id"],"data":media::pick(win.hwnd()).ok()})
                }
                let _ = view.evaluate_script(&format!("window.receive({v})"));
            }
            _ => {}
        }
    })
}
