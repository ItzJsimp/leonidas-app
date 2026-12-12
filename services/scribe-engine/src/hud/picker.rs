//! Focus-taking preset picker, with its own message loop on the caller's worker thread,
//! plus a no-focus status popup that shows while a rewrite runs.
//! Look: the app theme (see `theme.rs`). Shapes come from tiny-skia, so corners stay smooth.
use super::pill_views::rounded;
use super::render::{fill_circle, stroke};
use super::theme::{face, palette, Rgba};
use std::{
    cell::{Cell, RefCell},
    ptr::{null, null_mut},
    sync::{
        atomic::{AtomicIsize, Ordering},
        Arc,
    },
};
use tiny_skia::{PathBuilder, Pixmap};
use windows_sys::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
use windows_sys::Win32::UI::HiDpi::{
    GetDpiForMonitor, SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
    MDT_EFFECTIVE_DPI,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::SetFocus;
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM},
    Graphics::Gdi::*,
    System::LibraryLoader::GetModuleHandleW,
    UI::WindowsAndMessaging::*,
};

const WIDTH: i32 = 340;
const HEAD: i32 = 34;
/// A closed row shows the name. The selected row is open and also shows the description.
const ROW: i32 = 32;
const ROW_OPEN: i32 = 48;
const GAP: i32 = 2;
const PAD: i32 = 6;
const RADIUS: i32 = 12;
/// The picker closes by itself, so it can never stay on screen.
const TIMEOUT_MS: u32 = 30_000;

thread_local! { static SCALE: Cell<f32> = const { Cell::new(1.0) }; }
/// `v` design pixels in device pixels at this thread's DPI scale.
fn px(v: i32) -> i32 {
    (v as f32 * SCALE.get()).round() as i32
}
/// Makes this thread DPI aware, so Windows does not stretch the window (blurry text), and reads
/// the scale of the monitor under the cursor. Windows made on this thread keep the setting.
unsafe fn init_dpi() {
    SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    let mut cursor: POINT = std::mem::zeroed();
    GetCursorPos(&mut cursor);
    let monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST);
    let (mut dx, mut dy) = (96u32, 96u32);
    GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
    SCALE.set(dx.max(96) as f32 / 96.0);
}

/// Top of row `i` in design pixels. Rows after the open one move down.
fn row_top(i: usize, selected: usize) -> i32 {
    let extra = if i > selected { ROW_OPEN - ROW } else { 0 };
    HEAD + 1 + PAD + i as i32 * (ROW + GAP) + extra
}
fn row_height(i: usize, selected: usize) -> i32 {
    if i == selected {
        ROW_OPEN
    } else {
        ROW
    }
}
/// The row at device pixel `y`. The gap under a row belongs to that row.
fn row_at(y: i32, count: usize, selected: usize) -> Option<usize> {
    (0..count).find(|&i| {
        let top = row_top(i, selected);
        let gap = if i + 1 < count { GAP } else { 0 };
        y >= px(top) && y < px(top + row_height(i, selected) + gap)
    })
}
fn digit_index(key: u32, count: usize) -> Option<usize> {
    (0x31..=0x39)
        .contains(&key)
        .then_some((key.saturating_sub(0x31)) as usize)
        .filter(|&i| i < count)
}
fn picker_height(count: usize) -> i32 {
    let rows = ROW * count as i32 + (ROW_OPEN - ROW) + GAP * (count as i32 - 1);
    px(HEAD + 1 + PAD * 2 + rows)
}

struct Picker {
    items: Vec<(String, String)>,
    chars: usize,
    selected: usize,
    result: Option<usize>,
}
thread_local! { static PICKER: RefCell<Option<Picker>> = const { RefCell::new(None) }; }
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

