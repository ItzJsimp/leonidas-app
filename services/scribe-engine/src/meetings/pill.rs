//! What the floating pill shows for a meeting, and what its buttons do. The pill (`hud::pill`)
//! draws it; this reads the live session. A child of `meetings`, so it reads `active` directly.

use super::session::Fault;
use super::session::Phase;
use super::Meetings;
use crate::hud::pill::{PillAction, PillError, PillMode, PillState, Toast};
use serde_json::Value;
use std::sync::Arc;

impl Meetings {
    /// The pill state, or `None` when nothing needs to show.
    pub fn pill(&self) -> Option<PillState> {
        let watch = self.watch.lock().unwrap();
        let active = self.active.lock().unwrap();
        let session = active.as_ref().filter(|s| s.phase() != Phase::Done);
        let window_min = |live: &super::session::Live| (live.window_s / 60.0).round() as u32;
        let quiet = |mode| PillState {
            mode,
            elapsed_ms: 0,
            levels: [0.0; 2],
            hover: false,
            toast: None,
        };
        // Starting and arm or save errors come first: they happen before or between sessions.
        if watch.saving {
            let minutes = session.map_or(0, |s| window_min(&s.live.lock().unwrap()));
            return Some(quiet(PillMode::Saving {
                window_min: minutes,
            }));
        }
        if let Some(error) = watch.error {
            return Some(quiet(PillMode::Error { error, retry: true }));
        }
        let Some(session) = session else {
            // No session: show the prompt, if the call watcher raised one.
            return watch.ask.map(|app| quiet(PillMode::Ask { app }));
        };
        let live = session.live.lock().unwrap();
        if let Some(fault) = live.fault {
            let error = match fault {
                Fault::MicLost => PillError::MicLost,
                Fault::Disk => PillError::Disk,
                Fault::Provider => PillError::Provider,
            };
            // An armed buffer can start over. A running meeting cannot get its mic back.
            let retry = live.phase == Phase::Armed && fault != Fault::Provider;
            return Some(quiet(PillMode::Error { error, retry }));
        }
        let mode = match live.phase {
            Phase::Recording if live.clock.is_paused() => PillMode::Paused,
            Phase::Recording => PillMode::Recording,
            Phase::Finishing => PillMode::Finishing { left: live.pending },
            Phase::Armed => match watch.call_ended_left() {
                Some(left_s) => PillMode::CallEnded { left_s },
                None => PillMode::Armed {
                    window_min: window_min(&live),
                    fill_pct: (live.fill * 100.0).round() as u8,
                    mic_only: live.mic_only,
                },
            },
            Phase::Done => return None,
        };
        let total = super::buffer_watch::TOAST_FOR.as_secs_f32();
        let toast = watch
            .started_at
            .map(|at| at.elapsed())
            .filter(|age| age.as_secs_f32() < total)
            .filter(|_| matches!(mode, PillMode::Recording | PillMode::Paused))
            .map(|age| Toast::Started {
                age_min: (live.clock.elapsed().as_secs_f32() / 60.0).round() as u32,
                left_pct: (100.0 - age.as_secs_f32() / total * 100.0) as u8,
            });
        Some(PillState {
            mode,
            elapsed_ms: live.clock.elapsed().as_millis() as u64,
            levels: live.levels,
            hover: false,
            toast,
        })
    }

    /// A click on a pill button. The same steps as the Meetings page.
    pub fn pill_action(self: &Arc<Self>, action: PillAction) {
        match action {
            PillAction::Pause => drop(self.handle("POST", "/v1/meetings/pause", Value::Null)),
            PillAction::Resume => drop(self.handle("POST", "/v1/meetings/resume", Value::Null)),
            PillAction::Stop => drop(self.handle("POST", "/v1/meetings/stop", Value::Null)),
            PillAction::AskYes => self.answer_ask(true),
            PillAction::AskNo => self.answer_ask(false),
            PillAction::StartFromBuffer => self.start_from_buffer(),
            PillAction::BufferOff => {
                drop(self.handle("POST", "/v1/meetings/buffer/stop", Value::Null))
            }
            PillAction::Retry => self.retry(),
            PillAction::Dismiss => self.dismiss(),
            PillAction::KeepBuffer => self.keep_buffer(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::{test_meetings, wait_done};
    use super::*;
    use crate::meetings::session::tests::fake_opener;

    fn wait_for(what: &str, mut ready: impl FnMut() -> bool) {
        for _ in 0..100 {
            if ready() {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        panic!("{what}");
    }

    #[test]
    fn the_pill_follows_a_meeting_and_its_buttons_work() {
        let m = Arc::new(test_meetings("pill-follows", fake_opener(30.0, Some(30.0))));
        assert!(m.pill().is_none(), "no meeting, no pill");
        let (status, _) = m.handle("POST", "/v1/meetings/start", Value::Null);
        assert_eq!(status, 200);
        assert_eq!(m.pill().unwrap().mode, PillMode::Recording);

        m.pill_action(PillAction::Pause);
        wait_for("paused", || m.pill().unwrap().mode == PillMode::Paused);
        m.pill_action(PillAction::Resume);
        wait_for("resumed", || m.pill().unwrap().mode == PillMode::Recording);

        m.pill_action(PillAction::Stop);
        wait_done(&m);
        assert!(m.pill().is_none(), "a finished meeting hides the pill");
    }
}
