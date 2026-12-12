//! The pill views that are not the meeting itself: "Starting meeting", errors, "Call ended", and
//! the "Recording from N min ago" toast. Drawn from the Doop "A Capsule" design.

use super::pill::{spinner, Hit, PillAction, PillError, PillMode, PillState, Toast};
use super::render::{
    blit_mask, blue, body as pill_body, edge as pill_edge, fg, fill, fill_circle, muted, on_red,
    Mask, TextMask,
};
use super::theme::palette;
use tiny_skia::{PathBuilder, Pixmap, PixmapPaint, Rect, Transform};

/// A rounded rectangle with corner radius `r` (a capsule when `r` is half the height).
pub(super) fn rounded(
    pixmap: &mut Pixmap,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    r: f32,
    color: (u8, u8, u8, u8),
) {
    let r = r.min(h / 2.0).min(w / 2.0);
    let mut pb = PathBuilder::new();
    for (rx, ry, rw, rh) in [(x + r, y, w - 2.0 * r, h), (x, y + r, w, h - 2.0 * r)] {
        if let Some(rect) = Rect::from_xywh(rx, ry, rw.max(0.1), rh.max(0.1)) {
            pb.push_rect(rect);
        }
    }
    for (cx, cy) in [
        (x + r, y + r),
        (x + w - r, y + r),
        (x + r, y + h - r),
        (x + w - r, y + h - r),
    ] {
        pb.push_circle(cx, cy, r);
    }
    fill(pixmap, pb, color);
}

/// A text button: an outline (two nested capsules) or a filled one.
#[allow(clippy::too_many_arguments)]
fn text_button(
    pixmap: &mut Pixmap,
    hits: &mut Vec<Hit>,
    x: f32,
    cy: f32,
    s: f32,
    label: &Mask,
    action: PillAction,
    edge: (u8, u8, u8, u8),
    inner: (u8, u8, u8, u8),
) -> f32 {
    let (w, h) = (label.width as f32 + 24.0 * s, 28.0 * s);
    rounded(pixmap, x, cy - h / 2.0, w, h, h / 2.0, edge);
    rounded(
        pixmap,
        x + s,
        cy - h / 2.0 + s,
        w - 2.0 * s,
        h - 2.0 * s,
        h / 2.0 - s,
        inner,
    );
    blit_mask(
        pixmap,
        label,
        (x + 12.0 * s).round() as i32,
        (cy - label.height as f32 / 2.0).round() as i32,
        fg(),
    );
    hits.push(Hit {
        x0: x.floor() as i32,
        y0: (cy - h / 2.0).floor() as i32,
        x1: (x + w).ceil() as i32,
        y1: (cy + h / 2.0).ceil() as i32,
        action,
    });
    x + w
}

/// Two text lines, centered on the pill height. Returns the x after the wider one.
fn two_lines(
    pixmap: &mut Pixmap,
    x: f32,
    h: f32,
    s: f32,
    a: &Mask,
    b: &Mask,
    b_color: (u8, u8, u8, u8),
) -> f32 {
    let top = ((h - (a.height + b.height) as f32 - s) / 2.0).round() as i32;
    blit_mask(pixmap, a, x.round() as i32, top, fg());
    blit_mask(
        pixmap,
        b,
        x.round() as i32,
        top + a.height as i32 + s as i32,
        b_color,
    );
    x + a.width.max(b.width) as f32
}

fn error_text(error: PillError) -> &'static str {
    match error {
        PillError::MicMissing => "Microphone not found",
        PillError::MicLost => "Microphone stopped",
        PillError::Disk => "Cannot save audio",
        PillError::SaveFailed => "Could not start meeting",
        PillError::Provider => "Speech service failed",
    }
}

