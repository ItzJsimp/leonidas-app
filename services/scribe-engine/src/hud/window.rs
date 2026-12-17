//! The pill window on Windows: layered (per-pixel alpha), topmost, never activated, and
//! transparent to the mouse except while the meeting pill shows (its buttons take clicks) or the mouse is over a pill (drag it to move it). It runs on its own thread with its own message loop. It reads engine
//! events from a channel and never takes the engine lock. The 30 fps timer and the pixel buffer
//! exist only while the pill is visible.

use super::pill::{self, render_pill, Hit, Meters, PillAction, PillState};
use super::position::{self, Offsets};
use super::render::{render, Mask, TextMask, BARS};
use super::{HudModel, View};
use crate::{Event, State};
use std::collections::VecDeque;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Instant;
use windows_sys::Win32::Foundation::{HWND, POINT, RECT, SIZE};
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::HiDpi::{
    GetDpiForMonitor, SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
    MDT_EFFECTIVE_DPI,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, ReleaseCapture, SetCapture, VK_LBUTTON,
};
use windows_sys::Win32::UI::WindowsAndMessaging::*;

const WM_HUD_EVENT: u32 = WM_APP + 1;
const WM_HUD_QUIT: u32 = WM_APP + 2;
const FRAME_TIMER: usize = 1;
const FRAME_MS: u32 = 33;
/// The meeting pill moves slower (timer, meters) and may stay up for hours.
const MEETING_FRAME_MS: u32 = 100;
/// Gap between the pill and the bottom of the work area, at 100% scale.
const BOTTOM_GAP: f32 = 48.0;
/// Gap between the meeting pill and the top of the work area, at 100% scale. The meeting pill
/// sits at the top so it never covers the dictation pill at the bottom.
const TOP_GAP: f32 = 16.0;
/// How far the mouse must move, in pixels, before a press becomes a drag.
const DRAG_SLOP: i32 = 4;

/// Peak mic level since the last frame, as `f32` bits. The capture callback raises it with
/// `fetch_max` (non-negative `f32` bits order like the numbers); each frame takes it back to 0.
pub type Level = Arc<AtomicU32>;

/// A running pill. Drop closes the window and joins its thread.
pub struct Hud {
    hwnd: usize,
    thread: Option<JoinHandle<()>>,
}

impl Hud {
    /// Wakes the pill so it reads the meeting flag again.
    pub fn notifier(&self) -> impl Fn() + Send + Sync + 'static {
        let hwnd = self.hwnd;
        move || unsafe {
            PostMessageW(hwnd as HWND, WM_HUD_EVENT, 0, 0);
        }
    }

    /// `trigger_at` returns the hotkey time of the current recording, for `hotkey_to_pill_ms`.
    /// `pill` is the meeting pill state, or `None` when no meeting runs; call `notifier()` after a
    /// meeting starts. `act` runs a click on a pill button.
    pub fn spawn(
        events: Receiver<Event>,
        level: Level,
        pill: impl Fn() -> Option<PillState> + Send + 'static,
        act: impl Fn(PillAction) + Send + 'static,
        trigger_at: impl Fn() -> Option<Instant> + Send + 'static,
    ) -> Result<Self, String> {
        let queue: Arc<Mutex<VecDeque<Event>>> = Arc::default();
        let (ready_tx, ready_rx) = mpsc::channel();
        let thread = {
            let queue = queue.clone();
            std::thread::Builder::new()
                .name("scribe-hud".into())
                .spawn(move || match create_window() {
                    Ok(hwnd) => {
                        let _ = ready_tx.send(Ok(hwnd as usize));
                        run(hwnd, &queue, &level, &pill, &act, &trigger_at);
                        unsafe { DestroyWindow(hwnd) };
                    }
                    Err(e) => {
                        let _ = ready_tx.send(Err(e));
                    }
                })
                .map_err(|e| e.to_string())?
        };
        let hwnd = ready_rx.recv().map_err(|e| e.to_string())??;
        std::thread::Builder::new()
            .name("scribe-hud-events".into())
            .spawn(move || {
                for event in events {
                    queue.lock().unwrap().push_back(event);
                    unsafe { PostMessageW(hwnd as HWND, WM_HUD_EVENT, 0, 0) };
                }
            })
            .map_err(|e| e.to_string())?;
        Ok(Self {
            hwnd,
            thread: Some(thread),
        })
    }

    pub fn is_visible(&self) -> bool {
        unsafe { IsWindowVisible(self.hwnd as HWND) != 0 }
    }
}

