#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::image::Image;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, State, WebviewWindow,
    WindowEvent,
};

const WINDOW_LABEL: &str = "main";
const PROBE_STATE_EVENT: &str = "probe-state";
const DESKTOP_ACTION_EVENT: &str = "desktop-action";

const QUIET_HEIGHT_LOGICAL_PX: f64 = 32.0;
const BAR_HEIGHT_LOGICAL_PX: f64 = 168.0;
const DOCK_MAP_HEIGHT_LOGICAL_PX: f64 = 648.0;
const FULL_WIDTH_LOGICAL_PX: f64 = 1280.0;
const FULL_HEIGHT_LOGICAL_PX: f64 = 760.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum WindowMode {
    DockQuiet,
    Dock,
    DockMap,
    Full,
}

fn dock_height_for_mode(mode: WindowMode) -> Option<f64> {
    match mode {
        WindowMode::DockQuiet => Some(QUIET_HEIGHT_LOGICAL_PX),
        WindowMode::Dock => Some(BAR_HEIGHT_LOGICAL_PX),
        WindowMode::DockMap => Some(DOCK_MAP_HEIGHT_LOGICAL_PX),
        WindowMode::Full => None,
    }
}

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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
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
    window_mode: WindowMode,
    bar_height_logical_px: f64,
    focused: bool,
    visible: bool,
    boss_hidden: bool,
    ignore_cursor_events: bool,
    click_through_scope: &'static str,
    click_through_recovery: &'static str,
    local_hit_region_testing: &'static str,
    tray_ready: bool,
    hotkeys_registered: Vec<String>,
    bounds: WindowBounds,
    current_monitor: Option<MonitorInfo>,
    primary_monitor: Option<MonitorInfo>,
    available_monitors: Vec<MonitorInfo>,
    focus_gained_events: u64,
    focus_lost_events: u64,
    last_focus_change_unix_ms: Option<u64>,
    setup_warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopActionPayload {
    action: &'static str,
    snapshot: Option<ProbeSnapshot>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StartupConfig {
    mode: Option<WindowMode>,
    skin: Option<String>,
    camera: Option<String>,
    low_power: Option<bool>,
    shader_enabled: Option<bool>,
    boss_hidden: bool,
    #[serde(skip)]
    probe_dump_path: Option<PathBuf>,
}

impl StartupConfig {
    fn from_args() -> Self {
        let mut mode: Option<WindowMode> = None;
        let mut skin: Option<String> = None;
        let mut camera: Option<String> = None;
        let mut low_power: Option<bool> = None;
        let mut shader_enabled: Option<bool> = None;
        let mut boss_hidden = false;
        let mut probe_dump_path: Option<PathBuf> = None;

        for arg in std::env::args().skip(1) {
            if let Some(val) = arg.strip_prefix("--start-mode=") {
                mode = match val {
                    "dock-quiet" => Some(WindowMode::DockQuiet),
                    "dock" => Some(WindowMode::Dock),
                    "dock-map" => Some(WindowMode::DockMap),
                    "full" => Some(WindowMode::Full),
                    _ => mode,
                };
            } else if let Some(val) = arg.strip_prefix("--start-skin=") {
                if val == "sheet" || val == "pixel-hud" {
                    skin = Some(val.to_string());
                }
            } else if let Some(val) = arg.strip_prefix("--start-cam=") {
                if val == "follow" || val == "corridor" {
                    camera = Some(val.to_string());
                }
            } else if arg == "--low-power" {
                low_power = Some(true);
            } else if arg == "--no-low-power" {
                low_power = Some(false);
            } else if arg == "--no-shader" {
                shader_enabled = Some(false);
            } else if arg == "--shader" {
                shader_enabled = Some(true);
            } else if arg == "--start-hidden" {
                boss_hidden = true;
            } else if let Some(val) = arg.strip_prefix("--probe-dump=") {
                if !val.trim().is_empty() {
                    probe_dump_path = Some(PathBuf::from(val));
                }
            }
        }

        if skin.as_deref() == Some("sheet") && mode.is_none() {
            mode = Some(WindowMode::Full);
        }

        Self {
            mode,
            skin,
            camera,
            low_power,
            shader_enabled,
            boss_hidden,
            probe_dump_path,
        }
    }
}

struct ProbeState {
    window_mode: Mutex<WindowMode>,
    boss_hidden: AtomicBool,
    ignore_cursor_events: AtomicBool,
    tray_ready: AtomicBool,
    hotkeys_registered: Mutex<Vec<String>>,
    focus_gained_events: AtomicU64,
    focus_lost_events: AtomicU64,
    last_focus_change_unix_ms: AtomicU64,
    setup_warnings: Mutex<Vec<String>>,
    startup: StartupConfig,
}

impl ProbeState {
    fn new(startup: StartupConfig) -> Self {
        let initial_mode = startup.mode.unwrap_or(WindowMode::Dock);
        Self {
            window_mode: Mutex::new(initial_mode),
            boss_hidden: AtomicBool::new(startup.boss_hidden),
            ignore_cursor_events: AtomicBool::new(false),
            tray_ready: AtomicBool::new(false),
            hotkeys_registered: Mutex::new(Vec::new()),
            focus_gained_events: AtomicU64::new(0),
            focus_lost_events: AtomicU64::new(0),
            last_focus_change_unix_ms: AtomicU64::new(0),
            setup_warnings: Mutex::new(Vec::new()),
            startup,
        }
    }

    fn current_mode(&self) -> WindowMode {
        self.window_mode
            .lock()
            .map(|guard| *guard)
            .unwrap_or(WindowMode::Dock)
    }

    fn set_mode(&self, mode: WindowMode) {
        if let Ok(mut guard) = self.window_mode.lock() {
            *guard = mode;
        }
    }

    fn set_hotkeys(&self, hotkeys: Vec<String>) {
        if let Ok(mut guard) = self.hotkeys_registered.lock() {
            *guard = hotkeys;
        }
    }

    fn hotkeys(&self) -> Vec<String> {
        self.hotkeys_registered
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    fn record_setup_warning(&self, warning: impl Into<String>) {
        match self.setup_warnings.lock() {
            Ok(mut warnings) => warnings.push(warning.into()),
            Err(_) => eprintln!("desktop: setup warning lock poisoned"),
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
    eprintln!("desktop: {message}");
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

fn dump_snapshot_if_requested(state: &ProbeState, snapshot: &ProbeSnapshot) {
    let Some(path) = &state.startup.probe_dump_path else {
        return;
    };
    if let Ok(json) = serde_json::to_string_pretty(snapshot) {
        let _ = fs::write(path, json);
    }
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

    let snapshot = ProbeSnapshot {
        captured_at_unix_ms: now_unix_ms(),
        window_label: window.label().to_string(),
        window_mode: state.current_mode(),
        bar_height_logical_px: BAR_HEIGHT_LOGICAL_PX,
        focused,
        visible,
        boss_hidden: state.boss_hidden.load(Ordering::SeqCst),
        ignore_cursor_events: state.ignore_cursor_events.load(Ordering::SeqCst),
        click_through_scope: "whole-window-only",
        click_through_recovery: "global-hotkey-ctrl-alt-t+tray-click",
        local_hit_region_testing: "unresolved",
        tray_ready: state.tray_ready.load(Ordering::SeqCst),
        hotkeys_registered: state.hotkeys(),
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
    };
    dump_snapshot_if_requested(state, &snapshot);
    Ok(snapshot)
}

fn emit_snapshot(app: &AppHandle) -> Option<ProbeSnapshot> {
    let window = app.get_webview_window(WINDOW_LABEL)?;
    let state = app.state::<ProbeState>();
    match build_snapshot(&window, state.inner()) {
        Ok(snapshot) => {
            if let Err(error) = app.emit(PROBE_STATE_EVENT, snapshot.clone()) {
                eprintln!("desktop: failed to emit {PROBE_STATE_EVENT}: {error}");
            }
            Some(snapshot)
        }
        Err(error) => {
            eprintln!("desktop: failed to build snapshot for event: {error}");
            None
        }
    }
}

fn emit_action(app: &AppHandle, action: &'static str) {
    let snapshot = emit_snapshot(app);
    let payload = DesktopActionPayload { action, snapshot };
    if let Err(error) = app.emit(DESKTOP_ACTION_EVENT, payload) {
        eprintln!("desktop: failed to emit {DESKTOP_ACTION_EVENT}: {error}");
    }
}

fn resolve_target_monitor(window: &WebviewWindow, state: &ProbeState) -> Result<Monitor, String> {
    if let Some(monitor) = window
        .current_monitor()
        .map_err(|error| format!("current_monitor failed: {error}"))?
    {
        return Ok(monitor);
    }
    match window
        .primary_monitor()
        .map_err(|error| format!("primary_monitor failed: {error}"))?
    {
        Some(monitor) => Ok(monitor),
        None => {
            state.record_setup_warning("no current or primary monitor was reported");
            Err("no monitor was reported".to_string())
        }
    }
}

/// Shows the window without activating it (zero foreground focus stealing on Windows).
fn show_without_focus(window: &WebviewWindow) -> Result<(), String> {
    window
        .set_focusable(false)
        .map_err(|error| format!("set_focusable(false) failed: {error}"))?;
    let show_res = window
        .show()
        .map_err(|error| format!("window.show failed: {error}"));
    let restore_res = window
        .set_focusable(true)
        .map_err(|error| format!("set_focusable(true) failed: {error}"));
    show_res?;
    restore_res?;
    Ok(())
}

/// Pure work-area-respecting bottom dock geometry calculation (unit-tested across DPI & multi-monitor layouts).
fn compute_docked_rect(
    work_area: PixelRect,
    scale_factor: f64,
    logical_height: f64,
) -> Result<PixelRect, String> {
    if !scale_factor.is_finite() || scale_factor <= 0.0 {
        return Err(format!("invalid scale factor {scale_factor}"));
    }
    let target_height = (logical_height * scale_factor).round();
    if !target_height.is_finite() || target_height < 1.0 {
        return Err(format!(
            "invalid target height from scale factor {scale_factor}"
        ));
    }

    let width = work_area.width.max(1);
    let top_margin_px = (24.0 * scale_factor).round().max(1.0) as u32;
    let max_h = if logical_height > BAR_HEIGHT_LOGICAL_PX {
        work_area.height.saturating_sub(top_margin_px).max(1)
    } else {
        work_area.height.max(1)
    };
    let height = (target_height as u32).min(max_h).max(1);
    let x = work_area.x;
    let y = work_area.y + work_area.height as i32 - height as i32;

    Ok(PixelRect {
        x,
        y,
        width,
        height,
    })
}

/// Pure centered full-window geometry calculation clamped safely inside the monitor work area.
fn compute_full_rect(work_area: PixelRect, scale_factor: f64) -> PixelRect {
    let eff_scale = if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    };
    let max_w = ((work_area.width as f64) * 0.94).round() as u32;
    let max_h = ((work_area.height as f64) * 0.92).round() as u32;
    let width = ((FULL_WIDTH_LOGICAL_PX * eff_scale).round() as u32)
        .min(max_w.max(640).min(work_area.width.max(1)))
        .max(1);
    let height = ((FULL_HEIGHT_LOGICAL_PX * eff_scale).round() as u32)
        .min(max_h.max(480).min(work_area.height.max(1)))
        .max(1);
    let x = work_area.x + ((work_area.width.saturating_sub(width)) / 2) as i32;
    let y = work_area.y + ((work_area.height.saturating_sub(height)) / 2) as i32;

    PixelRect {
        x,
        y,
        width,
        height,
    }
}

/// Places the window across the bottom of the monitor work area at the requested logical height.
fn place_docked_with_scale(
    window: &WebviewWindow,
    state: &ProbeState,
    logical_height: f64,
    prefer_primary: bool,
    scale_override: Option<f64>,
) -> Result<(), String> {
    let monitor = if prefer_primary {
        match window
            .primary_monitor()
            .map_err(|error| format!("primary_monitor failed: {error}"))?
        {
            Some(m) => m,
            None => {
                state.record_setup_warning(
                    "primary monitor was not reported; falling back to current monitor",
                );
                resolve_target_monitor(window, state)?
            }
        }
    } else {
        resolve_target_monitor(window, state)?
    };

    let wa = monitor.work_area();
    let work_area = PixelRect {
        x: wa.position.x,
        y: wa.position.y,
        width: wa.size.width,
        height: wa.size.height,
    };
    let scale_factor = scale_override.unwrap_or_else(|| monitor.scale_factor());
    let rect = compute_docked_rect(work_area, scale_factor, logical_height)?;

    window
        .set_size(PhysicalSize::new(rect.width, rect.height))
        .map_err(|error| format!("set_size failed: {error}"))?;
    window
        .set_position(PhysicalPosition::new(rect.x, rect.y))
        .map_err(|error| format!("set_position failed: {error}"))?;

    Ok(())
}

fn place_docked(
    window: &WebviewWindow,
    state: &ProbeState,
    logical_height: f64,
    prefer_primary: bool,
) -> Result<(), String> {
    place_docked_with_scale(window, state, logical_height, prefer_primary, None)
}

fn place_full_centered(
    window: &WebviewWindow,
    state: &ProbeState,
    prefer_primary: bool,
) -> Result<(), String> {
    let monitor = if prefer_primary {
        window
            .primary_monitor()
            .map_err(|error| format!("primary_monitor failed: {error}"))?
            .or(window
                .current_monitor()
                .map_err(|error| format!("current_monitor failed: {error}"))?)
            .ok_or_else(|| "no monitor was reported".to_string())?
    } else {
        resolve_target_monitor(window, state)?
    };

    let wa = monitor.work_area();
    let work_area = PixelRect {
        x: wa.position.x,
        y: wa.position.y,
        width: wa.size.width,
        height: wa.size.height,
    };
    let rect = compute_full_rect(work_area, monitor.scale_factor());

    window
        .set_size(PhysicalSize::new(rect.width, rect.height))
        .map_err(|error| format!("set_size failed: {error}"))?;
    window
        .set_position(PhysicalPosition::new(rect.x, rect.y))
        .map_err(|error| format!("set_position failed: {error}"))?;
    Ok(())
}

fn set_click_through_internal(
    window: &WebviewWindow,
    state: &ProbeState,
    ignore: bool,
) -> Result<(), String> {
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|error| format!("set_ignore_cursor_events({ignore}) failed: {error}"))?;
    state.ignore_cursor_events.store(ignore, Ordering::SeqCst);
    Ok(())
}

fn apply_window_mode(
    window: &WebviewWindow,
    state: &ProbeState,
    mode: WindowMode,
    focus: bool,
    prefer_primary: bool,
) -> Result<(), String> {
    state.set_mode(mode);

    match mode {
        WindowMode::DockQuiet => {
            let _ = window.set_decorations(false);
            let _ = window.set_shadow(false);
            let _ = window.set_resizable(false);
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_always_on_top(true);
            place_docked(window, state, QUIET_HEIGHT_LOGICAL_PX, prefer_primary)?;
        }
        WindowMode::Dock => {
            let _ = window.set_decorations(false);
            let _ = window.set_shadow(false);
            let _ = window.set_resizable(false);
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_always_on_top(true);
            place_docked(window, state, BAR_HEIGHT_LOGICAL_PX, prefer_primary)?;
        }
        WindowMode::DockMap => {
            if state.ignore_cursor_events.load(Ordering::SeqCst) {
                let _ = set_click_through_internal(window, state, false);
            }
            let _ = window.set_decorations(false);
            let _ = window.set_shadow(false);
            let _ = window.set_resizable(false);
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_always_on_top(true);
            place_docked(window, state, DOCK_MAP_HEIGHT_LOGICAL_PX, prefer_primary)?;
        }
        WindowMode::Full => {
            if state.ignore_cursor_events.load(Ordering::SeqCst) {
                let _ = set_click_through_internal(window, state, false);
            }
            let _ = window.set_always_on_top(false);
            let _ = window.set_skip_taskbar(false);
            let _ = window.set_decorations(true);
            let _ = window.set_shadow(true);
            let _ = window.set_resizable(true);
            place_full_centered(window, state, prefer_primary)?;
        }
    }

    if !state.boss_hidden.load(Ordering::SeqCst) {
        if focus {
            let _ = window.show();
            let _ = window.set_focus();
        } else if !window.is_visible().unwrap_or(false) {
            show_without_focus(window)?;
        }
    }

    Ok(())
}

fn apply_boss_hidden(
    app: &AppHandle,
    window: &WebviewWindow,
    state: &ProbeState,
    hidden: bool,
) -> Result<ProbeSnapshot, String> {
    state.boss_hidden.store(hidden, Ordering::SeqCst);
    if hidden {
        if state.ignore_cursor_events.load(Ordering::SeqCst) {
            let _ = set_click_through_internal(window, state, false);
        }
        window
            .hide()
            .map_err(|error| format!("window.hide failed: {error}"))?;
        let snapshot = build_snapshot(window, state)?;
        let _ = app.emit(PROBE_STATE_EVENT, snapshot.clone());
        let _ = app.emit(
            DESKTOP_ACTION_EVENT,
            DesktopActionPayload {
                action: "boss-hidden",
                snapshot: Some(snapshot.clone()),
            },
        );
        Ok(snapshot)
    } else {
        let mode = state.current_mode();
        if let Some(h) = dock_height_for_mode(mode) {
            let _ = place_docked(window, state, h, false);
        }
        show_without_focus(window)?;
        let snapshot = build_snapshot(window, state)?;
        let _ = app.emit(PROBE_STATE_EVENT, snapshot.clone());
        let _ = app.emit(
            DESKTOP_ACTION_EVENT,
            DesktopActionPayload {
                action: "boss-restored",
                snapshot: Some(snapshot.clone()),
            },
        );
        Ok(snapshot)
    }
}

fn sync_snapshot_on_window_event(app: &AppHandle, event: &WindowEvent) {
    let state = app.state::<ProbeState>();
    match event {
        WindowEvent::Focused(focused) => record_focus_event(state.inner(), *focused),
        WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
            if let Some(window) = app.get_webview_window(WINDOW_LABEL) {
                if let Some(h) = dock_height_for_mode(state.current_mode()) {
                    let _ = place_docked_with_scale(
                        &window,
                        state.inner(),
                        h,
                        false,
                        Some(*scale_factor),
                    );
                }
            }
        }
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {}
        _ => return,
    }
    let _ = emit_snapshot(app);
}

/// Generates a crisp 16x16 pixel gold-coin RGBA tray icon so tray setup never fails or looks blurry.
fn build_tray_icon_rgba() -> Image<'static> {
    let size = 16usize;
    let mut rgba = vec![0u8; size * size * 4];
    let set = |buf: &mut [u8], x: usize, y: usize, r: u8, g: u8, b: u8, a: u8| {
        let idx = (y * size + x) * 4;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = a;
    };

    for y in 0..size {
        for x in 0..size {
            let dx = x as f32 - 7.5;
            let dy = y as f32 - 7.5;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist <= 7.2 && dist > 6.0 {
                // Dark maritime outline
                set(&mut rgba, x, y, 28, 48, 72, 255);
            } else if dist <= 6.0 && dist > 4.8 {
                // Outer warm gold rim
                let hi = x + y < 15;
                if hi {
                    set(&mut rgba, x, y, 255, 224, 128, 255);
                } else {
                    set(&mut rgba, x, y, 198, 130, 24, 255);
                }
            } else if dist <= 4.8 {
                // Inner coin face + pixel square hole
                if (6..=9).contains(&x) && (6..=9).contains(&y) {
                    set(&mut rgba, x, y, 26, 106, 150, 255);
                } else {
                    set(&mut rgba, x, y, 245, 184, 54, 255);
                }
            }
        }
    }

    Image::new_owned(rgba, size as u32, size as u32)
}

fn setup_tray(app: &AppHandle, state: &ProbeState) -> Result<(), String> {
    let m_dock = MenuItemBuilder::with_id("tray-dock", "168px 底栏陪伴模式")
        .build(app)
        .map_err(|e| format!("menu tray-dock failed: {e}"))?;
    let m_quiet = MenuItemBuilder::with_id("tray-quiet", "32px 静默信息条 (0 FPS)")
        .build(app)
        .map_err(|e| format!("menu tray-quiet failed: {e}"))?;
    let m_full = MenuItemBuilder::with_id("tray-full", "展开完整经营窗口 (Ctrl+Alt+D)")
        .build(app)
        .map_err(|e| format!("menu tray-full failed: {e}"))?;
    let m_wb = MenuItemBuilder::with_id("tray-workbench", "切换商业数据工作台 (B)")
        .build(app)
        .map_err(|e| format!("menu tray-workbench failed: {e}"))?;
    let m_pass = MenuItemBuilder::with_id("tray-click-through", "切换鼠标穿透 (Ctrl+Alt+T)")
        .build(app)
        .map_err(|e| format!("menu tray-click-through failed: {e}"))?;
    let m_boss = MenuItemBuilder::with_id("tray-boss", "老板键 隐藏/恢复 (Ctrl+Alt+H)")
        .build(app)
        .map_err(|e| format!("menu tray-boss failed: {e}"))?;
    let m_realign = MenuItemBuilder::with_id("tray-realign", "重新贴底对齐")
        .build(app)
        .map_err(|e| format!("menu tray-realign failed: {e}"))?;
    let m_quit = MenuItemBuilder::with_id("tray-quit", "退出千禧淘金路")
        .build(app)
        .map_err(|e| format!("menu tray-quit failed: {e}"))?;

    let menu = MenuBuilder::new(app)
        .item(&m_dock)
        .item(&m_quiet)
        .item(&m_full)
        .item(&m_wb)
        .separator()
        .item(&m_pass)
        .item(&m_boss)
        .item(&m_realign)
        .separator()
        .item(&m_quit)
        .build()
        .map_err(|e| format!("menu build failed: {e}"))?;

    let icon = build_tray_icon_rgba();

    TrayIconBuilder::with_id("mtr-tray")
        .icon(icon)
        .tooltip("千禧淘金路 · 桌面商路（单击解除穿透/恢复显示）")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let Some(window) = app.get_webview_window(WINDOW_LABEL) else {
                return;
            };
            let state = app.state::<ProbeState>();
            match event.id().as_ref() {
                "tray-dock" => {
                    if state.boss_hidden.load(Ordering::SeqCst) {
                        let _ = apply_boss_hidden(app, &window, state.inner(), false);
                    }
                    let _ =
                        apply_window_mode(&window, state.inner(), WindowMode::Dock, false, false);
                    emit_action(app, "mode-dock");
                }
                "tray-quiet" => {
                    if state.boss_hidden.load(Ordering::SeqCst) {
                        let _ = apply_boss_hidden(app, &window, state.inner(), false);
                    }
                    let _ = apply_window_mode(
                        &window,
                        state.inner(),
                        WindowMode::DockQuiet,
                        false,
                        false,
                    );
                    emit_action(app, "mode-quiet");
                }
                "tray-full" => {
                    if state.boss_hidden.load(Ordering::SeqCst) {
                        let _ = apply_boss_hidden(app, &window, state.inner(), false);
                    }
                    let _ =
                        apply_window_mode(&window, state.inner(), WindowMode::Full, true, false);
                    emit_action(app, "mode-full");
                }
                "tray-workbench" => {
                    if state.boss_hidden.load(Ordering::SeqCst) {
                        let _ = apply_boss_hidden(app, &window, state.inner(), false);
                    }
                    emit_action(app, "toggle-workbench");
                }
                "tray-click-through" => {
                    let next = !state.ignore_cursor_events.load(Ordering::SeqCst);
                    let _ = set_click_through_internal(&window, state.inner(), next);
                    emit_action(app, "toggle-click-through");
                }
                "tray-boss" => {
                    let next = !state.boss_hidden.load(Ordering::SeqCst);
                    let _ = apply_boss_hidden(app, &window, state.inner(), next);
                }
                "tray-realign" => {
                    if let Some(h) = dock_height_for_mode(state.current_mode()) {
                        let _ = place_docked(&window, state.inner(), h, false);
                        emit_action(app, "realigned");
                    }
                }
                "tray-quit" => {
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                let Some(window) = app.get_webview_window(WINDOW_LABEL) else {
                    return;
                };
                let state = app.state::<ProbeState>();
                if state.boss_hidden.load(Ordering::SeqCst) {
                    let _ = apply_boss_hidden(app, &window, state.inner(), false);
                } else if state.ignore_cursor_events.load(Ordering::SeqCst) {
                    // Single click on tray ALWAYS recovers click-through!
                    let _ = set_click_through_internal(&window, state.inner(), false);
                    emit_action(app, "toggle-click-through");
                } else {
                    let _ = show_without_focus(&window);
                    let _ = emit_snapshot(app);
                }
            }
        })
        .build(app)
        .map_err(|e| format!("tray build failed: {e}"))?;

    state.tray_ready.store(true, Ordering::SeqCst);
    Ok(())
}

