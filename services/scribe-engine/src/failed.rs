//! Audio of dictations whose words are not in the history yet, so a take is never lost.
//!
//! While the user talks, the recorder writes `<unix ms>[-private].part` (16 kHz mono PCM16).
//! At stop, the whole take becomes `<unix ms>-<duration ms>[-private].flac`, and the file goes
//! only when the text is saved. A `.part` file at engine start is a take that a crash or a power
//! cut stopped. The store keeps the newest `MAX_FILES` and drops files older than `MAX_AGE`.
//! It lives next to the history file.

use crate::engine::EncodedAudio;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

pub const MAX_FILES: usize = 50;
pub const MAX_AGE: Duration = Duration::from_secs(30 * 24 * 60 * 60);
/// A cut-off take under this length has no words worth a retry.
const MIN_RECOVER_MS: u64 = 500;

pub struct FailedStore {
    dir: PathBuf,
    /// The take that runs now. It is not failed yet, so it is not listed.
    busy: Mutex<Option<PathBuf>>,
}

/// One item of `GET /v1/failed`.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedTake {
    pub id: String,
    pub at: String,
    pub duration_ms: u64,
    /// Recorded in private mode: a retry uses only the offline model.
    pub private: bool,
}

/// A saved take, ready to send again.
pub struct LoadedTake {
    pub path: PathBuf,
    pub audio: EncodedAudio,
    pub private: bool,
}

impl FailedStore {
    pub fn new(dir: &Path) -> Self {
        Self {
            dir: dir.to_path_buf(),
            busy: Mutex::default(),
        }
    }

    /// The file the recorder writes while the user talks. Nothing is created here.
    pub fn spool_path(&self, private: bool) -> PathBuf {
        let mark = if private { "-private" } else { "" };
        self.dir
            .join(format!("{}{mark}.part", crate::contract::unix_ms_now()))
    }

    /// Save the whole take, then drop its spool file. The take stays off the list until `settle`.
    pub fn keep(
        &self,
        spool: Option<&Path>,
        audio: &EncodedAudio,
        private: bool,
    ) -> Result<PathBuf, String> {
        let path = self.write(spool, audio, private)?;
        *self.busy() = Some(path.clone());
        self.prune();
        Ok(path)
    }

    fn write(
        &self,
        spool: Option<&Path>,
        audio: &EncodedAudio,
        private: bool,
    ) -> Result<PathBuf, String> {
        if audio.bytes.is_empty() {
            return Err("No audio to save.".into());
        }
        let at = spool.map_or_else(
            || crate::contract::unix_ms_now().unsigned_abs(),
            |p| parse(p).at_ms,
        );
        let ext = if audio.mime == "audio/flac" {
            "flac"
        } else {
            "wav"
        };
        let mark = if private { "-private" } else { "" };
        let path = self
            .dir
            .join(format!("{at}-{}{mark}.{ext}", audio.duration_ms));
        crate::config::write_atomic(&path, &audio.bytes).map_err(|e| e.to_string())?;
        // On the disk before the spool goes, so a power cut between the two loses nothing.
        std::fs::File::options()
            .write(true)
            .open(&path)
            .and_then(|file| file.sync_all())
            .map_err(|e| e.to_string())?;
        if let Some(spool) = spool {
            self.remove(spool);
        }
        Ok(path)
    }

    /// The take is over. `done`: its text is safe, so the audio goes. Else the take is listed.
    pub fn settle(&self, path: &Path, done: bool) {
        if done {
            self.remove(path);
        }
        *self.busy() = None;
    }

    /// Turn the spool files of takes that started before `before_ms` into saved takes.
    /// Call it only after the port is bound: a second engine must not touch a live take.
    pub fn recover(&self, before_ms: u64) -> usize {
        let mut recovered = 0;
        for spool in self.with_ext(&["part"]) {
            let take = parse(&spool);
            if take.at_ms >= before_ms {
                continue;
            }
            let Ok(bytes) = std::fs::read(&spool) else {
                continue;
            };
            let pcm = crate::audio::pcm_from_le_bytes(&bytes);
            match crate::audio::encode(&pcm, crate::audio::OUTPUT_RATE) {
                Ok(audio) if audio.duration_ms < MIN_RECOVER_MS => self.remove(&spool),
                Ok(audio) => match self.write(Some(&spool), &audio, take.private) {
                    Ok(_) => recovered += 1,
                    Err(e) => eprintln!("cut-off take not recovered: {e}"),
                },
                Err(e) => eprintln!("cut-off take not recovered: {e}"),
            }
        }
        recovered
    }

