//! The replay buffer: a rolling window of FLAC chunks on disk, so a late "Save" can still
//! reach the last N minutes. Audio never sits in RAM (30 min of PCM is about 230 MB).

use super::capture::{write_chunk, TrackKind};
use crate::audio::encode;
use crate::engine::EncodedAudio;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};

/// Default window, in seconds.
pub const DEFAULT_WINDOW_S: f32 = 30.0 * 60.0;
/// Hard cap on the user setting: bounds disk use and the transcript cost of one Save.
pub const MAX_WINDOW_S: f32 = 120.0 * 60.0;

struct Entry {
    kind: TrackKind,
    index: u32,
    t0: f32,
    end: f32,
}

/// A saved chunk the ring still holds.
pub struct Held {
    pub kind: TrackKind,
    pub index: u32,
    /// Start in seconds on the ring's clock.
    pub t0: f32,
}

pub struct Ring {
    dir: PathBuf,
    window_s: f32,
    entries: VecDeque<Entry>,
    next: [u32; 2],
}

impl Ring {
    /// `window_s` is clamped to `1..=MAX_WINDOW_S`.
    pub fn new(dir: &Path, window_s: f32) -> Self {
        Self {
            dir: dir.to_path_buf(),
            window_s: window_s.clamp(1.0, MAX_WINDOW_S),
            entries: VecDeque::new(),
            next: [1, 1],
        }
    }

    pub fn window_s(&self) -> f32 {
        self.window_s
    }

    /// Write one chunk, then delete every chunk that ended before the window start.
    pub fn push(&mut self, kind: TrackKind, t0: f32, audio: &EncodedAudio) -> Result<(), String> {
        let slot = kind as usize;
        let index = self.next[slot];
        write_chunk(&self.dir, kind, index, audio)?;
        self.next[slot] += 1;
        let end = t0 + audio.duration_ms as f32 / 1000.0;
        self.entries.push_back(Entry {
            kind,
            index,
            t0,
            end,
        });
        self.prune(end);
        Ok(())
    }

    /// Chunks inside the window, oldest first.
    pub fn held(&self) -> Vec<Held> {
        self.entries
            .iter()
            .map(|e| Held {
                kind: e.kind,
                index: e.index,
                t0: e.t0,
            })
            .collect()
    }

    /// How much of the window the held audio covers, 0.0 to 1.0.
    pub fn fill(&self) -> f32 {
        let (Some(first), Some(last)) = (self.entries.front(), self.entries.back()) else {
            return 0.0;
        };
        ((last.end - first.t0) / self.window_s).clamp(0.0, 1.0)
    }

    pub fn path(&self, kind: TrackKind, index: u32) -> PathBuf {
        self.dir
            .join(kind.dir())
            .join(format!("seg-{index:05}.flac"))
    }

    /// Turn the ring into the start of a meeting. Both tracks are cut to the same start `base`
    /// (the later of the two first chunks), renumbered from 1 and moved to start at time 0.
    /// Returns `base` (seconds on the ring's clock) and the chunks now held, with new times.
    pub fn promote(&mut self) -> Result<(f32, Vec<Held>), String> {
        let first = |k: TrackKind| self.entries.iter().find(|e| e.kind == k).map(|e| e.t0);
        let base = [TrackKind::Me, TrackKind::Them]
            .into_iter()
            .filter_map(first)
            .fold(0.0, f32::max);
        let old: Vec<Entry> = self.entries.drain(..).collect();
        self.next = [1, 1];
        for e in old {
            let from = self.path(e.kind, e.index);
            if e.end <= base {
                let _ = std::fs::remove_file(&from);
                continue;
            }
            let slot = e.kind as usize;
            let index = self.next[slot];
            let t0 = (e.t0 - base).max(0.0);
            if e.t0 < base {
                // The chunk straddles the start: drop its leading part.
                let (pcm, rate) = read_flac(&from)?;
                let skip = (((base - e.t0) * rate as f32) as usize).min(pcm.len());
                let audio = encode(&pcm[skip..], rate)?;
                std::fs::write(&from, &audio.bytes).map_err(|x| x.to_string())?;
            }
            let to = self.path(e.kind, index);
            if to != from {
                std::fs::rename(&from, &to).map_err(|x| x.to_string())?;
            }
            self.next[slot] += 1;
            self.entries.push_back(Entry {
                kind: e.kind,
                index,
                t0,
                end: e.end - base,
            });
        }
        Ok((base, self.held()))
    }