impl Drop for Hud {
    fn drop(&mut self) {
        unsafe { PostMessageW(self.hwnd as HWND, WM_HUD_QUIT, 0, 0) };
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

fn create_window() -> Result<HWND, String> {
    unsafe {
        // Sharp pixels on scaled monitors; this thread only, so hooks and paste are untouched.
        SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let instance = GetModuleHandleW(null());
        let class = wide("LeonidasScribePill");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(DefWindowProcW),
            style: CS_DBLCLKS,
            hInstance: instance,
            // Without a class cursor Windows shows the busy cursor over the pill buttons.
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            lpszClassName: class.as_ptr(),
            ..std::mem::zeroed()
        };
        // A second HUD in one process (tests) finds the class already registered.
        RegisterClassW(&wc);
        let hwnd = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
            class.as_ptr(),
            wide("Leonidas Scribe").as_ptr(),
            WS_POPUP,
            0,
            0,
            1,
            1,
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        if hwnd.is_null() {
            return Err("could not create the HUD window".into());
        }
        Ok(hwnd)
    }
}

/// Where the pill goes: bottom center (top center for the meeting pill) of the work area of the monitor under the cursor.
struct Placement {
    center_x: i32,
    bottom: i32,
    top: i32,
    scale: f32,
    /// The monitor this placement was computed for.
    monitor: isize,
    /// The work area (left, top, right, bottom).
    work: (i32, i32, i32, i32),
}

impl Placement {
    /// The default spot of a `w` by `h` pill.
    fn home(&self, w: i32, h: i32, meeting: bool) -> (i32, i32) {
        (
            self.center_x - w / 2,
            if meeting { self.top } else { self.bottom - h },
        )
    }

    /// Where the pill is drawn: its default spot plus the user's offset, inside the work area.
    fn spot(&self, w: i32, h: i32, meeting: bool, off: position::Offset) -> (i32, i32) {
        let (x, y) = self.home(w, h, meeting);
        let scaled = |v: i32| (v as f32 * self.scale) as i32;
        position::clamp(x + scaled(off.0), y + scaled(off.1), w, h, self.work)
    }

    /// The offset that puts a pill at `(x, y)`.
    fn offset_of(&self, x: i32, y: i32, w: i32, h: i32, meeting: bool) -> position::Offset {
        let (hx, hy) = self.home(w, h, meeting);
        let unscaled = |v: i32| (v as f32 / self.scale).round() as i32;
        (unscaled(x - hx), unscaled(y - hy))
    }
}

fn placement() -> Placement {
    unsafe {
        let mut cursor = POINT { x: 0, y: 0 };
        GetCursorPos(&mut cursor);
        let monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST);
        let monitor_id = monitor as isize;
        let mut info: MONITORINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        GetMonitorInfoW(monitor, &mut info);
        let (mut dx, mut dy) = (96u32, 96u32);
        GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
        let scale = dx as f32 / 96.0;
        let work = info.rcWork;
        Placement {
            center_x: (work.left + work.right) / 2,
            bottom: work.bottom - (BOTTOM_GAP * scale) as i32,
            top: work.top + (TOP_GAP * scale) as i32,
            monitor: monitor_id,
            work: (work.left, work.top, work.right, work.bottom),
            scale,
        }
    }
}

/// The monitor under the mouse right now.
fn cursor_monitor() -> isize {
    unsafe {
        let mut cursor = POINT { x: 0, y: 0 };
        GetCursorPos(&mut cursor);
        MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST) as isize
    }
}

/// A 32-bit top-down DIB selected into a memory DC.
struct Surface {
    dc: HDC,
    bitmap: HBITMAP,
    old: HGDIOBJ,
    bits: *mut u8,
    width: i32,
    height: i32,
}