    fn busy(&self) -> std::sync::MutexGuard<'_, Option<PathBuf>> {
        self.busy.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Newest first.
    fn with_ext(&self, wanted: &[&str]) -> Vec<PathBuf> {
        let mut files: Vec<PathBuf> = std::fs::read_dir(&self.dir)
            .map(|entries| {
                entries
                    .filter_map(|e| e.ok().map(|e| e.path()))
                    .filter(|p| {
                        p.extension()
                            .and_then(|e| e.to_str())
                            .is_some_and(|e| wanted.contains(&e))
                    })
                    .collect()
            })
            .unwrap_or_default();
        files.sort_by_key(|p| std::cmp::Reverse(parse(p).at_ms));
        files
    }

    /// Saved takes, newest first, without the one that runs now.
    fn files(&self) -> Vec<PathBuf> {
        // Never offer a take past MAX_AGE, even when no save has pruned it yet.
        self.prune();
        let busy = self.busy().clone();
        let mut files = self.with_ext(&["flac", "wav"]);
        files.retain(|p| Some(p) != busy.as_ref());
        files
    }

    pub fn list(&self) -> Vec<SavedTake> {
        self.files()
            .iter()
            .map(|path| {
                let take = parse(path);
                SavedTake {
                    id: id_of(path).to_owned(),
                    at: crate::contract::iso_from_unix_ms(take.at_ms as i64),
                    duration_ms: take.duration_ms,
                    private: take.private,
                }
            })
            .collect()
    }

    pub fn count(&self) -> usize {
        self.files().len()
    }

    /// The take with this id, or the newest one. The id is only compared, never used as a path.
    fn find(&self, id: Option<&str>) -> Option<PathBuf> {
        self.files()
            .into_iter()
            .find(|path| id.is_none_or(|id| id_of(path) == id))
    }

    pub fn load(&self, id: Option<&str>) -> Option<LoadedTake> {
        let path = self.find(id)?;
        let bytes = std::fs::read(&path).ok()?;
        let flac = path.extension().is_some_and(|e| e == "flac");
        let take = parse(&path);
        Some(LoadedTake {
            private: take.private,
            audio: EncodedAudio {
                // The offline model reads samples, not FLAC. Without them only the cloud can retry.
                pcm: if flac {
                    crate::audio::decode_flac(&bytes).unwrap_or_default()
                } else {
                    Vec::new()
                },
                bytes,
                mime: if flac { "audio/flac" } else { "audio/wav" },
                file_name: if flac { "audio.flac" } else { "audio.wav" },
                duration_ms: take.duration_ms,
            },
            path,
        })
    }

    /// Mark a loaded take as the one that runs now.
    pub fn claim(&self, path: &Path) {
        *self.busy() = Some(path.to_path_buf());
    }

    /// The user does not want this take. False when there is none with this id.
    pub fn discard(&self, id: &str) -> bool {
        self.find(Some(id))
            .is_some_and(|path| std::fs::remove_file(path).is_ok())
    }

    pub fn remove(&self, path: &Path) {
        if path.parent() == Some(self.dir.as_path()) {
            let _ = std::fs::remove_file(path);
        }
    }

    fn prune(&self) {
        let now = SystemTime::now();
        let busy = self.busy().clone();
        for (index, path) in self.with_ext(&["flac", "wav"]).into_iter().enumerate() {
            let old = std::fs::metadata(&path)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|at| now.duration_since(at).ok())
                .is_some_and(|age| age > MAX_AGE);
            if (index >= MAX_FILES || old) && busy.as_ref() != Some(&path) {
                let _ = std::fs::remove_file(&path);
            }
        }
    }
}

struct Parsed {
    at_ms: u64,
    duration_ms: u64,
    private: bool,
}

fn id_of(path: &Path) -> &str {
    path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
}

