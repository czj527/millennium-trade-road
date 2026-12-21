# Tauri 2 Desktop Shell & Hardware Probe (`src-tauri/`)

This crate hosts the Windows desktop shell for Millennium Trade Road (`frontendDist = ../dist`, `devUrl = http://127.0.0.1:5173`) while preserving the isolated diagnostic fixture (`tauri.probe.conf.json` -> `probe/`).

Implemented desktop capabilities:

1. **`168px` borderless transparent bottom dock (`dock`)**: aligned to the primary/current monitor work area at `round(168 * scaleFactor)` physical height, always-on-top, non-taskbar, non-focus-stealing cold startup and restore (cold startup always opens in `pixel-hud` dock unless explicitly overridden via `--start-skin=sheet`).
2. **`32px` calm quiet information strip (`dock-quiet`)**: `0 FPS` canvas-free bottom strip reachable from dock UI (`Q`), system tray (`32px 静默信息条`), or `--start-mode=dock-quiet`, pinned cleanly to the work-area bottom (`round(32 * scaleFactor)` physical px).
3. **Anchored transparent mini-map / drawer expansion (`dock-map`)**: expands upward from the bottom edge to `min(round(648 * scaleFactor), work_area.height - round(24 * scaleFactor))` without stealing focus; surrounding margins remain transparent over desktop apps.
4. **Standard desktop window (`full`)**: native decorations, taskbar entry, resizable, non-topmost, centered (`1280×760` logical clamped to work area) for full management and the Commercial Data Workbench (`sheet`).
5. **Recoverable whole-window click-through**: `WS_EX_TRANSPARENT | WS_EX_LAYERED` toggle via UI, global hotkey **`Ctrl+Alt+T`**, or **single left-click on the system tray icon** (plus auto-release when expanding to `dock-map` or `full`).
6. **Boss-key hide/restore (`Ctrl+Alt+H`) & System Tray**: hides the window and emits `desktop-action: boss-hidden` so frontend rendering immediately drops to `0 FPS` while wall-clock simulation continues at 1Hz; restoring in dock mode does not steal foreground focus.
7. **Global mode toggle (`Ctrl+Alt+D`) & DPI re-pin**: toggles `dock ↔ full` and re-aligns docked bounds on `ScaleFactorChanged` using the event's live `scale_factor`.

> **Scope note:** click-through uses **whole-window pass-through + guaranteed global hotkey (`Ctrl+Alt+T`) & tray recovery** rather than fragile per-pixel hit testing.

> **Hardware coverage note:** Windows 11 single-display (`1920×1080 @ 125%`) functional, 8-mode performance, and 3-minute automated drift soak baselines are recorded below; DPI/taskbar/multi-monitor geometry math is covered by 3 Rust unit tests (`cargo test`). Live-hardware Windows 10, `150%/200%` display scaling, multi-monitor mixed DPI, non-auto-hide taskbar exclusion, 30+ minute real office soak, low-core thin-and-light laptop CPU profiling, and MSVC production builds remain **unvalidated**.

---

## Files

| Path | Purpose |
| --- | --- |
| `tauri.conf.json` | Main Tauri 2 shell: `devUrl = http://localhost:5173`, `frontendDist = ../dist`, and the transparent borderless bottom-bar window. |
| `src/main.rs` | Window placement, whole-window click-through command, focus tracking, snapshot command, and `probe-state` events. |
| `capabilities/default.json` | Minimal capability for the `main` window: event listen/unlisten only. Window mutation stays in Rust commands. |
| `Cargo.toml`, `Cargo.lock`, `build.rs` | Rust crate, Tauri build glue, and resolved dependency lock. |
| `tauri.probe.conf.json` | Isolated fixture override: changes only `build.frontendDist` to the `probe/` folder. It is not used by normal app commands. |
| `probe/index.html` | Self-contained fixture UI with the Start/Stop button, diagnostics, and raw JSON. It works without Vite, `src/`, or `dist/`. |
| `icons/icon.ico` | Minimal 32x32 placeholder icon required by `tauri-build` for the Windows executable resource. Not final art. |
| `README.md` | This document. |

Generated files under `src-tauri/target/` and `src-tauri/gen/` are ignored.

---