#[cfg(windows)]
mod win_hotkeys {
    use std::sync::mpsc;
    use std::thread;

    use tauri::{AppHandle, Manager};

    use super::{
        apply_boss_hidden, apply_window_mode, emit_action, set_click_through_internal, ProbeState,
        WindowMode, WINDOW_LABEL,
    };

    const MOD_ALT: u32 = 0x0001;
    const MOD_CONTROL: u32 = 0x0002;
    const MOD_NOREPEAT: u32 = 0x4000;
    const WM_HOTKEY: u32 = 0x0312;

    const HK_BOSS: i32 = 1;
    const HK_CLICK_THROUGH: i32 = 2;
    const HK_TOGGLE_MODE: i32 = 3;

    const VK_H: u32 = 0x48;
    const VK_T: u32 = 0x54;
    const VK_D: u32 = 0x44;

    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    struct Msg {
        hwnd: *mut core::ffi::c_void,
        message: u32,
        wparam: usize,
        lparam: isize,
        time: u32,
        pt: Point,
        lprivate: u32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn RegisterHotKey(hwnd: *mut core::ffi::c_void, id: i32, fs_modifiers: u32, vk: u32)
            -> i32;
        fn GetMessageW(
            lp_msg: *mut Msg,
            hwnd: *mut core::ffi::c_void,
            w_msg_filter_min: u32,
            w_msg_filter_max: u32,
        ) -> i32;
    }