    /// Delete the whole ring, for Not now and for a finished Save.
    pub fn clear(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
        self.entries.clear();
    }

    fn prune(&mut self, now: f32) {
        let start = now - self.window_s;
        while self.entries.front().is_some_and(|e| e.end <= start) {
            let e = self.entries.pop_front().unwrap();
            let _ = std::fs::remove_file(self.path(e.kind, e.index));
        }
    }
}

/// Decode one FLAC file to mono samples and its rate.
pub fn read_flac(path: &Path) -> Result<(Vec<f32>, u32), String> {
    let mut reader =
        claxon::FlacReader::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let info = reader.streaminfo();
    let (channels, scale) = (
        info.channels as usize,
        (1i64 << (info.bits_per_sample - 1)) as f32,
    );
    let samples: Vec<f32> = reader
        .samples()
        .map(|s| s.map(|v| v as f32 / scale))
        .collect::<Result<_, _>>()
        .map_err(|e| format!("{}: {e}", path.display()))?;
    let mono = samples
        .chunks(channels)
        .map(|f| f.iter().sum::<f32>() / channels as f32)
        .collect();
    Ok((mono, info.sample_rate))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chunk(seconds: u64) -> EncodedAudio {
        EncodedAudio {
            bytes: vec![0; 64],
            mime: "audio/flac",
            file_name: "audio.flac",
            duration_ms: seconds * 1000,
            pcm: Vec::new(),
        }
    }

    fn files(dir: &Path) -> usize {
        ["me", "them"]
            .iter()
            .filter_map(|d| std::fs::read_dir(dir.join(d)).ok())
            .map(|r| r.count())
            .sum()
    }

    #[test]
    fn disk_never_grows_past_the_window() {
        let dir = std::env::temp_dir().join(format!("scribe-ring-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut ring = Ring::new(&dir, 100.0);
        // 10 minutes of 20 s chunks on two tracks.
        for i in 0..30u32 {
            for kind in [TrackKind::Me, TrackKind::Them] {
                ring.push(kind, i as f32 * 20.0, &chunk(20)).unwrap();
            }
            assert!(
                files(&dir) <= 2 * 6,
                "{} files after chunk {i}",
                files(&dir)
            );
        }
        assert_eq!(files(&dir), ring.held().len());
        assert!(ring.held().iter().all(|h| h.t0 >= 480.0));
        ring.clear();
        assert!(!dir.exists());
    }

    #[test]
    fn window_is_capped() {
        let ring = Ring::new(Path::new("x"), 99_999.0);
        assert_eq!(ring.window_s(), MAX_WINDOW_S);
    }

    #[test]
    fn promote_aligns_tracks_and_renumbers() {
        let dir = std::env::temp_dir().join(format!("scribe-promote-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let real = |s: f32| encode(&vec![0.1f32; (s * 16_000.0) as usize], 16_000).unwrap();
        let mut ring = Ring::new(&dir, 1000.0);
        // Me chunks start at 0, 20, 40. Them chunks start at 5, 25 (offset by 5 s).
        for t in [0.0, 20.0, 40.0] {
            ring.push(TrackKind::Me, t, &real(20.0)).unwrap();
        }
        for t in [5.0, 25.0] {
            ring.push(TrackKind::Them, t, &real(20.0)).unwrap();
        }
        let (base, held) = ring.promote().unwrap();
        assert_eq!(base, 5.0);
        // Me chunk 1 straddles 5 s and is trimmed to 15 s. Their starts are 0, 15, 35.
        let me: Vec<f32> = held
            .iter()
            .filter(|h| h.kind == TrackKind::Me)
            .map(|h| h.t0)
            .collect();
        assert_eq!(me, vec![0.0, 15.0, 35.0]);
        let (pcm, rate) = read_flac(&ring.path(TrackKind::Me, 1)).unwrap();
        assert_eq!(pcm.len() as u32 / rate, 15);
        assert!(ring.path(TrackKind::Them, 2).exists());
        assert!(!ring.path(TrackKind::Me, 4).exists());
    }
}