## Window behavior

- Label: `main`; title: `Millennium Trade Road Probe`; identifier: `com.millenniumtraderoad.probe`.
- Initial config: `decorations: false`, `transparent: true`, `alwaysOnTop: true`, `skipTaskbar: true`, `shadow: false`, `resizable: false`, `focus: false`, `visible: false`, `center: false`, initial logical size 960x160.
- In `setup`, while hidden:
  1. Reads the primary monitor (falls back to the current monitor and records a setup warning).
  2. Sets physical size to `work_area.width` x `round(160 * scale_factor)` and physical position to the work-area bottom-left: `x = work_area.x`, `y = work_area.y + work_area.height - height`.
  3. Temporarily disables focusability, calls `show()`, then re-enables focusability. This avoids `SW_SHOW` activation on Windows while keeping the window focusable for the focus probe.
  4. Records failures in `setupWarnings` instead of crashing.
- The window is placed only at startup. It is not re-pinned when the primary display, work area, taskbar, or scale factor changes. Use a restart or future placement API for those cases.
- The HTML document must paint a transparent background. The fixture uses a semi-transparent dark panel so underlying windows remain visible through the bar.
- CSS/HTML transparency works with Tauri's transparent window on this machine; the fixture and any future `src/` UI are responsible for `html, body { background: transparent; }`.

---

## Frontend API contract

All mutations go through custom Rust commands. The capability grants the probe window only `core:event:allow-listen` and `core:event:allow-unlisten`.

### `get_probe_snapshot`

No arguments. Returns a `ProbeSnapshot`:

```js
const snapshot = await window.__TAURI__.core.invoke("get_probe_snapshot");
```

### `set_ignore_cursor_events`

Arguments: `{ ignore: boolean }`. Returns the updated `ProbeSnapshot`.

```js
// Start whole-window pass-through
await window.__TAURI__.core.invoke("set_ignore_cursor_events", { ignore: true });

// Stop whole-window pass-through
await window.__TAURI__.core.invoke("set_ignore_cursor_events", { ignore: false });
```

- `true` calls `set_ignore_cursor_events(true)` on the **entire** `main` window.
- `false` calls `set_ignore_cursor_events(false)`.
- Tauri exposes no getter for this OS state, so `ignoreCursorEvents` mirrors the last successful command. If anything else changes the OS state, the snapshot can be stale.
- The Rust command has **no** automatic timeout. The fixture adds an 8-second safety release; production will need a deliberate recovery design.

### Event `probe-state`

Payload: the same `ProbeSnapshot`. Emitted after a successful click-through change and on `WindowEvent::Focused`, `Moved`, `Resized`, and `ScaleFactorChanged`.

```js
import { listen } from "@tauri-apps/api/event"; // or window.__TAURI__.event.listen in the fixture

const unlisten = await window.__TAURI__.event.listen("probe-state", ({ payload }) => {
  console.log(payload.focused, payload.bounds, payload.currentMonitor);
});
```

`visible` is a live `WebviewWindow::is_visible()` read; it means the window is shown, not that it is unoccluded or on top of every fullscreen app. Poll `get_probe_snapshot` if you need periodic refresh.

### Snapshot shape (camelCase JSON)

```json
{
  "capturedAtUnixMs": 1797520000000,
  "windowLabel": "main",
  "focused": false,
  "visible": true,
  "ignoreCursorEvents": false,
  "clickThroughScope": "whole-window-only",
  "localHitRegionTesting": "unresolved",
  "bounds": {
    "outerPosition": { "x": 0, "y": 880 },
    "innerPosition": { "x": 0, "y": 880 },
    "outerSize": { "width": 1920, "height": 200 },
    "innerSize": { "width": 1920, "height": 200 },
    "logicalOuterSize": { "width": 1536, "height": 160 },
    "logicalInnerSize": { "width": 1536, "height": 160 },
    "scaleFactor": 1.25
  },
  "currentMonitor": {
    "name": "\\\\.\\DISPLAY1",
    "position": { "x": 0, "y": 0 },
    "size": { "width": 1920, "height": 1080 },
    "workArea": { "x": 0, "y": 0, "width": 1920, "height": 1080 },
    "scaleFactor": 1.25
  },
  "primaryMonitor": { "...": "same shape or null" },
  "availableMonitors": [{ "...": "array of monitor objects" }],
  "focusGainedEvents": 0,
  "focusLostEvents": 0,
  "lastFocusChangeUnixMs": null,
  "setupWarnings": []
}
```