    pub fn spawn(app: AppHandle) -> (Vec<String>, Vec<String>) {
        let (tx, rx) = mpsc::sync_channel::<(Vec<String>, Vec<String>)>(1);

        thread::spawn(move || {
            let mut registered = Vec::new();
            let mut warnings = Vec::new();
            let mods = MOD_CONTROL | MOD_ALT | MOD_NOREPEAT;

            unsafe {
                if RegisterHotKey(core::ptr::null_mut(), HK_BOSS, mods, VK_H) != 0 {
                    registered.push("Ctrl+Alt+H".to_string());
                } else {
                    warnings.push("global hotkey Ctrl+Alt+H unavailable (in use)".to_string());
                }
                if RegisterHotKey(core::ptr::null_mut(), HK_CLICK_THROUGH, mods, VK_T) != 0 {
                    registered.push("Ctrl+Alt+T".to_string());
                } else {
                    warnings.push("global hotkey Ctrl+Alt+T unavailable (in use)".to_string());
                }
                if RegisterHotKey(core::ptr::null_mut(), HK_TOGGLE_MODE, mods, VK_D) != 0 {
                    registered.push("Ctrl+Alt+D".to_string());
                } else {
                    warnings.push("global hotkey Ctrl+Alt+D unavailable (in use)".to_string());
                }
            }

            let _ = tx.send((registered, warnings));

            let mut msg = Msg {
                hwnd: core::ptr::null_mut(),
                message: 0,
                wparam: 0,
                lparam: 0,
                time: 0,
                pt: Point { x: 0, y: 0 },
                lprivate: 0,
            };

            loop {
                let ret = unsafe { GetMessageW(&mut msg, core::ptr::null_mut(), 0, 0) };
                if ret <= 0 {
                    break;
                }
                if msg.message != WM_HOTKEY {
                    continue;
                }
                let hk_id = msg.wparam as i32;
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || {
                    let Some(window) = handle.get_webview_window(WINDOW_LABEL) else {
                        return;
                    };
                    let state = handle.state::<ProbeState>();
                    match hk_id {
                        HK_BOSS => {
                            let next = !state.boss_hidden.load(std::sync::atomic::Ordering::SeqCst);
                            let _ = apply_boss_hidden(&handle, &window, state.inner(), next);
                        }
                        HK_CLICK_THROUGH => {
                            if state.boss_hidden.load(std::sync::atomic::Ordering::SeqCst) {
                                return;
                            }
                            let next = !state
                                .ignore_cursor_events
                                .load(std::sync::atomic::Ordering::SeqCst);
                            let _ = set_click_through_internal(&window, state.inner(), next);
                            emit_action(&handle, "toggle-click-through");
                        }
                        HK_TOGGLE_MODE => {
                            if state.boss_hidden.load(std::sync::atomic::Ordering::SeqCst) {
                                let _ = apply_boss_hidden(&handle, &window, state.inner(), false);
                            }
                            let next_mode = if state.current_mode() == WindowMode::Full {
                                WindowMode::Dock
                            } else {
                                WindowMode::Full
                            };
                            let focus = next_mode == WindowMode::Full;
                            let _ =
                                apply_window_mode(&window, state.inner(), next_mode, focus, false);
                            emit_action(
                                &handle,
                                if next_mode == WindowMode::Full {
                                    "mode-full"
                                } else {
                                    "mode-dock"
                                },
                            );
                        }
                        _ => {}
                    }
                });
            }
        });

