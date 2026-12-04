//! Where the user dragged the pills. Saved as offsets from each pill's default spot, in 96-dpi
//! pixels, so the spot survives a change of monitor scale. A pill never leaves the work area.

use serde::{Deserialize, Serialize};
use std::path::Path;

pub const FILE: &str = "hud-position.json";

/// An offset from the default spot (right and down are positive).
pub type Offset = (i32, i32);

#[derive(Debug, Default, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Offsets {
    pub meeting: Offset,
    pub dictation: Offset,
}

impl Offsets {
    pub fn load(dir: &Path) -> Self {
        std::fs::read_to_string(dir.join(FILE))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, dir: &Path) {
        let _ = std::fs::create_dir_all(dir);
        if let Ok(text) = serde_json::to_string(self) {
            let _ = std::fs::write(dir.join(FILE), text);
        }
    }

    pub fn get(&self, meeting: bool) -> Offset {
        if meeting {
            self.meeting
        } else {
            self.dictation
        }
    }

    pub fn set(&mut self, meeting: bool, offset: Offset) {
        if meeting {
            self.meeting = offset;
        } else {
            self.dictation = offset;
        }
    }
}

/// Keep a `w` by `h` box inside `work` (left, top, right, bottom).
pub fn clamp(x: i32, y: i32, w: i32, h: i32, work: (i32, i32, i32, i32)) -> (i32, i32) {
    let (left, top, right, bottom) = work;
    (
        x.clamp(left, (right - w).max(left)),
        y.clamp(top, (bottom - h).max(top)),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pill_stays_inside_the_work_area() {
        let work = (0, 0, 1920, 1040);
        assert_eq!(clamp(-50, -9, 300, 40, work), (0, 0));
        assert_eq!(clamp(1800, 1030, 300, 40, work), (1620, 1000));
        assert_eq!(clamp(600, 300, 300, 40, work), (600, 300));
    }

    #[test]
    fn offsets_round_trip_and_a_bad_file_gives_the_default() {
        let dir = std::env::temp_dir().join("hud-position-test");
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(Offsets::load(&dir), Offsets::default());
        let mut offsets = Offsets::default();
        offsets.set(true, (40, 120));
        offsets.save(&dir);
        assert_eq!(Offsets::load(&dir).get(true), (40, 120));
        assert_eq!(Offsets::load(&dir).get(false), (0, 0));
        std::fs::write(dir.join(FILE), "nope").unwrap();
        assert_eq!(Offsets::load(&dir), Offsets::default());
    }
}