impl Surface {
    fn new(width: i32, height: i32) -> Option<Self> {
        unsafe {
            let dc = CreateCompatibleDC(null_mut());
            let mut info: BITMAPINFO = std::mem::zeroed();
            info.bmiHeader = BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                ..std::mem::zeroed()
            };
            let mut bits = null_mut();
            let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
            if bitmap.is_null() || bits.is_null() {
                DeleteDC(dc);
                return None;
            }
            let old = SelectObject(dc, bitmap);
            Some(Self {
                dc,
                bitmap,
                old,
                bits: bits.cast(),
                width,
                height,
            })
        }
    }

    fn bytes(&mut self) -> &mut [u8] {
        let len = (self.width * self.height * 4) as usize;
        unsafe { std::slice::from_raw_parts_mut(self.bits, len) }
    }
}

impl Drop for Surface {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.old);
            DeleteObject(self.bitmap);
            DeleteDC(self.dc);
        }
    }
}

/// Keeps the last few masks, so a label that stays on screen is drawn by GDI once, not every frame.
#[derive(Default)]
struct CachedText(std::cell::RefCell<Vec<(String, u32, Mask)>>);

/// The pill shows at most two labels at once. Four also covers a change between views.
const CACHED_LABELS: usize = 4;

impl TextMask for CachedText {
    fn mask(&self, text: &str, px: u32) -> Option<Mask> {
        let mut cache = self.0.borrow_mut();
        if let Some((_, _, mask)) = cache.iter().find(|(t, p, _)| t == text && *p == px) {
            return Some(mask.clone());
        }
        let mask = GdiText.mask(text, px)?;
        if cache.len() == CACHED_LABELS {
            cache.remove(0);
        }
        cache.push((text.to_owned(), px, mask.clone()));
        Some(mask)
    }
}

/// Text coverage from GDI: white grayscale-antialiased text on black, read back as alpha.
struct GdiText;

impl TextMask for GdiText {
    fn mask(&self, text: &str, px: u32) -> Option<Mask> {
        let units: Vec<u16> = text.encode_utf16().collect();
        unsafe {
            let face = wide(super::theme::face(true));
            let font = CreateFontW(
                -(px as i32),
                0,
                0,
                0,
                FW_MEDIUM as i32,
                0,
                0,
                0,
                DEFAULT_CHARSET as u32,
                OUT_DEFAULT_PRECIS as u32,
                CLIP_DEFAULT_PRECIS as u32,
                ANTIALIASED_QUALITY as u32,
                DEFAULT_PITCH as u32,
                face.as_ptr(),
            );
            if font.is_null() {
                return None;
            }
            let probe = CreateCompatibleDC(null_mut());
            let old = SelectObject(probe, font);
            let mut size = SIZE { cx: 0, cy: 0 };
            GetTextExtentPoint32W(probe, units.as_ptr(), units.len() as i32, &mut size);
            SelectObject(probe, old);
            DeleteDC(probe);
            let mask = (size.cx > 0 && size.cy > 0)
                .then(|| Surface::new(size.cx, size.cy))
                .flatten()
                .map(|mut surface| {
                    let old = SelectObject(surface.dc, font);
                    SetBkMode(surface.dc, TRANSPARENT as i32);
                    SetTextColor(surface.dc, 0x00FF_FFFF);
                    TextOutW(surface.dc, 0, 0, units.as_ptr(), units.len() as i32);
                    GdiFlush();
                    SelectObject(surface.dc, old);
                    let alpha = surface
                        .bytes()
                        .as_chunks::<4>()
                        .0
                        .iter()
                        .map(|p| p[0].max(p[1]).max(p[2]))
                        .collect();
                    Mask {
                        width: size.cx as u32,
                        height: size.cy as u32,
                        alpha,
                    }
                });
            DeleteObject(font);
            mask
        }
    }
}

struct Frame {
    model: HudModel,
    levels: VecDeque<f32>,
    since: Instant,
    shown: View,
    place: Option<Placement>,
    surface: Option<Surface>,
    timer: bool,
    timer_ms: u32,
    pill_logged: bool,
    text: CachedText,
    meters: Meters,
    /// Button boxes of the meeting pill now on screen.
    hits: Vec<Hit>,
    last_key: Option<pill::Key>,
    /// Where the user dragged each pill, and where the file is kept.
    offsets: Offsets,
    dir: std::path::PathBuf,
    /// Size of the pill now on screen.
    size: (i32, i32),
    drag: Option<Drag>,
}