/// The overlay font at `size` design px, ClearType.
unsafe fn font(size: i32, medium: bool) -> HFONT {
    let name = wide(face(medium));
    let weight = if medium { 500 } else { 400 };
    CreateFontW(
        -px(size),
        0,
        0,
        0,
        weight,
        0,
        0,
        0,
        0,
        0,
        0,
        5,
        0,
        name.as_ptr(),
    )
}
/// A theme color as the Win32 BGR value.
fn bgr((r, g, b, _): Rgba) -> u32 {
    r as u32 | (g as u32) << 8 | (b as u32) << 16
}
unsafe fn text(dc: HDC, s: &str, r: &mut RECT, color: u32, flags: u32) {
    SetTextColor(dc, color);
    let w = wide(s);
    DrawTextW(
        dc,
        w.as_ptr(),
        -1,
        r,
        flags | DT_SINGLELINE | DT_END_ELLIPSIS | DT_NOPREFIX,
    );
}
/// Panel background plus a 1 px border on the rounded window edge.
fn panel(width: i32, height: i32) -> Option<Pixmap> {
    let p = palette();
    let mut canvas = Pixmap::new(width as u32, height as u32)?;
    let (w, h) = (width as f32, height as f32);
    let edge = p.step(12);
    // Fill the corners too: the window region cuts them, and no black fringe shows.
    rounded(&mut canvas, 0.0, 0.0, w, h, 0.0, edge);
    let line = SCALE.get().max(1.0);
    rounded(
        &mut canvas,
        line,
        line,
        w - 2.0 * line,
        h - 2.0 * line,
        px(RADIUS) as f32 - line,
        p.surface,
    );
    Some(canvas)
}

/// Copies a finished canvas to the window.
unsafe fn blit(dc: HDC, canvas: &Pixmap) {
    let (w, h) = (canvas.width(), canvas.height());
    let bgra: Vec<u8> = canvas
        .data()
        .as_chunks::<4>()
        .0
        .iter()
        .flat_map(|&[r, g, b, a]| [b, g, r, a])
        .collect();
    let mut info: BITMAPINFO = std::mem::zeroed();
    info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
    info.bmiHeader.biWidth = w as i32;
    info.bmiHeader.biHeight = -(h as i32); // top-down rows
    info.bmiHeader.biPlanes = 1;
    info.bmiHeader.biBitCount = 32;
    info.bmiHeader.biCompression = BI_RGB;
    SetDIBitsToDevice(
        dc,
        0,
        0,
        w,
        h,
        0,
        0,
        0,
        h,
        bgra.as_ptr().cast(),
        &info,
        DIB_RGB_COLORS,
    );
    SetBkMode(dc, TRANSPARENT as i32);
}

unsafe fn paint_picker(dc: HDC, width: i32, height: i32, p: &Picker) {
    let c = palette();
    let Some(mut canvas) = panel(width, height) else {
        return;
    };
    let line = SCALE.get().max(1.0);
    rounded(
        &mut canvas,
        line,
        px(HEAD) as f32,
        width as f32 - 2.0 * line,
        line,
        0.0,
        c.step(8),
    );
    for i in 0..p.items.len() {
        let top = row_top(i, p.selected);
        let selected = i == p.selected;
        if selected {
            rounded(
                &mut canvas,
                px(PAD) as f32,
                px(top) as f32,
                px(WIDTH - PAD * 2) as f32,
                px(ROW_OPEN) as f32,
                px(7) as f32,
                c.step(8),
            );
        }
        rounded(
            &mut canvas,
            px(PAD + 8) as f32,
            px(top + 6) as f32,
            px(20) as f32,
            px(20) as f32,
            px(5) as f32,
            c.step(if selected { 18 } else { 7 }),
        );
    }
    blit(dc, &canvas);

    let small = font(12, false);
    let key = font(11, true);
    let name_font = font(13, true);
    let old = SelectObject(dc, small as _);
    let mut head = RECT {
        left: px(14),
        top: 0,
        right: width - px(14),
        bottom: px(HEAD),
    };
    text(dc, "Rewrite selection", &mut head, bgr(c.muted), DT_VCENTER);
    text(
        dc,
        &format!("{} characters", p.chars),
        &mut head,
        bgr(c.muted),
        DT_VCENTER | DT_RIGHT,
    );
    for (i, (name, summary)) in p.items.iter().enumerate() {
        let top = row_top(i, p.selected);
        let selected = i == p.selected;
        SelectObject(dc, key as _);
        let mut k = RECT {
            left: px(PAD + 8),
            top: px(top + 6),
            right: px(PAD + 28),
            bottom: px(top + 26),
        };
        text(
            dc,
            &(i + 1).to_string(),
            &mut k,
            bgr(if selected { c.text } else { c.muted }),
            DT_CENTER | DT_VCENTER,
        );
        SelectObject(dc, name_font as _);
        let mut n = RECT {
            left: px(PAD + 38),
            top: px(top + 6),
            right: width - px(PAD + 8),
            bottom: px(top + 26),
        };
        text(dc, name, &mut n, bgr(c.text), DT_VCENTER);
        if selected {
            SelectObject(dc, small as _);
            let mut d = RECT {
                left: n.left,
                top: px(top + 26),
                right: n.right,
                bottom: px(top + 43),
            };
            // Brighter than muted text: the selected row is a lighter gray.
            text(dc, summary, &mut d, bgr(c.step(66)), DT_VCENTER);
        }
    }
    SelectObject(dc, old);
    DeleteObject(small as _);
    DeleteObject(key as _);
    DeleteObject(name_font as _);
}