/// Starting, error and call-ended pills. `None` for every other mode.
pub fn render_notice(
    state: &PillState,
    phase: f32,
    scale: f32,
    text: &dyn TextMask,
) -> Option<(Pixmap, Vec<Hit>)> {
    let s = scale.max(0.5);
    let (px, small) = ((12.0 * s).round() as u32, (11.0 * s).round() as u32);
    let (h, pad, gap, pad_right) = ((40.0 * s).round(), 14.0 * s, 10.0 * s, 6.0 * s);
    let word = |t: &str, size: u32| text.mask(t, size);
    let w = |m: &Option<Mask>| m.as_ref().map_or(0.0, |m| m.width as f32);
    type Rgba = (u8, u8, u8, u8);
    let (body, edge, lead): (Rgba, Rgba, f32);
    let (line1, line2, button) = match state.mode {
        PillMode::Saving { window_min } => {
            (body, edge, lead) = (pill_body(), pill_edge(), 14.0 * s);
            (
                word("Starting meeting", px),
                word(&format!("Saving {window_min} min"), small),
                None,
            )
        }
        PillMode::CallEnded { left_s } => {
            (body, edge, lead) = (pill_body(), pill_edge(), 9.0 * s);
            (
                word("Call ended", px),
                word(
                    &format!("Buffer stops in {}:{:02}", left_s / 60, left_s % 60),
                    small,
                ),
                Some((word("Keep", px), PillAction::KeepBuffer)),
            )
        }
        PillMode::Error { error, retry } => {
            (body, edge, lead) = (palette().error_surface, palette().error, 14.0 * s);
            let (label, action) = if retry {
                ("Try again", PillAction::Retry)
            } else {
                ("Dismiss", PillAction::Dismiss)
            };
            (
                word(error_text(error), px),
                None,
                Some((word(label, px), action)),
            )
        }
        _ => return None,
    };
    let text_w = w(&line1).max(w(&line2));
    let button_w = button.as_ref().map_or(0.0, |(m, _)| {
        gap + m.as_ref().map_or(0.0, |m| m.width as f32) + 24.0 * s
    });
    let width = (pad
        + lead
        + gap
        + text_w
        + button_w
        + if button.is_some() {
            pad_right
        } else {
            16.0 * s
        })
    .round()
    .max(h);
    let mut pixmap = Pixmap::new(width as u32, h as u32)?;
    rounded(&mut pixmap, 0.0, 0.0, width, h, h / 2.0, edge);
    rounded(
        &mut pixmap,
        0.5 * s,
        0.5 * s,
        width - s,
        h - s,
        h / 2.0 - 0.5 * s,
        body,
    );
    let (cy, mut x, mut hits) = (h / 2.0, pad, Vec::new());
    match state.mode {
        PillMode::Saving { .. } => spinner(&mut pixmap, x + 7.0 * s, cy, s, phase),
        PillMode::CallEnded { .. } => fill_circle(&mut pixmap, x + 4.5 * s, cy, 4.5 * s, blue()),
        _ => {
            fill_circle(&mut pixmap, x + 7.0 * s, cy, 7.0 * s, palette().error);
            // The "!": a bar and a dot.
            if let Some(r) = Rect::from_xywh(x + 6.2 * s, cy - 3.6 * s, 1.6 * s, 4.2 * s) {
                let mut pb = PathBuilder::new();
                pb.push_rect(r);
                fill(&mut pixmap, pb, on_red());
            }
            fill_circle(&mut pixmap, x + 7.0 * s, cy + 3.4 * s, 0.9 * s, on_red());
        }
    }
    x += lead + gap;
    match (&line1, &line2) {
        (Some(a), Some(b)) => x = two_lines(&mut pixmap, x, h, s, a, b, muted()),
        (Some(a), None) => {
            let top = ((h - a.height as f32) / 2.0).round() as i32;
            blit_mask(&mut pixmap, a, x.round() as i32, top, palette().error_text);
            x += a.width as f32;
        }
        _ => {}
    }
    if let Some((Some(label), action)) = &button {
        x += gap;
        let (e, i) = if matches!(state.mode, PillMode::Error { .. }) {
            (palette().error, palette().error_surface)
        } else {
            (pill_edge(), pill_body())
        };
        text_button(&mut pixmap, &mut hits, x, cy, s, label, *action, e, i);
    }
    Some((pixmap, hits))
}

/// "Recording from N min ago", with a hairline that runs out.
fn render_toast(toast: Toast, scale: f32, text: &dyn TextMask) -> Option<Pixmap> {
    let Toast::Started { age_min, left_pct } = toast;
    let s = scale.max(0.5);
    let (px, small) = ((12.0 * s).round() as u32, (11.0 * s).round() as u32);
    let a = text.mask(&format!("Recording from {age_min} min ago"), px)?;
    let b = text.mask("Transcript and notes follow Stop", small)?;
    let (h, pad) = ((40.0 * s).round(), 14.0 * s);
    let width = (pad + 14.0 * s + 12.0 * s + a.width.max(b.width) as f32 + 16.0 * s).round();
    let mut pixmap = Pixmap::new(width as u32, h as u32)?;
    rounded(&mut pixmap, 0.0, 0.0, width, h, 8.0 * s, pill_edge());
    rounded(
        &mut pixmap,
        0.5 * s,
        0.5 * s,
        width - s,
        h - s,
        7.5 * s,
        pill_body(),
    );
    fill_circle(&mut pixmap, pad + 7.0 * s, h / 2.0, 6.0 * s, blue());
    let mut tick = PathBuilder::new();
    tick.move_to(pad + 4.2 * s, h / 2.0 + 0.2 * s);
    tick.line_to(pad + 6.2 * s, h / 2.0 + 2.2 * s);
    tick.line_to(pad + 9.8 * s, h / 2.0 - 1.8 * s);
    super::render::stroke(&mut pixmap, tick, palette().on_state, 1.6 * s);
    two_lines(
        &mut pixmap,
        pad + 14.0 * s + 12.0 * s,
        h,
        s,
        &a,
        &b,
        muted(),
    );
    let (bw, by) = (width - 2.0 * s, h - 2.0 * s);
    rounded(&mut pixmap, s, by, bw, 2.0 * s, s, palette().step(22));
    rounded(
        &mut pixmap,
        s,
        by,
        bw * f32::from(left_pct.min(100)) / 100.0,
        2.0 * s,
        s,
        blue(),
    );
    Some(pixmap)
}

/// The pill with its toast above it. Buttons move down by the toast and its gap.
pub fn with_toast(
    toast: Toast,
    body: Pixmap,
    hits: Vec<Hit>,
    scale: f32,
    text: &dyn TextMask,
) -> (Pixmap, Vec<Hit>) {
    let Some(toast) = render_toast(toast, scale, text) else {
        return (body, hits);
    };
    let gap = (8.0 * scale.max(0.5)).round() as u32;
    let (w, h) = (
        body.width().max(toast.width()),
        toast.height() + gap + body.height(),
    );
    let Some(mut out) = Pixmap::new(w, h) else {
        return (body, hits);
    };
    let paint = PixmapPaint::default();
    let tx = ((w - toast.width()) / 2) as i32;
    let bx = ((w - body.width()) / 2) as i32;
    let by = (toast.height() + gap) as i32;
    out.draw_pixmap(tx, 0, toast.as_ref(), &paint, Transform::identity(), None);
    out.draw_pixmap(bx, by, body.as_ref(), &paint, Transform::identity(), None);
    let hits = hits
        .into_iter()
        .map(|b| Hit {
            x0: b.x0 + bx,
            y0: b.y0 + by,
            x1: b.x1 + bx,
            y1: b.y1 + by,
            ..b
        })
        .collect();
    (out, hits)
}