/// A drag in progress: the mouse and the window at the first press.
struct Drag {
    cursor: POINT,
    origin: (i32, i32),
    moved: bool,
}

fn run(
    hwnd: HWND,
    queue: &Mutex<VecDeque<Event>>,
    level: &AtomicU32,
    pill: &dyn Fn() -> Option<PillState>,
    act: &dyn Fn(PillAction),
    trigger_at: &dyn Fn() -> Option<Instant>,
) {
    let dir = crate::config::Config::default_dir();
    let mut f = Frame {
        model: HudModel::default(),
        levels: VecDeque::with_capacity(BARS),
        since: Instant::now(),
        shown: View::Hidden,
        place: None,
        surface: None,
        timer: false,
        timer_ms: 0,
        pill_logged: false,
        text: CachedText::default(),
        meters: Meters::default(),
        hits: Vec::new(),
        last_key: None,
        offsets: Offsets::load(&dir),
        dir,
        size: (0, 0),
        drag: None,
    };
    let mut msg: MSG = unsafe { std::mem::zeroed() };
    while unsafe { GetMessageW(&mut msg, null_mut(), 0, 0) } > 0 {
        match msg.message {
            WM_HUD_QUIT => break,
            WM_HUD_EVENT => {
                let now = Instant::now();
                let drained: Vec<Event> = queue.lock().unwrap().drain(..).collect();
                for event in &drained {
                    if matches!(
                        event,
                        Event::State {
                            state: State::Listening,
                            ..
                        }
                    ) {
                        f.pill_logged = false;
                        f.levels.clear();
                        level.store(0, Ordering::Relaxed);
                    }
                    f.model.on_event(event, now);
                }
                let state = pill();
                f.model.set_meeting(state.is_some());
                frame(hwnd, &mut f, level, trigger_at, state);
            }
            WM_TIMER if msg.wParam == FRAME_TIMER => {
                // Capture can be lost (alt-tab, a dialog) without a button-up for this window.
                if f.drag.is_some() && unsafe { GetAsyncKeyState(VK_LBUTTON as i32) } >= 0 {
                    f.drag = None;
                    unsafe { ReleaseCapture() };
                }
                let state = pill();
                f.model.set_meeting(state.is_some());
                f.model.tick(Instant::now());
                frame(hwnd, &mut f, level, trigger_at, state);
            }
            WM_LBUTTONDOWN if msg.hwnd == hwnd => {
                let (x, y) = client_xy(msg.lParam);
                if !f.hits.iter().any(|h| h.contains(x, y)) {
                    f.drag = Some(begin_drag(hwnd));
                }
            }
            WM_MOUSEMOVE if msg.hwnd == hwnd => drag_to(hwnd, &mut f),
            WM_LBUTTONDBLCLK if msg.hwnd == hwnd => {
                // Double click on the pill body puts it back at its default spot.
                let (x, y) = client_xy(msg.lParam);
                if !f.hits.iter().any(|h| h.contains(x, y)) {
                    f.offsets.set(f.shown == View::Meeting, (0, 0));
                    f.offsets.save(&f.dir);
                    f.last_key = None;
                    let state = pill();
                    frame(hwnd, &mut f, level, trigger_at, state);
                }
            }
            WM_LBUTTONUP if msg.hwnd == hwnd => {
                let dragged = f.drag.take().is_some_and(|d| d.moved);
                unsafe { ReleaseCapture() };
                if dragged {
                    f.offsets.save(&f.dir);
                    continue;
                }
                let (x, y) = client_xy(msg.lParam);
                if let Some(hit) = f.hits.iter().find(|h| h.contains(x, y)) {
                    act(hit.action);
                    let state = pill();
                    f.model.set_meeting(state.is_some());
                    frame(hwnd, &mut f, level, trigger_at, state);
                }
            }
            _ => unsafe {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            },
        }
    }
    if f.timer {
        unsafe { KillTimer(hwnd, FRAME_TIMER) };
    }
}