unsafe extern "system" fn proc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match msg {
        WM_KILLFOCUS | WM_TIMER => {
            DestroyWindow(hwnd);
            0
        }
        WM_KEYDOWN => {
            let mut close = false;
            PICKER.with(|p| {
                if let Some(p) = p.borrow_mut().as_mut() {
                    let count = p.items.len();
                    match w as u32 {
                        0x1b => close = true,
                        0x26 => p.selected = (p.selected + count - 1) % count,
                        0x28 => p.selected = (p.selected + 1) % count,
                        0x0d => {
                            p.result = Some(p.selected);
                            close = true;
                        }
                        key => {
                            if let Some(i) = digit_index(key, count) {
                                p.result = Some(i);
                                close = true;
                            }
                        }
                    }
                }
            });
            if close {
                DestroyWindow(hwnd);
            } else {
                InvalidateRect(hwnd, null(), 0);
            }
            0
        }
        WM_MOUSEMOVE => {
            let changed = PICKER.with(|p| {
                let mut p = p.borrow_mut();
                let Some(p) = p.as_mut() else { return false };
                match row_at(((l >> 16) as i16) as i32, p.items.len(), p.selected) {
                    Some(i) if i != p.selected => {
                        p.selected = i;
                        true
                    }
                    _ => false,
                }
            });
            if changed {
                InvalidateRect(hwnd, null(), 0);
            }
            0
        }
        WM_LBUTTONUP => {
            let hit = PICKER.with(|p| {
                let mut p = p.borrow_mut();
                let p = p.as_mut()?;
                p.result = row_at(((l >> 16) as i16) as i32, p.items.len(), p.selected);
                p.result
            });
            // A click on the header or the padding keeps the picker open.
            if hit.is_some() {
                DestroyWindow(hwnd);
            }
            0
        }
        WM_ERASEBKGND => 1,
        WM_PAINT => {
            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let dc = BeginPaint(hwnd, &mut ps);
            let mut rect: RECT = std::mem::zeroed();
            GetClientRect(hwnd, &mut rect);
            PICKER.with(|p| {
                if let Some(p) = p.borrow().as_ref() {
                    paint_picker(dc, rect.right, rect.bottom, p);
                }
            });
            EndPaint(hwnd, &ps);
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, w, l),
    }
}

/// Top-left corner for a window of `width` x `height` at the cursor, kept inside the work area.
unsafe fn place(width: i32, height: i32) -> POINT {
    let mut point: POINT = std::mem::zeroed();
    GetCursorPos(&mut point);
    let mut monitor: MONITORINFO = std::mem::zeroed();
    monitor.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
    if GetMonitorInfoW(
        MonitorFromPoint(point, MONITOR_DEFAULTTONEAREST),
        &mut monitor,
    ) != 0
    {
        let area = monitor.rcWork;
        point.x = point
            .x
            .clamp(area.left, (area.right - width).max(area.left));
        point.y = point
            .y
            .clamp(area.top, (area.bottom - height).max(area.top));
    }
    point
}