Focus event counters are raw `WindowEvent::Focused` observations. They can show extra gain/loss events around window-style changes and initialization (see Validation notes). Use the live `focused` field and external OS foreground checks for focus-steal assertions.

---

## Start/Stop behavior and the click-through trap

The fixture has a button labeled `Start ignore-cursor-events` / `Stop ignore-cursor-events`.

- When inactive, clicking it invokes `set_ignore_cursor_events { ignore: true }`.
- When active, the command for stopping is `{ ignore: false }`; the button label switches to Stop.
- **Whole-window pass-through means a mouse click cannot reach the Stop button.** That is the expected Windows behavior, not a bug in the command. It demonstrates why a real bottom bar cannot rely on an in-window pointer control for recovery while the whole window is ignored.
- Fixture-only recovery:
  - Auto-release after 8 seconds so the Stop button becomes clickable again.
  - `Escape` (or keyboard activation of the still-focused button) invokes `{ ignore: false }` if the window still has keyboard focus.
  - `Ctrl+C` in the terminal always kills the app.
- Production needs one of: per-region hit testing with an interactive strip, a non-pass-through control surface, a global hotkey, or a tray menu. Those choices are **out of scope and unresolved** here.

---

## Exact commands

Run from the repository root. Prerequisites: Rust (MSVC toolchain on Windows), WebView2 Runtime, Node/npm, and a working Tauri 2 CLI path (`npx` is used below so no root `package.json` change is required).

### 1. Vite development (`devUrl = http://localhost:5173`)

Terminal A:

```bash
npm run dev
```

Terminal B:

```bash
npx --yes @tauri-apps/cli@2 dev
```

The Vite dev server must be reachable at `http://localhost:5173` before Tauri launches. If the frontend scaffold binds a different port or only one address family, align it outside this probe so that exact URL responds; do not run `tauri dev` before Vite is listening.

### 2. Production-asset shell (`frontendDist = ../dist`)

```bash
npm run build
npx --yes @tauri-apps/cli@2 build --no-bundle
```

`../dist` must exist and contain the built frontend. `bundle.active` is `false`, so no installer is generated; `--no-bundle` is explicit. Expected binary: `src-tauri/target/release/millennium-trade-road-probe.exe`.

### 3. Isolated fixture (no Vite, no `src/`, no `dist/`)

```bash
npx --yes @tauri-apps/cli@2 build --debug --no-bundle --config src-tauri/tauri.probe.conf.json
./src-tauri/target/debug/millennium-trade-road-probe.exe
```

PowerShell:

```powershell
.\src-tauri\target\debug\millennium-trade-road-probe.exe
```

`tauri.probe.conf.json` overrides only `build.frontendDist` to `probe`, so the fixture is embedded as production assets. In debug builds the console is visible and can become the foreground window; release builds compile with `windows_subsystem = "windows"` and have no console.

### 4. Rust checks

```bash
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo check --manifest-path src-tauri/Cargo.toml
```

---

## Manual probe matrix

Run this on real hardware. Record OS build, WebView2 version, GPU, display layout, scale percentages, and whether the build was debug or release. Do not mark an item passed from a single machine.