fn client_xy(lparam: isize) -> (i32, i32) {
    (i32::from(lparam as i16), i32::from((lparam >> 16) as i16))
}

fn cursor_pos() -> POINT {
    let mut at = POINT { x: 0, y: 0 };
    unsafe { GetCursorPos(&mut at) };
    at
}

fn begin_drag(hwnd: HWND) -> Drag {
    let mut r: RECT = unsafe { std::mem::zeroed() };
    unsafe {
        GetWindowRect(hwnd, &mut r);
        SetCapture(hwnd);
    }
    Drag {
        cursor: cursor_pos(),
        origin: (r.left, r.top),
        moved: false,
    }
}

/// Follow the mouse while the button is down. A press that barely moves stays a click.
fn drag_to(hwnd: HWND, f: &mut Frame) {
    let (Some(drag), Some(place)) = (f.drag.as_mut(), f.place.as_ref()) else {
        return;
    };
    let at = cursor_pos();
    let (dx, dy) = (at.x - drag.cursor.x, at.y - drag.cursor.y);
    if !drag.moved && dx.abs() + dy.abs() < DRAG_SLOP {
        return;
    }
    drag.moved = true;
    let (w, h) = f.size;
    let (x, y) = position::clamp(drag.origin.0 + dx, drag.origin.1 + dy, w, h, place.work);
    let meeting = f.shown == View::Meeting;
    f.offsets.set(meeting, place.offset_of(x, y, w, h, meeting));
    unsafe {
        SetWindowPos(
            hwnd,
            null_mut(),
            x,
            y,
            0,
            0,
            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
}

/// The mouse is inside the window now on screen.
fn cursor_over(hwnd: HWND) -> bool {
    unsafe {
        let (mut at, mut r) = (POINT { x: 0, y: 0 }, std::mem::zeroed());
        GetCursorPos(&mut at);
        GetWindowRect(hwnd, &mut r) != 0
            && at.x >= r.left
            && at.x < r.right
            && at.y >= r.top
            && at.y < r.bottom
    }
}

fn frame(
    hwnd: HWND,
    f: &mut Frame,
    level: &AtomicU32,
    trigger_at: &dyn Fn() -> Option<Instant>,
    state: Option<PillState>,
) {
    let view = f.model.view().clone();
    if view == View::Hidden {
        if f.shown != View::Hidden {
            unsafe {
                ShowWindow(hwnd, SW_HIDE);
                KillTimer(hwnd, FRAME_TIMER);
            }
            f.timer = false;
            f.surface = None;
            f.place = None;
            f.shown = View::Hidden;
            f.hits.clear();
            f.last_key = None;
            f.meters.clear();
        }
        return;
    }
    if view != f.shown {
        f.since = Instant::now();
    }
    // The dictation pill follows the mouse to another monitor. The meeting pill stays put.
    let moved = view != View::Meeting
        && f.place
            .as_ref()
            .is_some_and(|p| p.monitor != cursor_monitor());
    if f.place.is_none() || moved {
        f.place = Some(placement());
        f.last_key = None;
    }
    let place = f.place.as_ref().unwrap();
    if view == View::Recording {
        let peak = f32::from_bits(level.swap(0, Ordering::Relaxed));
        if f.levels.len() == BARS {
            f.levels.pop_front();
        }
        f.levels.push_back(peak);
    }
    let levels: Vec<f32> = f.levels.iter().copied().collect();
    let phase = f.since.elapsed().as_secs_f32();
    let meeting_view = view == View::Meeting;
    let rendered = if meeting_view {
        // Model says Meeting but the meeting is gone: the next message hides the pill.
        let Some(mut state) = state else { return };
        state.hover = cursor_over(hwnd);
        f.meters.update(state.levels);
        let key = pill::key(&state, &f.meters);
        let spinning = matches!(state.mode, pill::PillMode::Finishing { .. });
        if f.shown == View::Meeting && !spinning && f.last_key == Some(key) {
            return;
        }
        f.last_key = Some(key);
        render_pill(&state, &f.meters, phase, place.scale, &f.text)
    } else {
        render(&view, &levels, phase, place.scale, &f.text).map(|p| (p, Vec::new()))
    };
    let Some((pixmap, hits)) = rendered else {
        return;
    };
    f.hits = hits;
    let (w, h) = (pixmap.width() as i32, pixmap.height() as i32);
    if f.surface
        .as_ref()
        .is_none_or(|s| s.width != w || s.height != h)
    {
        f.surface = Surface::new(w, h);
    }
    let Some(surface) = f.surface.as_mut() else {
        return;
    };
    // tiny-skia is premultiplied RGBA; GDI wants premultiplied BGRA.
    for (dst, src) in surface
        .bytes()
        .as_chunks_mut::<4>()
        .0
        .iter_mut()
        .zip(pixmap.data().as_chunks::<4>().0)
    {
        dst.copy_from_slice(&[src[2], src[1], src[0], src[3]]);
    }
    f.size = (w, h);
    let (x, y) = place.spot(w, h, meeting_view, f.offsets.get(meeting_view));
    let pos = POINT { x, y };
    let size = SIZE { cx: w, cy: h };
    let origin = POINT { x: 0, y: 0 };
    let blend = BLENDFUNCTION {
        BlendOp: AC_SRC_OVER as u8,
        BlendFlags: 0,
        SourceConstantAlpha: 255,
        AlphaFormat: AC_SRC_ALPHA as u8,
    };
    unsafe {
        // Only the meeting pill has buttons: every other pill lets clicks through.
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        // Every pill can be grabbed while the mouse is over it, and during a drag.
        let want = if meeting_view || f.drag.is_some() || cursor_over(hwnd) {
            ex & !(WS_EX_TRANSPARENT as isize)
        } else {
            ex | WS_EX_TRANSPARENT as isize
        };
        if want != ex {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, want);
        }
        UpdateLayeredWindow(
            hwnd,
            null_mut(),
            &pos,
            &size,
            surface.dc,
            &origin,
            0,
            &blend,
            ULW_ALPHA,
        );
        if f.shown == View::Hidden {
            ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
        let ms = if meeting_view {
            MEETING_FRAME_MS
        } else {
            FRAME_MS
        };
        if !f.timer || f.timer_ms != ms {
            SetTimer(hwnd, FRAME_TIMER, ms, None);
            f.timer = true;
            f.timer_ms = ms;
        }
    }
    if view == View::Recording && !f.pill_logged {
        f.pill_logged = true;
        if let Some(t) = trigger_at() {
            eprintln!(
                "hotkey_to_pill_ms={:.1}",
                t.elapsed().as_secs_f64() * 1000.0
            );
        }
    }
    f.shown = view;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn state(state: State) -> Event {
        Event::State {
            state,
            capture_target: None,
            at: String::new(),
        }
    }

    fn wait_for(hud: &Hud, visible: bool) -> bool {
        let end = Instant::now() + Duration::from_secs(2);
        while Instant::now() < end {
            if hud.is_visible() == visible {
                return true;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        false
    }

    /// Writes PNG renders of every view to `SCRIBE_HUD_RENDERS` (default `target/hud-renders`),
    /// on a light and a dark backdrop, at 100% and 200%. Run by hand with `--ignored`.
    #[test]
    #[ignore]
    fn write_renders() {
        use tiny_skia::{Color, Pixmap, PixmapPaint, Transform};
        let dir =
            std::env::var("SCRIBE_HUD_RENDERS").unwrap_or_else(|_| "target/hud-renders".into());
        std::fs::create_dir_all(&dir).unwrap();
        let wave: Vec<f32> = (0..BARS)
            .map(|i| (0.15 + 0.85 * ((i as f32 * 0.9).sin() * 0.5 + 0.5)).powi(2))
            .collect();
        let views = [
            ("1-recording", View::Recording),
            ("2-transcribing", View::Transcribing),
            ("3-done", View::Done(182)),
            (
                "4-error",
                View::Error("Private mode is on, and the offline model is no…".into()),
            ),
        ];
        let save = |name: &str, scale: f32, pill: &Pixmap| {
            for (bg, color) in [("light", (236, 236, 240)), ("dark", (30, 30, 34))] {
                let pad = (24.0 * scale) as u32;
                let mut out = Pixmap::new(pill.width() + pad * 2, pill.height() + pad * 2).unwrap();
                out.fill(Color::from_rgba8(color.0, color.1, color.2, 255));
                out.draw_pixmap(
                    pad as i32,
                    pad as i32,
                    pill.as_ref(),
                    &PixmapPaint::default(),
                    Transform::identity(),
                    None,
                );
                out.save_png(format!("{dir}/{name}-{bg}-{}x.png", scale as u32))
                    .unwrap();
            }
        };
        for scale in [1.0f32, 2.0] {
            for (name, view) in &views {
                save(
                    name,
                    scale,
                    &render(view, &wave, 0.15, scale, &GdiText).unwrap(),
                );
            }
            let mut meters = Meters::default();
            meters.update([0.6, 0.3]);
            for (name, mode) in [
                ("5-meeting-recording", pill::PillMode::Recording),
                ("6-meeting-paused", pill::PillMode::Paused),
                ("7-meeting-writing", pill::PillMode::Finishing { left: 3 }),
                (
                    "8-buffer-armed",
                    pill::PillMode::Armed {
                        window_min: 30,
                        mic_only: false,
                    },
                ),
                ("10-buffer-ask", pill::PillMode::Ask { app: "Zoom" }),
                (
                    "9-buffer-hover",
                    pill::PillMode::Armed {
                        window_min: 30,
                        mic_only: false,
                    },
                ),
                (
                    "11-buffer-mic-only",
                    pill::PillMode::Armed {
                        window_min: 30,
                        mic_only: true,
                    },
                ),
                (
                    "12-buffer-saving",
                    pill::PillMode::Saving { window_min: 30 },
                ),
                (
                    "13-buffer-call-ended",
                    pill::PillMode::CallEnded { left_s: 102 },
                ),
                (
                    "14-error",
                    pill::PillMode::Error {
                        error: pill::PillError::MicMissing,
                        retry: true,
                    },
                ),
                ("15-started-toast", pill::PillMode::Recording),
            ] {
                let state = PillState {
                    mode,
                    elapsed_ms: 754_000,
                    levels: [0.6, 0.3],
                    hover: name.contains("hover"),
                    toast: name.contains("toast").then_some(pill::Toast::Started {
                        age_min: 30,
                        left_pct: 70,
                    }),
                };
                let (pixmap, _) = render_pill(&state, &meters, 0.15, scale, &GdiText).unwrap();
                save(name, scale, &pixmap);
            }
        }
    }

    #[test]
    fn cached_text_reuses_the_last_mask_and_redraws_on_change() {
        let text = CachedText::default();
        let a = text.mask("Done", 13).unwrap();
        assert_eq!(text.0.borrow().last().unwrap().0, "Done");
        assert_eq!(text.mask("Done", 13).unwrap().alpha, a.alpha);
        let b = text.mask("Transcribing", 13).unwrap();
        assert!(b.width > a.width);
        assert_eq!(text.0.borrow().last().unwrap().0, "Transcribing");
    }

    #[test]
    fn gdi_text_mask_has_coverage() {
        let mask = GdiText.mask("Transcribing", 13).unwrap();
        assert!(mask.width > 40 && mask.height >= 13);
        assert!(mask.alpha.iter().any(|&a| a > 200));
    }

    /// Shows a real window on this desktop: run by hand with `--ignored`.
    #[test]
    #[ignore]
    fn window_shows_on_listening_and_hides_on_ready() {
        let (tx, rx) = mpsc::channel();
        let hud = Hud::spawn(rx, Level::default(), || None, |_| {}, || None).unwrap();
        assert!(!hud.is_visible());
        tx.send(state(State::Listening)).unwrap();
        assert!(wait_for(&hud, true), "pill did not show");
        std::thread::sleep(Duration::from_millis(400));
        tx.send(state(State::Processing)).unwrap();
        std::thread::sleep(Duration::from_millis(400));
        tx.send(state(State::Ready)).unwrap();
        assert!(hud.is_visible(), "done should stay up");
        assert!(wait_for(&hud, false), "pill did not hide after done");
        drop(hud);
    }
}