        rx.recv().unwrap_or_else(|_| {
            (
                Vec::new(),
                vec!["hotkey listener thread exited before registration".to_string()],
            )
        })
    }
}

#[tauri::command]
fn get_probe_snapshot(
    window: WebviewWindow,
    state: State<'_, ProbeState>,
) -> Result<ProbeSnapshot, String> {
    build_snapshot(&window, state.inner())
}

#[tauri::command]
fn get_startup_config(state: State<'_, ProbeState>) -> StartupConfig {
    state.startup.clone()
}

#[tauri::command]
fn set_ignore_cursor_events(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ProbeState>,
    ignore: bool,
) -> Result<ProbeSnapshot, String> {
    set_click_through_internal(&window, state.inner(), ignore)?;
    let snapshot = build_snapshot(&window, state.inner())?;
    let _ = app.emit(PROBE_STATE_EVENT, snapshot.clone());
    Ok(snapshot)
}

#[tauri::command]
fn set_window_mode(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ProbeState>,
    mode: WindowMode,
    focus: Option<bool>,
) -> Result<ProbeSnapshot, String> {
    apply_window_mode(&window, state.inner(), mode, focus.unwrap_or(false), false)?;
    let snapshot = build_snapshot(&window, state.inner())?;
    let _ = app.emit(PROBE_STATE_EVENT, snapshot.clone());
    Ok(snapshot)
}