/// Shows the picker for `items` (name, one-line summary) and returns the chosen index.
/// `chars` is the length of the selected text, shown in the header.
pub fn pick(items: &[(String, String)], chars: usize) -> Option<usize> {
    if items.is_empty() {
        return None;
    }
    unsafe { init_dpi() };
    PICKER.with(|p| {
        *p.borrow_mut() = Some(Picker {
            items: items.to_vec(),
            chars,
            selected: 0,
            result: None,
        })
    });
    unsafe {
        let instance = GetModuleHandleW(null());
        let class = wide("LeonidasScribePresetPicker");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(proc),
            hInstance: instance,
            lpszClassName: class.as_ptr(),
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            ..std::mem::zeroed()
        };
        RegisterClassW(&wc);
        let height = picker_height(items.len());
        let width = px(WIDTH);
        let point = place(width, height);
        let hwnd = CreateWindowExW(
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
            class.as_ptr(),
            class.as_ptr(),
            WS_POPUP,
            point.x,
            point.y,
            width,
            height,
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        if !hwnd.is_null() {
            let region =
                CreateRoundRectRgn(0, 0, width + 1, height + 1, px(RADIUS * 2), px(RADIUS * 2));
            SetWindowRgn(hwnd, region, 1);
            ShowWindow(hwnd, SW_SHOW);
            // A background process may not take the foreground. Sharing the input state of
            // the foreground thread during the call lets SetForegroundWindow work.
            let me = GetCurrentThreadId();
            let front = GetWindowThreadProcessId(GetForegroundWindow(), null_mut());
            let attached = front != 0 && front != me && AttachThreadInput(me, front, 1) != 0;
            SetForegroundWindow(hwnd);
            SetFocus(hwnd);
            if attached {
                AttachThreadInput(me, front, 0);
            }
            if GetForegroundWindow() == hwnd {
                SetTimer(hwnd, 1, TIMEOUT_MS, None);
            } else {
                // Without focus the keys would go to the user's document: close at once.
                DestroyWindow(hwnd);
            }
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
    PICKER.with(|p| p.borrow_mut().take().and_then(|p| p.result))
}

// --- Status popup while a rewrite runs. It never takes focus, so typing is not affected. ---

const STATUS_HEIGHT: i32 = 44;
const SPIN_MS: u32 = 80;
const STATUS_TIMEOUT_MS: u32 = 30_000;
thread_local! { static STATUS: RefCell<(String, u32)> = const { RefCell::new((String::new(), 0)) }; }

/// Spinner, preset name, "Rewriting" and the way out. `step` moves the spinner.
unsafe fn paint_status(dc: HDC, width: i32, height: i32, name: &str, step: u32) {
    let c = palette();
    let Some(mut canvas) = panel(width, height) else {
        return;
    };
    let scale = SCALE.get();
    let (cx, cy, r) = (22.0 * scale, height as f32 / 2.0, 6.0 * scale);
    fill_circle(&mut canvas, cx, cy, r + scale, c.step(18));
    fill_circle(&mut canvas, cx, cy, r - scale, c.surface);
    let mut arc = PathBuilder::new();
    for k in 0..=12 {
        let a = (step as f32 * 30.0 + k as f32 * 8.0).to_radians();
        let (x, y) = (cx + r * a.cos(), cy + r * a.sin());
        if k == 0 {
            arc.move_to(x, y);
        } else {
            arc.line_to(x, y);
        }
    }
    stroke(&mut canvas, arc, c.state, 2.0 * scale);
    blit(dc, &canvas);

    let name_font = font(13, true);
    let small = font(12, false);
    let old = SelectObject(dc, name_font as _);
    let mut n = RECT {
        left: px(38),
        top: 0,
        right: width - px(14),
        bottom: height,
    };
    let units: Vec<u16> = name.encode_utf16().collect();
    let mut size: SIZE = std::mem::zeroed();
    GetTextExtentPoint32W(dc, units.as_ptr(), units.len() as i32, &mut size);
    text(dc, name, &mut n, bgr(c.text), DT_VCENTER);
    SelectObject(dc, small as _);
    let mut busy = RECT {
        left: n.left + size.cx + px(10),
        ..n
    };
    text(dc, "Rewriting\u{2026}", &mut busy, bgr(c.muted), DT_VCENTER);
    text(
        dc,
        "Esc cancels",
        &mut n,
        bgr(c.muted),
        DT_VCENTER | DT_RIGHT,
    );
    SelectObject(dc, old);
    DeleteObject(name_font as _);
    DeleteObject(small as _);
}

unsafe extern "system" fn status_proc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match msg {
        WM_TIMER if w == 2 => {
            DestroyWindow(hwnd);
            0
        }
        WM_TIMER => {
            STATUS.with(|s| s.borrow_mut().1 += 1);
            InvalidateRect(hwnd, null(), 0);
            0
        }
        WM_MOUSEACTIVATE => MA_NOACTIVATE as LRESULT,
        WM_ERASEBKGND => 1,
        WM_PAINT => {
            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let dc = BeginPaint(hwnd, &mut ps);
            let mut rect: RECT = std::mem::zeroed();
            GetClientRect(hwnd, &mut rect);
            let (name, step) = STATUS.with(|s| s.borrow().clone());
            paint_status(dc, rect.right, rect.bottom, &name, step);
            EndPaint(hwnd, &ps);
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, w, l),
    }
}

/// Closes the status popup when dropped.
pub struct Status(Arc<AtomicIsize>);

impl Drop for Status {
    fn drop(&mut self) {
        let hwnd = self.0.swap(0, Ordering::AcqRel) as HWND;
        if !hwnd.is_null() {
            unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) };
        }
    }
}