/// Read the file name. An unknown name sorts last.
fn parse(path: &Path) -> Parsed {
    let mut parts = id_of(path).split('-');
    let mut number = || parts.next().and_then(|p| p.parse().ok()).unwrap_or(0);
    Parsed {
        at_ms: number(),
        duration_ms: number(),
        private: id_of(path).ends_with("-private"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn audio(byte: u8) -> EncodedAudio {
        EncodedAudio {
            bytes: vec![byte; 8],
            mime: "audio/flac",
            file_name: "audio.flac",
            duration_ms: 1500,
            pcm: Vec::new(),
        }
    }

    fn store(name: &str) -> FailedStore {
        let dir = std::env::temp_dir().join(format!("scribe-failed-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        FailedStore::new(&dir)
    }

    fn save(s: &FailedStore, byte: u8) -> PathBuf {
        let path = s.keep(None, &audio(byte), false).unwrap();
        s.settle(&path, false);
        path
    }

    #[test]
    fn the_newest_save_comes_back_with_its_duration() {
        let s = store("latest");
        assert!(s.load(None).is_none());
        let oldest = save(&s, 1);
        std::thread::sleep(Duration::from_millis(5));
        let newest = save(&s, 2);
        let got = s.load(None).unwrap();
        assert_eq!(got.path, newest);
        assert_eq!(
            (got.audio.bytes[0], got.audio.duration_ms, got.audio.mime),
            (2, 1500, "audio/flac")
        );
        // An older take is reachable by its id, and a path is never an id.
        assert_eq!(s.load(Some(id_of(&oldest))).unwrap().audio.bytes[0], 1);
        assert!(s.load(Some("../config")).is_none());
        assert!(!s.discard("../config"));
        assert!(s.discard(id_of(&newest)));
        assert_eq!(s.count(), 1);
    }

    #[test]
    fn a_take_past_max_age_is_never_offered() {
        let s = store("age");
        let path = save(&s, 1);
        let old = SystemTime::now() - MAX_AGE - Duration::from_secs(60);
        std::fs::File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(old)
            .unwrap();
        assert!(s.load(None).is_none());
        assert_eq!(s.count(), 0);
    }

    #[test]
    fn the_store_keeps_at_most_max_files() {
        let s = store("cap");
        for i in 0..(MAX_FILES + 3) {
            save(&s, i as u8);
            std::thread::sleep(Duration::from_millis(2));
        }
        assert_eq!(s.count(), MAX_FILES);
        // The prune drops the oldest takes, never the newest.
        assert_eq!(s.load(None).unwrap().audio.bytes[0], (MAX_FILES + 2) as u8);
    }

    #[test]
    fn a_running_take_is_not_listed_until_it_fails() {
        let s = store("busy");
        let path = s.keep(None, &audio(1), true).unwrap();
        assert!(s.list().is_empty());
        assert!(!s.discard(id_of(&path)));
        s.settle(&path, false);
        assert!(s.list()[0].private);
    }

    #[test]
    fn a_cut_off_take_comes_back_with_samples_and_a_live_one_is_left_alone() {
        let s = store("recover");
        std::fs::create_dir_all(&s.dir).unwrap();
        let second: Vec<u8> = (0..16_000i32)
            .flat_map(|i| (((i % 100) * 100) as i16).to_le_bytes())
            .collect();
        let cut_off = s.dir.join("1000-private.part");
        std::fs::write(&cut_off, &second).unwrap();
        // A power cut can leave half a sample at the end.
        std::fs::write(s.dir.join("1500.part"), &second[..second.len() - 1]).unwrap();
        std::fs::write(s.dir.join("1600.part"), b"ab").unwrap();
        let live = s.dir.join("9000.part");
        std::fs::write(&live, &second).unwrap();

        assert_eq!(s.recover(9000), 2);
        assert!(live.exists() && !cut_off.exists());
        let takes = s.list();
        assert_eq!(takes.len(), 2, "the empty one is dropped");
        assert_eq!(takes[1].id, "1000-1000-private");
        assert_eq!(takes[1].at, "1970-01-01T00:00:01.000Z");
        let loaded = s.load(Some("1000-1000-private")).unwrap();
        assert!(loaded.private);
        assert_eq!(loaded.audio.pcm.len(), 16_000);
        assert!((loaded.audio.pcm[50] - 5000.0 / 32768.0).abs() < 1e-3);
    }
}