| ID | Case | Steps | Record / pass criterion |
| --- | --- | --- | --- |
| P0 | Baseline launch | Launch the debug fixture or release shell. | Window appears at the bottom of the primary work area with no title bar, no taskbar button, always on top, and transparent HTML regions. `setupWarnings` is empty. Record any flash, console window, or wrong initial position. |
| P1 | Transparency and layering | Put a bright document/desktop behind the bar; enable/disable pass-through; open a maximized normal window, a fullscreen app, Task View, virtual desktop, and UAC prompt if safe. | Underlying content is visible through transparent pixels. Record z-order against fullscreen/exclusive apps, taskbar auto-hide, and whether transparency shows black/white artifacts. |
| P2 | Whole-window click-through | Start the fixture with a second window behind it. Click Start. Click a background window/desktop icon under the bar. Then wait for auto-release, click Stop, and click the bar again. | Background receives the click while the bar remains on top. Window style changes to include `WS_EX_TRANSPARENT` + `WS_EX_LAYERED` (observed locally). Stop by mouse is unreachable while active; record which recovery works (8 s auto-release, Escape with keyboard focus, Ctrl+C). Mark regional hit testing as untested. |
| P3 | Focus behavior | Activate Notepad/browser/IDE before launch. Launch the probe. Then click the bar, click under it with pass-through off and on, and cycle between the office app and the bar at least 10 times. Watch `focused`, focus counters, and Windows foreground title. | Record how many times launch or bar interaction steals foreground (target: 0 for automatic actions). Test both debug and release builds; a debug console is not the bar window. Do not rely only on Tauri focus counters. |
| P4 | Visibility semantics | With other windows covering the bar, minimize/restore, use Task View/virtual desktops, lock/unlock, sleep/resume. Note that this probe has no hide/show command. | Record when `visible` stays true despite occlusion, and whether any action hides or loses the window. Hidden-state testing requires a future show/hide API. |
| P5 | Bounds and single-display DPI | Test 100%, 125%, 150%, 200% scaling, and 100% + 125% / 150% + 200% combinations. For each, relaunch and compare `bounds`, `currentMonitor`, `primaryMonitor`, and `availableMonitors`. Include taskbar on each edge and auto-hide. | Physical height is `round(160 * scaleFactor)`, logical height is 160, x equals work-area x, and bottom equals work-area bottom. Record off-by-one rounding, wrong DPI, or placement over the taskbar. |
| P6 | Multi-monitor and mixed DPI | Use at least two monitors with different scales and a non-primary monitor left/above the primary (negative coordinates). Set different primaries and relaunch. Move the window with OS shortcuts/tools if possible and watch `currentMonitor`; change scaling while running. | Record which work area is used at startup, whether negative coordinates are correct, whether current-monitor scale updates, and whether the window drifts after display changes. Expect no automatic re-pin in this probe. |
| P7 | Windows 10 compatibility | Repeat P0-P6 on a real Windows 10 machine with its installed WebView2 Runtime. | Record WebView2 version, transparency artifacts, z-order, taskbar exclusion, focus behavior, click-through style behavior, and any crash/blank webview. Do not claim Win10 support from Win11 results. |
| P8 | Performance and soak | Leave the bar idle for at least 30 minutes over the desktop, then run 30+ minutes while using docs/browser/IDE. Sample main process plus `msedgewebview2.exe` children for CPU, working set/private bytes, handles, and GPU in Task Manager/PerfMon. Repeat with pass-through on/off if useful. | Record idle and active CPU %, memory, handle count, GPU, and any growth over time. This has not been measured here; treat performance as unvalidated. |
| P9 | Recovery and failure | Kill a WebView2 child process, restart Explorer/taskbar, disconnect/reconnect a display, sleep/resume, and toggle pass-through repeatedly. | Record whether the bar survives, recovers focus/click-through, updates bounds, or needs a restart. Note any stale `ignoreCursorEvents` mirror if the OS state changes externally. |

### What must be validated on real hardware

- **Windows 10**: WebView2 transparency, always-on-top z-order, click-through, focus, and taskbar work-area behavior.
- **Mixed-DPI / multi-monitor**: rounding, negative coordinates, per-monitor scale changes, taskbar placement, and restart behavior.
- **Focus**: launch does not take foreground, and at least 10 automated interactions produce zero unintended focus steals on a release build.
- **Performance**: idle and active CPU/GPU/memory over a 30+ minute soak with WebView2 child processes counted.
- **Regional hit testing**: not implemented and not validated.

---

## Validation actually performed in this environment

### Round 3 — Merged Phase A.2 + Phase B Release Shell & 3-Min Drift Soak (2026-12-21)

