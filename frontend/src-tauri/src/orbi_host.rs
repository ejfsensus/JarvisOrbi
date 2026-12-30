use super::{
    native_overlay, on_main_thread,
    orbi::{Coordinator, Snapshot},
    orbi_panel::{self, Action},
    SharedStatus,
};
use serde::Deserialize;
use std::{
    cell::{Cell, RefCell},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        OnceLock,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

static APP: OnceLock<AppHandle> = OnceLock::new();
static ENABLED: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Options {
    enabled: bool,
    hidden: bool,
    spaces: bool,
    paused: bool,
    size: u16,
}

thread_local! {
    static STATE: RefCell<Coordinator> = RefCell::new(Coordinator::default());
    static OPTIONS: Cell<Options> = Cell::new(Options::default());
    static BUSY: Cell<bool> = const { Cell::new(false) };
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn resources(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().resource_dir().ok()?.join("orbi/v1");
    ["index.html", "panel.js", "orbi.js", "media/idle.webp"]
        .iter()
        .all(|file| dir.join(file).is_file())
        .then_some(dir)
}

pub fn install(app: &AppHandle) -> bool {
    if resources(app).is_none() {
        return false;
    }
    let _ = APP.set(app.clone());
    true
}

pub fn available() -> bool {
    APP.get().is_some()
}

pub fn enabled() -> bool {
    ENABLED.load(Ordering::Relaxed)
}

fn emit(action: &str) {
    if let Some(app) = APP.get() {
        let _ = app.emit_to("main", "orbi-action", action);
    }
}

fn action(which: Action) {
    match which {
        Action::Voice => emit("voice"),
        Action::CancelVoice => emit("cancel-voice"),
        Action::Pause => emit("pause"),
        Action::Hide => emit("hide"),
        Action::Open | Action::Settings => {
            if let Some(window) = APP.get().and_then(|app| app.get_webview_window("main")) {
                unsafe {
                    native_overlay::hide();
                }
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
                emit(if matches!(which, Action::Settings) {
                    "settings"
                } else {
                    "open"
                });
            }
        }
    }
}

pub fn shortcut() {
    if OPTIONS.get().hidden {
        action(Action::Open);
    } else {
        action(Action::Voice);
    }
}

#[tauri::command]
pub fn voice_settings(window: WebviewWindow) {
    if window.label() == "main" && enabled() {
        on_main_thread(|| action(Action::Settings));
    }
}

pub fn tray(reset: bool) {
    if !enabled() {
        action(Action::Settings);
        return;
    }
    if reset {
        orbi_panel::reset();
    } else {
        emit("toggle");
    }
}

fn refresh() {
    let now = now();
    let (phase, quick) = STATE.with_borrow(|s| (s.current(now), s.quick_active(now)));
    orbi_panel::update(phase, OPTIONS.get().paused);
    if BUSY.replace(quick) != quick {
        if let Some(app) = APP.get() {
            let _ = app.emit_to("main", "orbi-quick", quick);
        }
    }
}

fn receive(msg: Snapshot, quick: bool) {
    if APP.get().is_none() {
        return;
    }
    let accepted = STATE.with_borrow_mut(|s| {
        if quick {
            s.quick(msg, now())
        } else {
            s.main(msg, now())
        }
    });
    if accepted {
        refresh();
        if let Some(delay) = msg.expiry_ms() {
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_millis(delay)).await;
                on_main_thread(refresh);
            });
        }
    }
}

pub fn quick(json: &str) {
    if json.len() <= 192 {
        if let Ok(msg) = serde_json::from_str(json) {
            receive(msg, true);
        }
    }
}

pub fn quick_reload() {
    STATE.with_borrow_mut(|s| s.reset_quick());
    refresh();
}

pub fn reload() {
    super::orbi_audio::shutdown();
    STATE.with_borrow_mut(|s| s.reset_main());
    BUSY.set(false);
    refresh();
}

pub fn shutdown() {
    super::orbi_audio::shutdown();
    ENABLED.store(false, Ordering::Relaxed);
    STATE.with_borrow_mut(|s| *s = Coordinator::default());
    orbi_panel::destroy();
}

#[tauri::command]
pub fn orbi_available(window: WebviewWindow) -> bool {
    window.label() == "main" && available()
}

#[tauri::command]
pub async fn configure_orbi(
    window: WebviewWindow,
    options: Options,
    reset: bool,
    status: tauri::State<'_, SharedStatus>,
) -> Result<(), String> {
    if window.label() != "main" || !(64..=160).contains(&options.size) {
        return Err("Invalid Orbi configuration".into());
    }
    let dir = resources(window.app_handle()).ok_or("Orbi resources unavailable")?;
    if options.enabled && !enabled() && !status.lock().await.server_ready {
        return Err("Finish OpenJarvis setup first".into());
    }
    on_main_thread(move || {
        let previous = OPTIONS.replace(options);
        ENABLED.store(options.enabled, Ordering::Relaxed);
        if previous.enabled && (!options.enabled || options.hidden) {
            super::orbi_audio::shutdown();
        }
        if !previous.enabled && options.enabled {
            unsafe {
                native_overlay::hide();
            }
        }
        if options.enabled {
            if !previous.enabled
                || previous.size != options.size
                || previous.spaces != options.spaces
            {
                orbi_panel::configure(&dir, options.size, options.spaces, action);
            }
            if reset {
                orbi_panel::reset();
            }
            refresh();
            if !previous.enabled || previous.hidden != options.hidden {
                orbi_panel::show(!options.hidden);
            }
        } else {
            orbi_panel::destroy();
        }
    });
    Ok(())
}

#[tauri::command]
pub fn orbi_status(window: WebviewWindow, snapshot: Snapshot) {
    if window.label() == "main" {
        on_main_thread(move || receive(snapshot, false));
    }
}