/// Shows "<name>  Rewriting..." at the cursor until the returned handle drops (or 30 s pass).
pub fn status(name: &str) -> Status {
    let slot = Arc::new(AtomicIsize::new(0));
    let thread_slot = slot.clone();
    let name = name.to_owned();
    let _ = std::thread::Builder::new()
        .name("scribe-rewrite-status".into())
        .spawn(move || unsafe {
            init_dpi();
            STATUS.with(|s| *s.borrow_mut() = (name, 0));
            let instance = GetModuleHandleW(null());
            let class = wide("LeonidasScribeRewriteStatus");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(status_proc),
                hInstance: instance,
                lpszClassName: class.as_ptr(),
                hCursor: LoadCursorW(null_mut(), IDC_ARROW),
                ..std::mem::zeroed()
            };
            RegisterClassW(&wc);
            let (width, height) = (px(WIDTH), px(STATUS_HEIGHT));
            let point = place(width, height);
            let hwnd = CreateWindowExW(
                WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                class.as_ptr(),
                class.as_ptr(),
                WS_POPUP,
                point.x,
                point.y,
                width,
                height,
                null_mut(),
                null_mut(),
                instance,
                null(),
            );
            if hwnd.is_null() {
                return;
            }
            let region =
                CreateRoundRectRgn(0, 0, width + 1, height + 1, px(RADIUS * 2), px(RADIUS * 2));
            SetWindowRgn(hwnd, region, 1);
            SetTimer(hwnd, 1, SPIN_MS, None);
            SetTimer(hwnd, 2, STATUS_TIMEOUT_MS, None);
            // The handle may already be dropped: then close at once.
            if thread_slot
                .compare_exchange(0, hwnd as isize, Ordering::AcqRel, Ordering::Acquire)
                .is_err()
                || Arc::strong_count(&thread_slot) == 1
            {
                DestroyWindow(hwnd);
            } else {
                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
    Status(slot)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mapping() {
        // Row 0 is open, so it is taller than row 1.
        let first = HEAD + 1 + PAD;
        assert_eq!(row_at(first, 2, 0), Some(0));
        assert_eq!(row_at(first + ROW_OPEN + GAP - 1, 2, 0), Some(0));
        assert_eq!(row_at(first + ROW_OPEN + GAP, 2, 0), Some(1));
        assert_eq!(row_at(first - 1, 2, 0), None);
        assert_eq!(row_at(first + ROW_OPEN + GAP + ROW, 2, 0), None);
        // With row 1 open, row 0 is short again.
        assert_eq!(row_at(first + ROW + GAP, 2, 1), Some(1));
        assert_eq!(digit_index(0x32, 2), Some(1));
        assert_eq!(digit_index(0x33, 2), None);
        assert_eq!(
            picker_height(6),
            HEAD + 1 + PAD * 2 + ROW * 5 + ROW_OPEN + GAP * 5
        );
    }

    /// Writes the picker and the status popup to PNG files, in dark and light, without a window.
    /// Run by hand: `SCRIBE_PREVIEW_DIR=<dir> cargo test overlay_previews -- --ignored`.
    #[test]
    #[ignore]
    fn writes_overlay_previews() {
        let dir = std::path::PathBuf::from(std::env::var("SCRIBE_PREVIEW_DIR").unwrap());
        let light = crate::config::HudTheme {
            surface: "#f8f4ec".into(),
            text: "#1f1a14".into(),
            muted: "#4a4236".into(),
            state: "#0a6474".into(),
            action: "#a8221b".into(),
            ..Default::default()
        };
        SCALE.set(2.0);
        let items = [
            ("Clarity", "Fix grammar and order. Same facts, same length."),
            ("Shorter", "Cut filler. Keep your voice and every fact."),
            ("Friendly", "Warm and direct. Same person, same facts."),
            (
                "Prompt",
                "Turn a spoken idea into a clear prompt for an AI.",
            ),
            ("Slack", "A short Slack message. Point first."),
            ("Email", "A clear, polite email. Point first."),
        ]
        .map(|(n, d)| (n.to_owned(), d.to_owned()))
        .to_vec();
        for (name, theme) in [("dark", None), ("light", Some(&light))] {
            super::super::theme::set(theme);
            let picker = Picker {
                items: items.clone(),
                chars: 248,
                selected: 0,
                result: None,
            };
            let height = picker_height(items.len());
            snapshot(
                &dir.join(format!("picker-{name}.png")),
                height,
                |dc| unsafe { paint_picker(dc, px(WIDTH), height, &picker) },
            );
            let height = px(STATUS_HEIGHT);
            snapshot(
                &dir.join(format!("status-{name}.png")),
                height,
                |dc| unsafe { paint_status(dc, px(WIDTH), height, "Clarity", 2) },
            );
        }
        super::super::theme::set(None);
    }

    /// Runs `paint` on an off-screen bitmap and saves it.
    fn snapshot(path: &std::path::Path, height: i32, paint: impl FnOnce(HDC)) {
        let width = px(WIDTH);
        unsafe {
            let dc = CreateCompatibleDC(null_mut());
            let mut info: BITMAPINFO = std::mem::zeroed();
            info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            info.bmiHeader.biWidth = width;
            info.bmiHeader.biHeight = -height;
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 32;
            let mut bits = null_mut();
            let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
            let old = SelectObject(dc, bitmap as _);
            paint(dc);
            GdiFlush();
            let len = (width * height * 4) as usize;
            let bgra = std::slice::from_raw_parts(bits as *const u8, len);
            let mut out = Pixmap::new(width as u32, height as u32).unwrap();
            for (to, from) in out.data_mut().chunks_mut(4).zip(bgra.chunks(4)) {
                to.copy_from_slice(&[from[2], from[1], from[0], 255]);
            }
            out.save_png(path).unwrap();
            SelectObject(dc, old);
            DeleteObject(bitmap as _);
            DeleteDC(dc);
        }
    }

    /// Shows the real picker at the cursor for 30 s: run by hand with `--ignored` and take a screenshot.
    #[test]
    #[ignore]
    fn shows_the_picker_for_a_screenshot() {
        let items: Vec<(String, String)> = [
            ("Clarity", "One reading per sentence. Same facts."),
            ("Shorter", "Fewer words, same voice."),
            ("Friendly", "Warm note to a client or friend."),
        ]
        .map(|(n, d)| (n.to_owned(), d.to_owned()))
        .to_vec();
        pick(&items, 776);
    }
}
