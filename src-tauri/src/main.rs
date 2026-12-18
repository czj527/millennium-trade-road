#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, State, WebviewWindow,
    WindowEvent,
};

const WINDOW_LABEL: &str = "main";
const PROBE_STATE_EVENT: &str = "probe-state";
const BAR_HEIGHT_LOGICAL_PX: f64 = 160.0;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PixelPoint {
    x: i32,
    y: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PixelSize {
    width: u32,
    height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LogicalDimensions {
    width: f64,
    height: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PixelRect {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MonitorInfo {
    name: Option<String>,
    position: PixelPoint,
    size: PixelSize,
    work_area: PixelRect,
    scale_factor: f64,
}

impl From<&Monitor> for MonitorInfo {
    fn from(monitor: &Monitor) -> Self {
        let position = monitor.position();
        let size = monitor.size();
        let work_area = monitor.work_area();

        Self {
            name: monitor.name().cloned(),
            position: PixelPoint {
                x: position.x,
                y: position.y,
            },
            size: PixelSize {
                width: size.width,
                height: size.height,
            },
            work_area: PixelRect {
                x: work_area.position.x,
                y: work_area.position.y,
                width: work_area.size.width,
                height: work_area.size.height,
            },
            scale_factor: monitor.scale_factor(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowBounds {
    outer_position: PixelPoint,
    inner_position: PixelPoint,
    outer_size: PixelSize,
    inner_size: PixelSize,
    logical_outer_size: LogicalDimensions,
    logical_inner_size: LogicalDimensions,
    scale_factor: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProbeSnapshot {
    captured_at_unix_ms: u64,
    window_label: String,
    focused: bool,
    visible: bool,
    ignore_cursor_events: bool,
    click_through_scope: &'static str,
    local_hit_region_testing: &'static str,
    bounds: WindowBounds,
    current_monitor: Option<MonitorInfo>,
    primary_monitor: Option<MonitorInfo>,
    available_monitors: Vec<MonitorInfo>,
    focus_gained_events: u64,
    focus_lost_events: u64,
    last_focus_change_unix_ms: Option<u64>,
    setup_warnings: Vec<String>,
}

struct ProbeState {
    ignore_cursor_events: AtomicBool,
    focus_gained_events: AtomicU64,
    focus_lost_events: AtomicU64,
    last_focus_change_unix_ms: AtomicU64,
    setup_warnings: Mutex<Vec<String>>,
}

impl Default for ProbeState {
    fn default() -> Self {
        Self {
            ignore_cursor_events: AtomicBool::new(false),
            focus_gained_events: AtomicU64::new(0),
            focus_lost_events: AtomicU64::new(0),
            last_focus_change_unix_ms: AtomicU64::new(0),
            setup_warnings: Mutex::new(Vec::new()),
        }
    }
}

impl ProbeState {
    fn record_setup_warning(&self, warning: impl Into<String>) {
        match self.setup_warnings.lock() {
            Ok(mut warnings) => warnings.push(warning.into()),
            Err(_) => eprintln!("probe: setup warning lock poisoned"),
        }
    }

    fn setup_warnings(&self) -> Vec<String> {
        match self.setup_warnings.lock() {
            Ok(warnings) => warnings.clone(),
            Err(_) => vec!["setup warning lock poisoned".to_string()],
        }
    }
}

fn warn_setup(state: &ProbeState, message: impl Into<String>) {
    let message = message.into();
    eprintln!("probe: {message}");
    state.record_setup_warning(message);
}

fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn record_focus_event(state: &ProbeState, focused: bool) {
    if focused {
        state.focus_gained_events.fetch_add(1, Ordering::SeqCst);
    } else {
        state.focus_lost_events.fetch_add(1, Ordering::SeqCst);
    }
    state
        .last_focus_change_unix_ms
        .store(now_unix_ms(), Ordering::SeqCst);
}

fn build_snapshot(window: &WebviewWindow, state: &ProbeState) -> Result<ProbeSnapshot, String> {
    let outer_position = window
        .outer_position()
        .map_err(|error| format!("outer_position failed: {error}"))?;
    let inner_position = window
        .inner_position()
        .map_err(|error| format!("inner_position failed: {error}"))?;
    let outer_size = window
        .outer_size()
        .map_err(|error| format!("outer_size failed: {error}"))?;
    let inner_size = window
        .inner_size()
        .map_err(|error| format!("inner_size failed: {error}"))?;
    let scale_factor = window
        .scale_factor()
        .map_err(|error| format!("scale_factor failed: {error}"))?;
    let focused = window
        .is_focused()
        .map_err(|error| format!("is_focused failed: {error}"))?;
    let visible = window
        .is_visible()
        .map_err(|error| format!("is_visible failed: {error}"))?;
    let current_monitor = window
        .current_monitor()
        .map_err(|error| format!("current_monitor failed: {error}"))?;
    let primary_monitor = window
        .primary_monitor()
        .map_err(|error| format!("primary_monitor failed: {error}"))?;
    let available_monitors = window
        .available_monitors()
        .map_err(|error| format!("available_monitors failed: {error}"))?;
    let last_focus_change = state.last_focus_change_unix_ms.load(Ordering::SeqCst);

    Ok(ProbeSnapshot {
        captured_at_unix_ms: now_unix_ms(),
        window_label: window.label().to_string(),
        focused,
        visible,
        ignore_cursor_events: state.ignore_cursor_events.load(Ordering::SeqCst),
        click_through_scope: "whole-window-only",
        local_hit_region_testing: "unresolved",
        bounds: WindowBounds {
            outer_position: PixelPoint {
                x: outer_position.x,
                y: outer_position.y,
            },
            inner_position: PixelPoint {
                x: inner_position.x,
                y: inner_position.y,
            },
            outer_size: PixelSize {
                width: outer_size.width,
                height: outer_size.height,
            },
            inner_size: PixelSize {
                width: inner_size.width,
                height: inner_size.height,
            },
            logical_outer_size: LogicalDimensions {
                width: outer_size.width as f64 / scale_factor,
                height: outer_size.height as f64 / scale_factor,
            },
            logical_inner_size: LogicalDimensions {
                width: inner_size.width as f64 / scale_factor,
                height: inner_size.height as f64 / scale_factor,
            },
            scale_factor,
        },
        current_monitor: current_monitor.as_ref().map(MonitorInfo::from),
        primary_monitor: primary_monitor.as_ref().map(MonitorInfo::from),
        available_monitors: available_monitors.iter().map(MonitorInfo::from).collect(),
        focus_gained_events: state.focus_gained_events.load(Ordering::SeqCst),
        focus_lost_events: state.focus_lost_events.load(Ordering::SeqCst),
        last_focus_change_unix_ms: (last_focus_change != 0).then_some(last_focus_change),
        setup_warnings: state.setup_warnings(),
    })
}

fn emit_snapshot(app: &AppHandle) {
    let Some(window) = app.get_webview_window(WINDOW_LABEL) else {
        return;
    };
    let state = app.state::<ProbeState>();

    match build_snapshot(&window, state.inner()) {
        Ok(snapshot) => {
            if let Err(error) = app.emit(PROBE_STATE_EVENT, snapshot) {
                eprintln!("probe: failed to emit {PROBE_STATE_EVENT}: {error}");
            }
        }
        Err(error) => eprintln!("probe: failed to build snapshot for event: {error}"),
    }
}

fn sync_snapshot_on_window_event(app: &AppHandle, event: &WindowEvent) {
    let state = app.state::<ProbeState>();
    match event {
        WindowEvent::Focused(focused) => record_focus_event(state.inner(), *focused),
        WindowEvent::Moved(_)
        | WindowEvent::Resized(_)
        | WindowEvent::ScaleFactorChanged { .. } => {}
        _ => return,
    }
    emit_snapshot(app);
}

/// Places the probe across the bottom of the primary monitor's work area.
/// The window is kept hidden until this runs in `setup`, avoiding a flash at the default position.
fn place_at_bottom(window: &WebviewWindow, state: &ProbeState) -> Result<(), String> {
    let monitor = match window
        .primary_monitor()
        .map_err(|error| format!("primary_monitor failed: {error}"))?
    {
        Some(monitor) => monitor,
        None => {
            state.record_setup_warning(
                "primary monitor was not reported; using current monitor for bottom placement",
            );
            window
                .current_monitor()
                .map_err(|error| format!("current_monitor failed: {error}"))?
                .ok_or_else(|| "no monitor was reported".to_string())?
        }
    };

    let work_area = monitor.work_area();
    let scale_factor = monitor.scale_factor();
    let target_height = (BAR_HEIGHT_LOGICAL_PX * scale_factor).round();
    if !target_height.is_finite() || target_height < 1.0 {
        return Err(format!(
            "invalid target height from scale factor {scale_factor}"
        ));
    }

    let width = work_area.size.width.max(1);
    let height = (target_height as u32)
        .min(work_area.size.height.max(1))
        .max(1);
    let x = work_area.position.x;
    let y = work_area.position.y + work_area.size.height as i32 - height as i32;

    window
        .set_size(PhysicalSize::new(width, height))
        .map_err(|error| format!("set_size failed: {error}"))?;
    window
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|error| format!("set_position failed: {error}"))?;

    Ok(())
}

#[tauri::command]
fn get_probe_snapshot(
    window: WebviewWindow,
    state: State<'_, ProbeState>,
) -> Result<ProbeSnapshot, String> {
    build_snapshot(&window, state.inner())
}

/// Whole-window ignore-cursor-events switch.
///
/// `true` starts pass-through for the entire probe window; `false` stops it. There is no Tauri
/// getter for this OS state, so `ignoreCursorEvents` in the snapshot mirrors the last successful
/// command. This does not implement per-region hit testing.
#[tauri::command]
fn set_ignore_cursor_events(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ProbeState>,
    ignore: bool,
) -> Result<ProbeSnapshot, String> {
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|error| format!("set_ignore_cursor_events({ignore}) failed: {error}"))?;
    state.ignore_cursor_events.store(ignore, Ordering::SeqCst);

    let snapshot = build_snapshot(&window, state.inner())?;
    if let Err(error) = app.emit(PROBE_STATE_EVENT, snapshot.clone()) {
        eprintln!("probe: failed to emit {PROBE_STATE_EVENT}: {error}");
    }
    Ok(snapshot)
}

fn main() {
    tauri::Builder::default()
        .manage(ProbeState::default())
        .invoke_handler(tauri::generate_handler![
            get_probe_snapshot,
            set_ignore_cursor_events
        ])
        .setup(|app| {
            let state = app.state::<ProbeState>();
            let Some(window) = app.get_webview_window(WINDOW_LABEL) else {
                state.record_setup_warning("window 'main' was not created");
                return Ok(());
            };

            if let Err(error) = place_at_bottom(&window, state.inner()) {
                warn_setup(state.inner(), format!("bottom placement failed: {error}"));
            }

            // The window starts hidden so it can be placed first. tao maps `show()` to SW_SHOW,
            // which activates the window, so temporarily make it non-focusable while showing.
            // This keeps launch from taking foreground focus on Windows while leaving the window
            // focusable for the focus/visibility probe afterwards.
            if let Err(error) = window.set_focusable(false) {
                warn_setup(
                    state.inner(),
                    format!("set_focusable(false) before show failed: {error}"),
                );
            }
            if let Err(error) = window.show() {
                warn_setup(state.inner(), format!("window.show failed: {error}"));
            }
            if let Err(error) = window.set_focusable(true) {
                warn_setup(
                    state.inner(),
                    format!("set_focusable(true) after show failed: {error}"),
                );
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == WINDOW_LABEL {
                sync_snapshot_on_window_event(window.app_handle(), event);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running the Tauri probe");
}
