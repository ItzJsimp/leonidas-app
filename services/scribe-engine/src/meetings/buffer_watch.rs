//! When the replay buffer arms, and what the pill says about it: the setting (off, ask, always),
//! the call watcher and its prompt, the Start button, errors, and the call-ended countdown.
//!
//! The app calls `buffer_tick` every few seconds. With `ask`, a detected call app raises a
//! prompt on the pill. Yes arms the buffer, and the buffer stops 2 minutes after the call ends.
//! No hides the prompt until that call ends.

use super::*;
use crate::hud::pill::PillError;
use std::time::Instant;

const SETTINGS_FILE: &str = "buffer-settings.json";
/// How long an Ask-armed buffer lives after its call ends.
pub const CALL_END_GRACE: Duration = Duration::from_secs(120);
/// How long the "Recording from N min ago" toast shows.
/// How long a "microphone not found" pill waits before the engine tries to arm again.
pub const MIC_RETRY: Duration = Duration::from_secs(10);
pub const TOAST_FOR: Duration = Duration::from_secs(8);

use std::time::Duration;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Off,
    Ask,
    Always,
}

#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Prefs {
    pub mode: Mode,
    pub window_min: f32,
}

impl Default for Prefs {
    fn default() -> Self {
        Self {
            mode: Mode::Ask,
            window_min: buffer::DEFAULT_WINDOW_S / 60.0,
        }
    }
}

/// What the watcher remembers between ticks.
#[derive(Default)]
pub struct Watch {
    /// The call app the pill asks about.
    pub ask: Option<&'static str>,
    /// An app the user said no to. Cleared when its call ends.
    declined: Option<&'static str>,
    /// Start was pressed and the buffer is being saved.
    pub saving: bool,
    /// An arm or save failure. Only a missing mic is tried again by itself.
    pub error: Option<PillError>,
    /// When the arm error was set. A missing mic is tried again every `MIC_RETRY` after it.
    error_at: Option<Instant>,
    /// When the buffer became a meeting, for the toast.
    pub started_at: Option<Instant>,
    /// The buffer was armed by a Yes to the call prompt, so it follows the call.
    from_ask: bool,
    /// When the call app let go of the mic.
    pub gone_since: Option<Instant>,
    last_app: Option<&'static str>,
}

impl Watch {
    /// Seconds before an Ask-armed buffer stops, once its call has ended.
    pub fn call_ended_left(&self) -> Option<u32> {
        let gone = self.gone_since.filter(|_| self.from_ask)?;
        Some(CALL_END_GRACE.saturating_sub(gone.elapsed()).as_secs() as u32)
    }
}

impl Meetings {
    pub(super) fn buffer_prefs(&self) -> Prefs {
        read_json(&self.store.main_root().join(SETTINGS_FILE))
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default()
    }

    pub(super) fn set_buffer_prefs(&self, body: Value) -> Reply {
        let Ok(mut prefs) = serde_json::from_value::<Prefs>(body) else {
            return fail(400, "bad_request", "The buffer settings are not valid.");
        };
        prefs.window_min = prefs.window_min.clamp(1.0, buffer::MAX_WINDOW_S / 60.0);
        if let Err(e) = write_json(&self.store.main_root().join(SETTINGS_FILE), &json!(prefs)) {
            return fail(500, "store_error", &e);
        }
        (200, json!(prefs))
    }

    /// The user turned the buffer off (pill or Meetings page). Save mode Off first, or the next
    /// tick arms it again.
    pub(super) fn turn_off_buffer(&self) -> Reply {
        let prefs = Prefs {
            mode: Mode::Off,
            ..self.buffer_prefs()
        };
        if let Err(e) = write_json(&self.store.main_root().join(SETTINGS_FILE), &json!(prefs)) {
            return fail(500, "store_error", &e);
        }
        self.watch.lock().unwrap().ask = None;
        let reply = self.stop_buffer();
        self.wake();
        reply
    }

    fn phase(&self) -> Option<Phase> {
        self.active.lock().unwrap().as_ref().map(|s| s.phase())
    }

    /// Check for calls and arm, ask or stop. Cheap: one registry read.
    pub fn buffer_tick(&self) {
        self.buffer_tick_with(&detect::active_calls());
    }

