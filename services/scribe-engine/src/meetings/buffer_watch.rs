//! When the replay buffer arms: the setting (off, ask, always), the call watcher and its prompt.
//!
//! The app calls `buffer_tick` every few seconds. With `ask`, a detected call app raises a
//! prompt on the pill. Yes arms the buffer. No hides the prompt until that call ends.

use super::*;

const SETTINGS_FILE: &str = "buffer-settings.json";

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
        Self { mode: Mode::Ask, window_min: buffer::DEFAULT_WINDOW_S / 60.0 }
    }
}

/// What the watcher remembers between ticks.
#[derive(Default)]
pub struct Watch {
    /// The call app the pill asks about.
    pub ask: Option<&'static str>,
    /// An app the user said no to. Cleared when its call ends.
    declined: Option<&'static str>,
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

    /// Check for calls and arm or ask. Cheap: one registry read.
    pub fn buffer_tick(&self) {
        self.buffer_tick_with(&detect::active_calls());
    }

    pub(super) fn buffer_tick_with(&self, calls: &[&'static str]) {
        let prefs = self.buffer_prefs();
        let busy = self
            .active
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|s| s.phase() != Phase::Done);
        let before = self.watch.lock().unwrap().ask;
        let mut ask = None;
        if !busy && prefs.mode != Mode::Off {
            let mut watch = self.watch.lock().unwrap();
            watch.declined = watch.declined.filter(|a| calls.contains(a));
            ask = calls.iter().copied().find(|a| Some(*a) != watch.declined);
            drop(watch);
            if prefs.mode == Mode::Always {
                // shortcut: a failed arm (no mic) retries on every tick, add a back-off if it is noisy.
                self.arm_for(prefs, calls.first().copied());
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
            self.arm_for(self.buffer_prefs(), Some(app));
        } else {
            self.watch.lock().unwrap().declined = Some(app);
        }
        self.wake();
    }

    fn arm_for(&self, prefs: Prefs, app: Option<&str>) {
        let body = json!({ "windowMin": prefs.window_min, "apps": app.into_iter().collect::<Vec<_>>() });
        if let Ok(start) = serde_json::from_value::<StartBody>(body) {
            let _ = self.arm(start);
        }
    }

    fn wake(&self) {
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
        let put = |mode: &str| m.handle("PUT", "/v1/meetings/buffer/settings", json!({ "mode": mode, "windowMin": 10 }));
        assert_eq!(put("off").0, 200);
        m.buffer_tick_with(&["Zoom"]);
        assert_eq!(m.watch.lock().unwrap().ask, None);
        assert_eq!(m.live().1["phase"], Value::Null);
        put("always");
        m.buffer_tick_with(&[]);
        assert_eq!(m.live().1["phase"], "armed");
        let got = m.handle("GET", "/v1/meetings/buffer/settings", Value::Null).1;
        assert_eq!((got["mode"].as_str(), got["windowMin"].as_f64()), (Some("always"), Some(10.0)));
        assert_eq!(m.handle("PUT", "/v1/meetings/buffer/settings", json!({ "mode": "sometimes" })).0, 400);
        m.stop_buffer();
    }
}