Environment: Windows 11 Home China (`10.0.26300`, build `26300`); `13th Gen Intel Core i7-13700HX` (16C/24T); `Intel UHD Graphics` + `RTX 4060 Laptop`; single `1920×1080` display at `125%` scaling (`SPI_GETWORKAREA` `1536×864` logical / full work area in monitor report); WebView2 Runtime `159.0.4402.55`; Release build (`millennium-trade-road-probe.exe`, 21.57 MiB, `windows_subsystem = "windows"`, zero console) compiled via `stable-x86_64-pc-windows-gnu` with `-C link-self-contained=yes` + local mingw binutils (`cargo fmt --check`: pass; `cargo test`: **3/3 passed** covering `100%/125%/150%/200%` DPI, non-auto-hide bottom/side taskbars, and negative multi-monitor coordinates).

- **Real Cold-Start Bug Found & Fixed During Probe**: Initial Round 3 probe exposed a real desktop bug where a persisted `localStorage['millennium-trade-road.skin'] = 'sheet'` from an earlier session hijacked subsequent launches into `full` mode and caused 22 focus-steal polls. Fixed in `src/main.ts` so desktop cold startup always boots quietly in `pixel-hud` dock unless explicitly overridden via `--start-skin=sheet`.
- **Re-Verified Functional, Focus & Click-Through (zero `--start-skin` CLI override)**:
  - Cold start over foreground guard window (60 polls × 50ms): `windowMode = "dock"`, `1536.0×168.0` logical (`1920×210` physical @ `1.25×`), `focused = false`, **`launchFocusStealPolls = 0`**, `setupWarnings = []`, `trayReady = true`, hotkeys `Ctrl+Alt+H / T / D` registered.
  - 10 consecutive boss-key (`Ctrl+Alt+H`) hide/restore cycles: **10/10 passed, `0` focus steals**.
  - Click-through (`Ctrl+Alt+T`) inspected on exact main HWND: extended style `0x00040118` → `0x000C0138` (`WS_EX_TRANSPARENT | WS_EX_LAYERED`) → `0x00040118` restored cleanly.
  - Mode switch (`Ctrl+Alt+D`): `dock (1536×168)` → `full (1294.4×797.6)` → `dock (1536×168)`.
  - Visual desktop screenshots inspected (`dock_168px_follow_verified.png`, `dock_168px_corridor.png`, `dock_32px_quiet.png`, `dock_map_transparent.png`): crisp pixel rendering, readable outlined A-Tao & vehicles, transparent margins around `dock-map` popover over live desktop windows, clean `32px` quiet strip.
- **8-Scenario Resource Baseline (7 processes: 1 Rust host + 6 `msedgewebview2.exe`, 5s warmup + 12s sampling)**:
  - `dock-follow-standard` (`168px`, Batch 3 outlined follow cam + shaders, 24–30 FPS): CPU `1.00%` avg (`1.85%` peak), GPU `1.93%` avg (`4.35%` peak), `WorkingSetPrivate` **`111.9 MiB`**, `PrivateCommit` `386.1 MiB`.
  - `dock-follow-lowpower` (`168px`, 15 FPS, no shader): CPU `0.60%` avg (`0.82%` peak), GPU `0.43%` avg (`0.45%` peak), `WorkingSetPrivate` `167.1 MiB`, `PrivateCommit` `315.9 MiB`.
  - `dock-corridor` (`168px`, 2D Corridor Cam): CPU `0.71%` avg (`0.94%` peak), GPU `0.65%` avg (`0.71%` peak), `WorkingSetPrivate` `175.6 MiB`, `PrivateCommit` `302.0 MiB`.
  - `dock-quiet` (`32px`, 0 FPS Calm Quiet Strip): CPU **`0.10%`** avg (`0.24%` peak), GPU **`0.03%`** avg (`0.03%` peak), `WorkingSetPrivate` **`136.0 MiB`**, `PrivateCommit` `255.6 MiB`.
  - `dock-map-popover` (`1536×648` logical, map + follow cam): CPU `1.22%`, GPU `2.25%`, `WorkingSetPrivate` `192.2 MiB`, `PrivateCommit` `451.8 MiB`.
  - `full-pixel` (`1294.4×797.6` logical): CPU `2.18%`, GPU `4.38%`, `WorkingSetPrivate` `193.3 MiB`, `PrivateCommit` `448.4 MiB`.
  - `sheet-workbench` (`0 FPS` pixel render): CPU **`0.14%`**, GPU `0.20%`, `WorkingSetPrivate` `167.4 MiB`, `PrivateCommit` `357.8 MiB`.
  - `boss-hidden` (`0 FPS` render, 1Hz sim): CPU **`0.04%`**, GPU **`0.00%`**, `WorkingSetPrivate` **`138.9 MiB`**, `PrivateCommit` `302.1 MiB`.
