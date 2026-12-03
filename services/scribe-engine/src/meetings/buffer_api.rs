//! Replay buffer routes: `POST /v1/meetings/buffer/arm`, `save` and `stop`.
//!
//! Arming records into a rolling ring in a meeting folder that has no `manifest.json`, so the
//! list does not show it. Save writes the manifest with a start time that is as old as the
//! buffer, and the meeting goes on as a normal one.

use super::*;
use std::time::{Duration, Instant};

const SAVE_WAIT: Duration = Duration::from_secs(15);

impl Meetings {
    pub(super) fn arm(&self, start: StartBody) -> Reply {
        let mut active = self.active.lock().unwrap();
        if active.as_ref().is_some_and(|s| s.phase() != Phase::Done) {
            return fail(
                409,
                "already_recording",
                "A meeting or the buffer is already running.",
            );
        }
        if let Some(old) = active.take() {
            old.join();
        }
        let id = self.new_id(&crate::now_iso());
        let sources = start.sources();
        let dir = self.store.main_root().join(&id);
        let meta = json!({
            "title": start.title.clone().filter(|t| !t.trim().is_empty()).unwrap_or_else(|| "Meeting".into()),
            "app": sources.apps.first(),
            "apps": sources.apps,
            "template_id": start.template.clone().unwrap_or_else(|| "default".into()),
        });
        if let Err(e) = std::fs::create_dir_all(&dir)
            .map_err(|e| e.to_string())
            .and_then(|_| write_json(&dir.join("armed.json"), &meta))
        {
            return fail(500, "store_error", &e);
        }
        let window_s = start.window_min.unwrap_or(buffer::DEFAULT_WINDOW_S / 60.0) * 60.0;
        let chat = self.chat.clone();
        let finisher: session::Finisher = Box::new(move |dir: &Path| {
            finish(dir);
            spawn_notes(dir.to_path_buf(), chat);
        });
        let opened = Session::arm(
            id.clone(),
            dir.clone(),
            &self.opener,
            &sources,
            self.speech.clone(),
            finisher,
            window_s,
        );
        match opened {
            Ok(session) => {
                *active = Some(session);
                let minutes = window_s.clamp(1.0, buffer::MAX_WINDOW_S) / 60.0;
                (200, json!({ "id": id, "windowMin": minutes }))
            }
            Err(e) => {
                let _ = std::fs::remove_dir_all(&dir);
                fail(409, "mic_error", &e)
            }
        }
    }

    pub(super) fn save_buffer(&self) -> Reply {
        // Hold the session lock only to ask for the save, so the pill can still read its state.
        let (live, dir, id, clock) = {
            let active = self.active.lock().unwrap();
            let Some(session) = active.as_ref().filter(|s| s.phase() == Phase::Armed) else {
                return fail(409, "not_armed", "The buffer is not armed.");
            };
            session.request_save();
            (
                session.live.clone(),
                session.dir.clone(),
                session.id.clone(),
                session.clock(),
            )
        };
        let until = Instant::now() + SAVE_WAIT;
        while live.lock().unwrap().phase == Phase::Armed && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(50));
        }
        if live.lock().unwrap().phase != Phase::Recording {
            return fail(504, "save_failed", "The buffer could not be saved.");
        }
        let age_ms = clock.elapsed().as_millis() as i64;
        let started = crate::iso_from_unix_ms(crate::unix_ms_now() - age_ms);
        let meta = read_json(&dir.join("armed.json")).unwrap_or(Value::Null);
        let has_apps = meta["apps"].as_array().is_some_and(|a| !a.is_empty());
        let manifest = json!({
            "id": id,
            "title": meta["title"],
            "started": started,
            "ended": null,
            "state": "recording",
            "source": {
                "kind": if has_apps { "app" } else { "device" },
                "app": meta["app"],
                "apps": meta["apps"],
            },
            "participants": [{ "key": session::ME, "name": session::ME }],
            "template_id": meta["template_id"],
            "pinned": false,
        });
        if let Err(e) = write_json(&dir.join("manifest.json"), &manifest) {
            return fail(500, "store_error", &e);
        }
        let _ = std::fs::remove_file(dir.join("armed.json"));
        let apps: Vec<String> = meta["apps"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| a.as_str().map(str::to_owned))
            .collect();
        if wants_discord(&apps) {
            self.start_discord(&dir, clock);
        }
        self.set_recording(true);
        (200, json!({ "id": id }))
    }

    pub(super) fn stop_buffer(&self) -> Reply {
        let mut active = self.active.lock().unwrap();
        if !active.as_ref().is_some_and(|s| s.phase() == Phase::Armed) {
            return fail(409, "not_armed", "The buffer is not armed.");
        }
        let session = active.take().unwrap();
        let id = session.id.clone();
        session.request_stop();
        session.join();
        (200, json!({ "id": id }))
    }
}

#[cfg(test)]
mod tests {
    use super::super::session::tests::fake_opener;
    use super::super::tests::{test_meetings, wait_done};
    use super::*;

    #[test]
    fn arm_save_stop_makes_a_back_dated_meeting() {
        let m = test_meetings("buffer-api", fake_opener(50.0, Some(50.0)));
        assert_eq!(
            m.handle("POST", "/v1/meetings/buffer/save", Value::Null).0,
            409
        );
        let (status, armed) = m.handle(
            "POST",
            "/v1/meetings/buffer/arm",
            json!({ "windowMin": 500 }),
        );
        assert_eq!((status, armed["windowMin"].as_f64()), (200, Some(120.0)));
        // Armed: no meeting in the list, and a second arm is refused.
        let items = m.handle("GET", "/v1/meetings", Value::Null).1["items"].clone();
        assert!(items.as_array().unwrap().is_empty());
        assert_eq!(
            m.handle("POST", "/v1/meetings/buffer/arm", json!({})).0,
            409
        );
        std::thread::sleep(Duration::from_millis(1200));
        let (status, saved) = m.handle("POST", "/v1/meetings/buffer/save", Value::Null);
        assert_eq!(status, 200, "{saved}");
        let id = saved["id"].as_str().unwrap().to_owned();
        let list = m.handle("GET", "/v1/meetings", Value::Null).1;
        assert_eq!(list["items"][0]["id"], id.as_str());
        assert_eq!(m.handle("POST", "/v1/meetings/stop", Value::Null).0, 200);
        wait_done(&m);
        let meeting = m
            .handle("GET", &format!("/v1/meetings/{id}"), Value::Null)
            .1;
        let lines = meeting["transcript"].as_array().map_or(0, |t| t.len());
        assert!(lines > 0, "{meeting}");
    }

    #[test]
    fn stopping_the_buffer_leaves_no_meeting() {
        let m = test_meetings("buffer-api-stop", fake_opener(30.0, Some(30.0)));
        let armed = m.handle("POST", "/v1/meetings/buffer/arm", json!({})).1;
        let id = armed["id"].as_str().unwrap().to_owned();
        assert_eq!(
            m.handle("POST", "/v1/meetings/buffer/stop", Value::Null).0,
            200
        );
        assert!(!m.store().main_root().join(id).exists());
        assert_eq!(
            m.handle("POST", "/v1/meetings/buffer/stop", Value::Null).0,
            409
        );
    }
}