    pub(super) fn buffer_tick_with(&self, calls: &[&'static str]) {
        let prefs = self.buffer_prefs();
        let phase = self.phase();
        let armed = phase == Some(Phase::Armed);
        let busy = phase.is_some_and(|p| p != Phase::Done);
        let before = self.watch.lock().unwrap().ask;
        // Turned off while armed: the buffer goes away.
        if armed && prefs.mode == Mode::Off {
            eprintln!("buffer: stopped, the setting was turned off");
            let _ = self.stop_buffer();
            self.wake();
        }
        // Ask-armed buffers follow their call: stop 2 minutes after it ends.
        let expired = {
            let mut watch = self.watch.lock().unwrap();
            if !armed {
                watch.from_ask = false;
            }
            if !armed || !watch.from_ask || !calls.is_empty() {
                watch.gone_since = None;
                false
            } else {
                watch.gone_since.get_or_insert_with(Instant::now).elapsed() >= CALL_END_GRACE
            }
        };
        if expired {
            eprintln!(
                "buffer: stopped, its call ended {} s ago",
                CALL_END_GRACE.as_secs()
            );
            let _ = self.stop_buffer();
            self.watch.lock().unwrap().from_ask = false;
            self.wake();
        }
        // A missing mic may come back (a new default device, a setting fixed): try again, so the
        // red pill goes away by itself once arming works.
        let retry_mic = {
            let watch = self.watch.lock().unwrap();
            watch.error == Some(PillError::MicMissing)
                && watch.error_at.is_some_and(|t| t.elapsed() >= MIC_RETRY)
        };
        if retry_mic
            && !busy
            && (prefs.mode == Mode::Always || (prefs.mode == Mode::Ask && !calls.is_empty()))
        {
            let app = self.watch.lock().unwrap().last_app;
            self.arm_for(prefs, app, false);
            self.wake();
        }
        let mut ask = None;
        let blocked = self.watch.lock().unwrap().error.is_some();
        if !busy && prefs.mode != Mode::Off && !blocked {
            let mut watch = self.watch.lock().unwrap();
            watch.declined = watch.declined.filter(|a| calls.contains(a));
            ask = calls.iter().copied().find(|a| Some(*a) != watch.declined);
            drop(watch);
            if prefs.mode == Mode::Always {
                self.arm_for(prefs, calls.first().copied(), false);
                ask = None;
            }
        }
        self.watch.lock().unwrap().ask = ask;
        if ask != before {
            self.wake();
        }
    }

    /// The pill's answer to "record a buffer for this call?".
    pub(super) fn answer_ask(&self, yes: bool) {
        let Some(app) = self.watch.lock().unwrap().ask.take() else {
            return;
        };
        if yes {
            self.arm_for(self.buffer_prefs(), Some(app), true);
        } else {
            self.watch.lock().unwrap().declined = Some(app);
        }
        self.wake();
    }

    /// Arm the buffer. A failure goes to the pill and stops Always mode from retrying at once.
    pub(super) fn arm_for(&self, prefs: Prefs, app: Option<&'static str>, from_ask: bool) {
        let body =
            json!({ "windowMin": prefs.window_min, "apps": app.into_iter().collect::<Vec<_>>() });
        let Ok(start) = serde_json::from_value::<StartBody>(body) else {
            return;
        };
        let (status, _) = self.arm(start);
        eprintln!(
            "buffer: arm {} (window {} min, app {:?}, asked: {from_ask})",
            if status == 200 { "ok" } else { "failed" },
            prefs.window_min,
            app
        );
        let mut watch = self.watch.lock().unwrap();
        watch.last_app = app;
        if status == 200 {
            watch.from_ask = from_ask;
            watch.error = None;
            watch.error_at = None;
        } else if self.phase_unlocked_busy_is_false() {
            watch.error = Some(PillError::MicMissing);
            watch.error_at = Some(Instant::now());
        }
        drop(watch);
        self.wake();
    }

    /// A 409 from `arm` can mean "already running": that is not an error for the pill.
    fn phase_unlocked_busy_is_false(&self) -> bool {
        !self.phase().is_some_and(|p| p != Phase::Done)
    }

    /// Start from the pill. The save runs on its own thread so the pill can show "Starting".
    pub(super) fn start_from_buffer(self: &Arc<Self>) {
        // The hotkey can fire any time: only an armed buffer can start.
        if self.phase() != Some(Phase::Armed) {
            return;
        }
        {
            let mut watch = self.watch.lock().unwrap();
            if watch.saving {
                return;
            }
            watch.saving = true;
            watch.error = None;
        }
        self.wake();
        let me = self.clone();
        let _ = std::thread::Builder::new()
            .name("buffer-save".into())
            .spawn(move || {
                let (status, _) = me.save_buffer();
                let mut watch = me.watch.lock().unwrap();
                watch.saving = false;
                if status == 200 {
                    watch.started_at = Some(Instant::now());
                    watch.from_ask = false;
                    watch.gone_since = None;
                } else {
                    watch.error = Some(PillError::SaveFailed);
                }
                drop(watch);
                me.wake();
            });
    }

    /// Try again on an error pill.
    pub(super) fn retry(self: &Arc<Self>) {
        let error = self.watch.lock().unwrap().error.take();
        match error {
            Some(PillError::SaveFailed) => self.start_from_buffer(),
            Some(_) => {
                let app = self.watch.lock().unwrap().last_app;
                self.arm_for(self.buffer_prefs(), app, false);
            }
            None => {
                // A live fault on an armed buffer: throw it away and arm a new one.
                let app = self.watch.lock().unwrap().last_app;
                if self.phase() == Some(Phase::Armed) {
                    eprintln!("buffer: thrown away after a fault, arming a new one (the window starts empty)");
                    let _ = self.stop_buffer();
                    self.arm_for(self.buffer_prefs(), app, false);
                }
            }
        }
        self.wake();
    }

    /// Close an error or a notice on the pill.
    pub(super) fn dismiss(&self) {
        self.watch.lock().unwrap().error = None;
        if let Some(session) = self.active.lock().unwrap().as_ref() {
            session.clear_fault();
        }
        self.wake();
    }

    /// Keep the buffer after its call ends.
    pub(super) fn keep_buffer(&self) {
        let mut watch = self.watch.lock().unwrap();
        watch.from_ask = false;
        watch.gone_since = None;
        drop(watch);
        self.wake();
    }

    /// Delete an armed buffer when the app closes: it was never saved.
    pub fn shutdown(&self) {
        eprintln!("buffer: stopped, the app is closing");
        let _ = self.stop_buffer();
    }

    pub(super) fn wake(&self) {
        if let Some(notify) = self.notify.lock().unwrap().as_ref() {
            notify();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::session::tests::fake_opener;
    use super::super::tests::test_meetings;
    use super::*;

    #[test]
    fn ask_prompts_once_per_call_and_yes_arms_the_buffer() {
        let m = test_meetings("watch-ask", fake_opener(30.0, Some(30.0)));
        m.buffer_tick_with(&[]);
        assert_eq!(m.watch.lock().unwrap().ask, None);
        m.buffer_tick_with(&["Zoom"]);
        assert_eq!(m.watch.lock().unwrap().ask, Some("Zoom"));
        // No: the prompt goes away and stays away while the call lasts.
        m.answer_ask(false);
        m.buffer_tick_with(&["Zoom"]);
        assert_eq!(m.watch.lock().unwrap().ask, None);
        // The call ends, a new one asks again. Yes arms.
        m.buffer_tick_with(&[]);
        m.buffer_tick_with(&["Zoom"]);
        assert_eq!(m.watch.lock().unwrap().ask, Some("Zoom"));
        m.answer_ask(true);
        assert_eq!(m.live().1["phase"], "armed");
        // Armed: no more prompts.
        m.buffer_tick_with(&["Zoom"]);
        assert_eq!(m.watch.lock().unwrap().ask, None);
        m.stop_buffer();
    }

    #[test]
    fn off_never_asks_and_always_arms_at_once() {
        let m = test_meetings("watch-modes", fake_opener(30.0, Some(30.0)));
        let put = |mode: &str| {
            m.handle(
                "PUT",
                "/v1/meetings/buffer/settings",
                json!({ "mode": mode, "windowMin": 10 }),
            )
        };
        assert_eq!(put("off").0, 200);
        m.buffer_tick_with(&["Zoom"]);
        assert_eq!(m.watch.lock().unwrap().ask, None);
        assert_eq!(m.live().1["phase"], Value::Null);
        put("always");
        m.buffer_tick_with(&[]);
        assert_eq!(m.live().1["phase"], "armed");
        let got = m
            .handle("GET", "/v1/meetings/buffer/settings", Value::Null)
            .1;
        assert_eq!(
            (got["mode"].as_str(), got["windowMin"].as_f64()),
            (Some("always"), Some(10.0))
        );
        assert_eq!(
            m.handle(
                "PUT",
                "/v1/meetings/buffer/settings",
                json!({ "mode": "sometimes" })
            )
            .0,
            400
        );
        // Turned off while armed: the next tick deletes the buffer.
        put("off");
        m.buffer_tick_with(&[]);
        assert_eq!(m.live().1["phase"], Value::Null);
    }

    #[test]
    fn a_failed_arm_shows_an_error_and_always_waits_for_the_user() {
        let failing: session::TrackOpener = Arc::new(|_, _| Err("no mic".into()));
        let m = test_meetings("watch-error", failing);
        m.handle(
            "PUT",
            "/v1/meetings/buffer/settings",
            json!({ "mode": "always", "windowMin": 10 }),
        );
        m.buffer_tick_with(&[]);
        assert_eq!(m.watch.lock().unwrap().error, Some(PillError::MicMissing));
        // No second try until the user presses Try again or Dismiss.
        m.buffer_tick_with(&[]);
        assert_eq!(m.watch.lock().unwrap().ask, None);
        m.dismiss();
        assert_eq!(m.watch.lock().unwrap().error, None);
    }

    #[test]
    fn a_missing_mic_is_tried_again_after_the_wait_and_clears_when_it_works() {
        let working = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let flag = working.clone();
        let inner = fake_opener(30.0, Some(30.0));
        let opener: session::TrackOpener = Arc::new(move |a, b| {
            if flag.load(std::sync::atomic::Ordering::SeqCst) {
                inner(a, b)
            } else {
                Err("no mic".into())
            }
        });
        let m = test_meetings("watch-mic-retry", opener);
        m.handle(
            "PUT",
            "/v1/meetings/buffer/settings",
            json!({ "mode": "always", "windowMin": 10 }),
        );
        m.buffer_tick_with(&[]);
        assert_eq!(m.watch.lock().unwrap().error, Some(PillError::MicMissing));
        // The mic comes back, but the wait has not passed: the error stays.
        working.store(true, std::sync::atomic::Ordering::SeqCst);
        m.buffer_tick_with(&[]);
        assert_eq!(m.watch.lock().unwrap().error, Some(PillError::MicMissing));
        // After the wait, the next tick arms the buffer and clears the error.
        m.watch.lock().unwrap().error_at = Some(Instant::now() - MIC_RETRY);
        m.buffer_tick_with(&[]);
        assert_eq!(m.watch.lock().unwrap().error, None);
        assert_eq!(m.phase(), Some(Phase::Armed));
        m.stop_buffer();
    }

    #[test]
    fn turning_the_buffer_off_keeps_it_off() {
        let m = test_meetings("watch-turn-off", fake_opener(30.0, Some(30.0)));
        m.handle(
            "PUT",
            "/v1/meetings/buffer/settings",
            json!({ "mode": "always", "windowMin": 10 }),
        );
        m.buffer_tick_with(&[]);
        assert_eq!(m.phase(), Some(Phase::Armed));
        assert_eq!(
            m.handle("POST", "/v1/meetings/buffer/stop", Value::Null).0,
            200
        );
        m.buffer_tick_with(&["Zoom"]);
        assert_eq!(m.phase(), None);
        assert_eq!(m.buffer_prefs().mode, Mode::Off);
        assert_eq!(m.watch.lock().unwrap().ask, None);
    }

    #[test]
    fn an_ask_armed_buffer_stops_after_its_call_ends_unless_kept() {
        let m = test_meetings("watch-call-end", fake_opener(30.0, Some(30.0)));
        m.buffer_tick_with(&["Zoom"]);
        m.answer_ask(true);
        m.buffer_tick_with(&[]);
        assert!(m.watch.lock().unwrap().call_ended_left().is_some());
        // Keep stops the countdown.
        m.keep_buffer();
        m.buffer_tick_with(&[]);
        assert_eq!(m.watch.lock().unwrap().call_ended_left(), None);
        assert_eq!(m.live().1["phase"], "armed");
        m.stop_buffer();
    }

    #[test]
    fn record_while_armed_drops_the_buffer_and_starts_fresh() {
        let m = test_meetings("watch-record", fake_opener(30.0, Some(30.0)));
        m.arm_for(Prefs::default(), None, false);
        assert_eq!(m.live().1["phase"], "armed");
        assert_eq!(m.handle("POST", "/v1/meetings/start", json!({})).0, 200);
        assert_eq!(m.live().1["phase"], "recording");
        m.handle("POST", "/v1/meetings/stop", Value::Null);
    }
}
