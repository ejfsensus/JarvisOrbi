//! Native audio stays in this process. Only the managed local transcription
//! endpoint receives microphone samples. The panel receives phase names.
use std::{
    cell::RefCell,
    collections::HashMap,
    ffi::{c_char, c_void, CStr, CString},
    time::Duration,
};
use tauri::{ipc::Channel, WebviewWindow};
use tokio::sync::oneshot;

type Callback = extern "C" fn(u32, *const c_char, *const c_void, usize);
extern "C" {
    fn orbi_capture(token: u32, callback: Callback);
    fn orbi_end_capture(token: u32, discard: bool);
    fn orbi_speak(
        token: u32,
        text: *const c_char,
        voice: *const c_char,
        speed: f32,
        callback: Callback,
    );
    fn orbi_stop_speaking(token: u32);
    fn orbi_voices_json() -> *mut c_char;
    fn orbi_free_voices(json: *mut c_char);
}

struct Operation {
    progress: Channel<String>,
    done: oneshot::Sender<Result<Vec<u8>, String>>,
}

// Accessed only on the AppKit thread, including callbacks from AVFoundation.
thread_local! {
    static ACTIVE: RefCell<HashMap<u32, Operation>> = RefCell::new(HashMap::new());
}

extern "C" fn event(token: u32, name: *const c_char, bytes: *const c_void, len: usize) {
    // The callback arguments are borrowed until this call returns.
    let name = unsafe { CStr::from_ptr(name) }.to_string_lossy();
    if matches!(name.as_ref(), "waiting" | "listening" | "speaking") {
        ACTIVE.with_borrow(|ops| {
            if let Some(op) = ops.get(&token) {
                let _ = op.progress.send(name.into_owned());
            }
        });
        return;
    }
    let Some(op) = ACTIVE.with_borrow_mut(|ops| ops.remove(&token)) else {
        return;
    };
    let result = match name.as_ref() {
        "recorded" if !bytes.is_null() && len > 44 => {
            Ok(unsafe { std::slice::from_raw_parts(bytes.cast::<u8>(), len) }.to_vec())
        }
        "recorded" => Err("No audio recorded".into()),
        "finished" => Ok(Vec::new()),
        _ => Err(name.into_owned()),
    };
    let _ = op.done.send(result);
}

pub fn shutdown() {
    unsafe {
        orbi_end_capture(0, true);
        orbi_stop_speaking(0);
    }
}

#[tauri::command]
pub fn local_voices(window: WebviewWindow) -> Result<serde_json::Value, String> {
    if window.label() != "main" {
        return Err("Main window required".into());
    }
    unsafe {
        let json = orbi_voices_json();
        if json.is_null() {
            return Err("Could not read installed voices".into());
        }
        let result = serde_json::from_slice(CStr::from_ptr(json).to_bytes());
        orbi_free_voices(json);
        result.map_err(|err| err.to_string())
    }
}

#[tauri::command]
pub fn stop_orbi_audio(window: WebviewWindow, token: u32, discard: bool) {
    if window.label() == "main" && token != 0 {
        super::on_main_thread(move || unsafe {
            orbi_end_capture(token, discard);
            orbi_stop_speaking(token);
        });
    }
}

async fn run(
    token: u32,
    progress: Channel<String>,
    start: impl FnOnce() + Send + 'static,
    timeout: Duration,
) -> Result<Vec<u8>, String> {
    let (done, result) = oneshot::channel();
    super::on_main_thread(move || {
        if token == 0 || ACTIVE.with_borrow(|ops| ops.contains_key(&token)) {
            let _ = done.send(Err("Invalid audio session".into()));
            return;
        }
        ACTIVE.with_borrow_mut(|ops| ops.insert(token, Operation { progress, done }));
        start();
    });
    match tokio::time::timeout(timeout, result).await {
        Ok(value) => value.map_err(|_| "Voice session ended".to_string())?,
        Err(_) => {
            super::on_main_thread(move || unsafe {
                orbi_end_capture(token, true);
                orbi_stop_speaking(token);
            });
            Err("Voice session timed out".into())
        }
    }
}

#[tauri::command]
pub async fn speak_local(
    window: WebviewWindow,
    token: u32,
    text: String,
    voice: String,
    speed: f32,
    progress: Channel<String>,
) -> Result<(), String> {
    if window.label() != "main" || !(0.6..=1.5).contains(&speed) || text.trim().is_empty() {
        return Err("Invalid voice request".into());
    }
    let text = CString::new(text).map_err(|_| "Invalid text")?;
    let voice = CString::new(voice).map_err(|_| "Invalid voice")?;
    run(
        token,
        progress,
        move || unsafe { orbi_speak(token, text.as_ptr(), voice.as_ptr(), speed, event) },
        Duration::from_secs(1800),
    )
    .await?;
    Ok(())
}

#[tauri::command]
pub async fn listen_orbi(
    window: WebviewWindow,
    token: u32,
    api_url: String,
    api_key: Option<String>,
    progress: Channel<String>,
) -> Result<serde_json::Value, String> {
    if window.label() != "main" || !super::orbi_host::enabled() {
        return Err("Enable Floating Orbi in Settings first.".into());
    }
    if api_url != super::get_api_base()
        && api_url != format!("http://localhost:{}", super::JARVIS_PORT)
    {
        return Err("Use the local OpenJarvis server for voice. Set the remote model under Inference source.".into());
    }
    let audio = run(
        token,
        progress.clone(),
        move || unsafe { orbi_capture(token, event) },
        Duration::from_secs(120),
    )
    .await?;
    progress
        .send("transcribing".into())
        .map_err(|_| "Voice session ended")?;
    let request =
        super::transcribe_audio(api_url, audio, "recording.wav".into(), None, None, api_key);
    tokio::time::timeout(Duration::from_secs(120), request)
        .await
        .map_err(|_| "Transcription timed out")?
}