- **3-Minute Automated Stability & Drift Soak (`dock-follow-standard`, 180s continuous)**:
  - `t=10s`: CPU `1.09%`, GPU `0.78%`, `WorkingSetPrivate` `153.5 MiB`, `PrivateCommit` `306.5 MiB`, `3806` handles.
  - `t=40s`: CPU `0.72%`, GPU `0.79%`, `WorkingSetPrivate` `181.6 MiB`, `PrivateCommit` `336.3 MiB`, `3864` handles.
  - `t=100s`: CPU `0.92%`, GPU `0.80%`, `WorkingSetPrivate` `136.1 MiB`, `PrivateCommit` `336.5 MiB`, `3832` handles.
  - `t=180s`: CPU `0.71%`, GPU `0.82%`, `WorkingSetPrivate` **`108.7 MiB`**, `PrivateCommit` `334.7 MiB`, `3811` handles (`+5` handles delta; zero upward leak trend).
- **Still Unvalidated (do not overclaim)**: Live-hardware Windows 10, live `100%/150%/200%` display scaling, live multi-monitor mixed DPI & negative coordinates, live non-auto-hide taskbar work-area exclusion, 30+ minute human office soak & 3–5 player playtest (see `docs/PLAYTEST_CHECKLIST.md`), low-core office laptop CPU profile, and MSVC production build.

### Round 2 — Live Phase A Frontend Embedded in Release Shell (2026-12-18)

Environment: Windows 11 Home (Chinese), version `10.0.26300`, build `26300`; `13th Gen Intel Core i7-13700HX` (16C/24T); `Intel UHD Graphics` + `RTX 4060 Laptop`; single `1920×1080` display at `125%` scaling; WebView2 Runtime `159.0.4402.55`; Release build (`windows_subsystem = "windows"`, no console window) compiled via `stable-x86_64-pc-windows-gnu` with `-C link-self-contained=yes` + local mingw binutils (no VS Build Tools installed on this machine).

- **Geometry & DPI**: `dock` launched at `(0, 870)` with physical size `1920×210` (`1536.0×168.0` logical @ `1.25×`), `setupWarnings: []`, `trayReady: true`, and all 3 hotkeys (`Ctrl+Alt+H`, `Ctrl+Alt+T`, `Ctrl+Alt+D`) registered. (An earlier run discovered `Ctrl+Alt+M` conflicted with another app on this machine, so the toggle hotkey was switched to `Ctrl+Alt+D`.)
- **Transparency**: Visually inspected desktop screenshots of both `168px` dock and `dock-map` popover — desktop applications show cleanly through transparent margins above/beside the mini-map popover with zero artifacts.
- **Zero Focus Stealing (OS `GetForegroundWindow` check)**:
  - Startup launch over an active foreground guard window (50 polls × 50ms): **0 focus steals**.
  - 10 consecutive boss-key (`Ctrl+Alt+H`) hide/restore cycles: **10/10 passed, 0 focus steals**.
- **Recoverable Click-Through & Mode Switch**:
  - `Ctrl+Alt+T` switched extended window style `0x00040118 -> 0x000C0138` (`WS_EX_TRANSPARENT | WS_EX_LAYERED`) and restored cleanly back to `0x00040118` on second press.
  - `Ctrl+Alt+D` cleanly cycled `dock (1536×168)` → `full (1294.4×797.6)` → `dock (1536×168)`.