#[tauri::command]
fn set_boss_hidden(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ProbeState>,
    hidden: bool,
) -> Result<ProbeSnapshot, String> {
    apply_boss_hidden(&app, &window, state.inner(), hidden)
}

#[tauri::command]
fn realign_dock(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ProbeState>,
) -> Result<ProbeSnapshot, String> {
    if let Some(h) = dock_height_for_mode(state.current_mode()) {
        place_docked(&window, state.inner(), h, false)?;
    }
    let snapshot = build_snapshot(&window, state.inner())?;
    let _ = app.emit(PROBE_STATE_EVENT, snapshot.clone());
    Ok(snapshot)
}

fn main() {
    let startup = StartupConfig::from_args();
    tauri::Builder::default()
        .manage(ProbeState::new(startup))
        .invoke_handler(tauri::generate_handler![
            get_probe_snapshot,
            get_startup_config,
            set_ignore_cursor_events,
            set_window_mode,
            set_boss_hidden,
            realign_dock
        ])
        .setup(|app| {
            let state = app.state::<ProbeState>();
            let Some(window) = app.get_webview_window(WINDOW_LABEL) else {
                state.record_setup_warning("window 'main' was not created");
                return Ok(());
            };

            if let Err(error) = setup_tray(app.handle(), state.inner()) {
                warn_setup(state.inner(), format!("tray setup failed: {error}"));
            }

            #[cfg(windows)]
            {
                let (registered, warnings) = win_hotkeys::spawn(app.handle().clone());
                state.set_hotkeys(registered);
                for w in warnings {
                    warn_setup(state.inner(), w);
                }
            }

            let initial_mode = state.current_mode();
            if let Err(error) = apply_window_mode(&window, state.inner(), initial_mode, false, true)
            {
                warn_setup(state.inner(), format!("initial placement failed: {error}"));
            }

            let _ = emit_snapshot(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == WINDOW_LABEL {
                sync_snapshot_on_window_event(window.app_handle(), event);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Millennium Trade Road desktop shell");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn docked_rect_matches_exact_dpi_scales_with_bottom_taskbar() {
        // 1920x1080 @ 100%, 40px non-auto-hide bottom taskbar -> work_area height 1040
        let wa100 = PixelRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        };
        let dock100 = compute_docked_rect(wa100, 1.0, BAR_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(
            dock100,
            PixelRect {
                x: 0,
                y: 872,
                width: 1920,
                height: 168
            }
        );

        // 1920x1080 @ 125%, 50px bottom taskbar -> work_area height 1030
        let wa125 = PixelRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1030,
        };
        let dock125 = compute_docked_rect(wa125, 1.25, BAR_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(
            dock125,
            PixelRect {
                x: 0,
                y: 820,
                width: 1920,
                height: 210
            }
        );
        let quiet125 = compute_docked_rect(wa125, 1.25, QUIET_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(
            quiet125,
            PixelRect {
                x: 0,
                y: 990,
                width: 1920,
                height: 40
            }
        );

        // 2560x1440 @ 150%, 60px bottom taskbar -> work_area height 1380
        let wa150 = PixelRect {
            x: 0,
            y: 0,
            width: 2560,
            height: 1380,
        };
        let dock150 = compute_docked_rect(wa150, 1.5, BAR_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(
            dock150,
            PixelRect {
                x: 0,
                y: 1128,
                width: 2560,
                height: 252
            }
        );
        let map150 = compute_docked_rect(wa150, 1.5, DOCK_MAP_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(
            map150,
            PixelRect {
                x: 0,
                y: 408,
                width: 2560,
                height: 972
            }
        );

        // 3840x2160 @ 200%, 80px bottom taskbar -> work_area height 2080
        let wa200 = PixelRect {
            x: 0,
            y: 0,
            width: 3840,
            height: 2080,
        };
        let dock200 = compute_docked_rect(wa200, 2.0, BAR_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(
            dock200,
            PixelRect {
                x: 0,
                y: 1744,
                width: 3840,
                height: 336
            }
        );
    }

    #[test]
    fn docked_rect_handles_negative_multimonitor_coords_and_side_taskbars() {
        // Left secondary display (-1920, -120) @ 100% with left-docked 64px taskbar
        let wa_neg = PixelRect {
            x: -1856,
            y: -120,
            width: 1856,
            height: 1080,
        };
        let dock = compute_docked_rect(wa_neg, 1.0, BAR_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(
            dock,
            PixelRect {
                x: -1856,
                y: 792,
                width: 1856,
                height: 168
            }
        );

        // Compact 1366x768 @ 150% -> dock-map must clamp to work_area.height - 36px margin
        let wa_small = PixelRect {
            x: 0,
            y: 48,
            width: 1366,
            height: 720,
        };
        let map_clamped = compute_docked_rect(wa_small, 1.5, DOCK_MAP_HEIGHT_LOGICAL_PX).unwrap();
        assert_eq!(map_clamped.height, 720 - 36);
        assert_eq!(map_clamped.y, 48 + 36);
        assert_eq!(
            map_clamped.y + map_clamped.height as i32,
            wa_small.y + wa_small.height as i32
        );
    }

    #[test]
    fn full_rect_centers_inside_work_area_across_dpi() {
        // 1920x1080 @ 150% with 60px bottom taskbar -> work_area 1920x1020
        let wa = PixelRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1020,
        };
        let full = compute_full_rect(wa, 1.5);
        assert!(full.width <= wa.width);
        assert!(full.height <= wa.height);
        assert!(full.x >= wa.x);
        assert!(full.y >= wa.y);
        assert_eq!(full.width, 1805); // 94% of 1920
        assert_eq!(full.height, 938); // 92% of 1020
    }
}