- **Short-window Resource Baseline (7 processes: 1 Rust host + 6 `msedgewebview2.exe`, 5s warmup + 12s sampling)**:
  - `dock-standard` (168px, shaders on, 24–30 FPS): CPU `1.22%` avg (`1.60%` peak), GPU `0.81%` avg (`0.82%` peak), Task Manager `WorkingSetPrivate` **`111.6 MiB`** (host `2.0 MiB` + WebView2 `109.6 MiB`), `PrivateCommit` `296.4 MiB`.
  - `dock-lowpower` (168px, 15 FPS, no shader): CPU `0.71%` avg (`0.87%` peak), GPU `0.42%` avg (`0.43%` peak), `WorkingSetPrivate` **`133.7 MiB`**, `PrivateCommit` `283.9 MiB`.
  - `dock-map-popover`: CPU `1.90%`, GPU `2.35%`, `WorkingSetPrivate` `183.6 MiB`.
  - `full-pixel` (1280×760 map + road): CPU `3.58%`, GPU `4.61%`, `WorkingSetPrivate` `179.1 MiB`, `PrivateCommit` `436.0 MiB`.
  - `sheet-workbench` (0 FPS pixel render): CPU `0.22%`, GPU `0.20%`, `WorkingSetPrivate` `150.6 MiB`.
  - `boss-hidden` (0 FPS render, 1Hz sim): CPU **`0.04%`** (`0.13%` peak), GPU **`0.04%`** (`0.12%` peak), `WorkingSetPrivate` **`140.0 MiB`**.
- **Still unvalidated**: MSVC production build, Windows 10, `100%/150%/200%` scaling, multi-monitor/mixed DPI, non-auto-hide taskbar work-area exclusion, 30+ minute soak test, and lower-core-count thin-and-light laptops (note: `1.22%` on a 24-thread i7-13700HX scales to ~`2.5%–4%` on a 4–8 thread office laptop).

### Round 1 — Isolated Fixture Debug Probe (Archived Baseline)

Environment: Windows 11 Home (Chinese), version `10.0.26200`, build 26200; one 1920x1080 display at 125% scaling (120 DPI); WebView2 Runtime `159.0.4402.55`.

- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`: passed.
- Default MSVC toolchain: **not run successfully**. This environment has no Visual Studio C++ `link.exe`; Cargo picked up Git's `/usr/bin/link` and failed at build-script linking before compiling the probe. A normal MSVC build remains required on a developer/target machine.
- GNU fallback used for local validation: `cargo check` passed with the installed `stable-x86_64-pc-windows-gnu` Rust toolchain plus a temporary portable w64devkit outside the repository (for the assembler/linker and a copied `libgcc_eh.a`). This is a local workaround, not the supported Tauri Windows build path.
- Isolated fixture debug build with Tauri CLI `2.13.1` and resolved `tauri 2.13.1` passed:
  `npx --yes @tauri-apps/cli@2 build --debug --no-bundle --config src-tauri/tauri.probe.conf.json`
  produced `src-tauri/target/debug/millennium-trade-road-probe.exe`.
- Runtime smoke test of that debug binary on this single display:
  - Loaded the fixture; snapshot showed no setup warnings; window was visible at `(0, 880)` with physical size `1920x200`, logical size `1536x160`, scale `1.25x`, and topmost style.
  - Transparency was visually observed through the fixture's semi-transparent panel. The work area reported by this session was the full `1920x1080` screen, so taskbar-excluded work-area placement and auto-hide behavior were not exercised.
  - Clicking the fixture's Start button changed the window extended style from `0x00040118` to `0x000C0138` (adding `WS_EX_TRANSPARENT` and `WS_EX_LAYERED`). A click inside the bar's bounds at `(700, 950)` landed on a background test window, which recorded the mouse-down and became foreground; the bar stayed topmost with pass-through shown active.
  - The fixture's 8-second safety release restored the style to `0x00040118`. A second Start followed by `Escape` also restored it immediately while the window retained keyboard focus.
  - With another window foreground before launch, the probe's main window did not become foreground (50 ms polling for 5 s) after the temporary non-focusable show sequence; the debug console became foreground instead. The first build without that sequence did make the window foreground on launch. The snapshot still reported one initial focus-gain event with zero loss in the final build despite the window not being foreground, so use live `focused` plus OS foreground checks when recording focus results.
- Not run or not measured: Vite dev URL live connection, production `../dist` build, MSVC build, release-build focus/click-through run, 100%/150%/200% scaling, multi-monitor/mixed DPI, Windows 10, 30-minute soak/performance, hidden/minimized visibility states, fullscreen/UAC/virtual-desktop behavior, and any regional hit testing.
