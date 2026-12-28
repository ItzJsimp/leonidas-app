//! Microphone capture and encoding. Slice S3.

use crate::config::AudioConfig;
use crate::engine::{EncodedAudio, PcmSink, Recorder};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample, SampleFormat, SizedSample};
use flacenc::component::BitRepr;
use flacenc::error::Verify;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, TrySendError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub(crate) const OUTPUT_RATE: u32 = 16_000;
/// A power cut in the middle of a take loses at most this much audio.
const SPOOL_EVERY: Duration = Duration::from_secs(1);
/// A microphone that fails before this much audio gives an error, not a take.
const MIN_BROKEN_TAKE_MS: usize = 500;

#[derive(Default)]
struct Capture {
    samples: Vec<f32>,
    first_buffer_at: Option<Instant>,
    error: Option<String>,
    pcm_sink: Option<PcmSink>,
    resampler: Option<Resampler>,
}

/// v1.2 `GET /v1/devices` item. cpal has no stable device id, so the id is the name.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct InputDevice {
    pub id: String,
    pub name: String,
    pub default: bool,
}

impl InputDevice {
    pub fn new(name: &str, default: bool) -> Self {
        Self {
            id: name.into(),
            name: name.into(),
            default,
        }
    }
}

/// The input devices of the default host, with the system default marked.
pub fn input_devices() -> Result<Vec<InputDevice>, String> {
    let host = cpal::default_host();
    let name = |device: &cpal::Device| device.description().ok().map(|d| d.name().to_owned());
    let default = host.default_input_device().as_ref().and_then(name);
    let devices = host
        .input_devices()
        .map_err(|e| format!("Cannot list input devices: {e}"))?;
    Ok(devices
        .filter_map(|device| name(&device))
        .map(|n| InputDevice::new(&n, default.as_deref() == Some(n.as_str())))
        .collect())
}

pub struct CpalRecorder {
    host: cpal::Host,
    cfg: AudioConfig,
    stream: Option<cpal::Stream>,
    capture: Option<Arc<Mutex<Capture>>>,
    sample_rate: u32,
    first: Option<Instant>,
    /// Peak level since the HUD last read it, as `f32` bits.
    level: Arc<AtomicU32>,
    /// Optional non-blocking 16 kHz mono sink for live streaming STT.
    pcm_sink: Option<PcmSink>,
    /// Where the next recording is written while the user talks.
    spool_path: Option<PathBuf>,
    /// Drop the sender to end the spool thread.
    spool: Option<(Sender<()>, std::thread::JoinHandle<()>)>,
    #[cfg(test)]
    timings: Option<StartTimings>,
}

#[cfg(test)]
struct StartTimings {
    start: Instant,
    lookup: std::time::Duration,
    config: std::time::Duration,
    build: std::time::Duration,
    play_at: Instant,
    play: std::time::Duration,
}

impl CpalRecorder {
    pub fn new(cfg: &AudioConfig) -> Self {
        Self {
            host: cpal::default_host(),
            cfg: cfg.clone(),
            stream: None,
            capture: None,
            sample_rate: 0,
            first: None,
            level: Arc::default(),
            pcm_sink: None,
            spool_path: None,
            spool: None,
            #[cfg(test)]
            timings: None,
        }
    }

    /// v1.2: the device and length cap for the next recording.
    fn set_config(&mut self, cfg: &AudioConfig) {
        self.cfg = cfg.clone();
    }

    /// The live mic level for the HUD.
    pub fn level(&self) -> Arc<AtomicU32> {
        self.level.clone()
    }

    fn input_device(&self) -> Result<cpal::Device, String> {
        if let Some(name) = &self.cfg.device {
            self.host
                .input_devices()
                .map_err(|e| format!("Cannot list input devices: {e}"))?
                .find(|device| device.description().is_ok_and(|d| d.name() == name))
                .ok_or_else(|| format!("No input device named {name}"))
        } else {
            self.host
                .default_input_device()
                .ok_or_else(|| "No input device".into())
        }
    }
}

impl Recorder for CpalRecorder {
    fn configure(&mut self, cfg: &AudioConfig) {
        self.set_config(cfg);
    }

    fn set_pcm_sink(&mut self, sink: Option<PcmSink>) {
        self.pcm_sink = sink;
    }

    fn set_spool(&mut self, path: Option<PathBuf>) {
        self.spool_path = path;
    }

    fn start(&mut self) -> Result<(), String> {
        if self.stream.is_some() {
            return Err("Microphone is already recording".into());
        }
        self.first = None;
        #[cfg(test)]
        let start = Instant::now();
        let device = self.input_device()?;
        #[cfg(test)]
        let lookup_done = Instant::now();
        let supported = device
            .default_input_config()
            .map_err(|e| format!("Cannot read input configuration: {e}"))?;
        let config = supported.config();
        if config.channels == 0 || config.sample_rate == 0 {
            return Err("Invalid input configuration".into());
        }
        self.sample_rate = config.sample_rate;
        let limit = (self.sample_rate as usize)
            .checked_mul(self.cfg.max_record_seconds as usize)
            .ok_or("Recording limit is too large")?;
        let mut samples = Vec::new();
        samples
            .try_reserve_exact(limit.min(self.sample_rate as usize * 10))
            .map_err(|e| format!("Cannot allocate recording buffer: {e}"))?;
        let pcm_sink = self.pcm_sink.take();
        let resampler = pcm_sink
            .as_ref()
            .map(|_| Resampler::new(config.sample_rate));
        let capture = Arc::new(Mutex::new(Capture {
            samples,
            pcm_sink,
            resampler,
            ..Capture::default()
        }));
        #[cfg(test)]
        let build_at = Instant::now();
        let stream = match supported.sample_format() {
            SampleFormat::F32 => build_stream::<f32>(&device, config, &capture, limit, &self.level),
            SampleFormat::I16 => build_stream::<i16>(&device, config, &capture, limit, &self.level),
            SampleFormat::U16 => build_stream::<u16>(&device, config, &capture, limit, &self.level),
            format => return Err(format!("Unsupported input sample format: {format}")),
        }
        .map_err(|e| format!("Cannot open microphone: {e}"))?;
        #[cfg(test)]
        let play_at = Instant::now();
        stream
            .play()
            .map_err(|e| format!("Cannot start microphone: {e}"))?;
        #[cfg(test)]
        {
            self.timings = Some(StartTimings {
                start,
                lookup: lookup_done - start,
                config: build_at - lookup_done,
                build: play_at - build_at,
                play_at,
                play: play_at.elapsed(),
            });
        }
        if let Some(path) = self.spool_path.take() {
            let (stop, stopped) = std::sync::mpsc::channel();
            let (capture, rate) = (capture.clone(), self.sample_rate);
            // Without the thread the take still lives in memory, as before.
            self.spool = std::thread::Builder::new()
                .name("scribe-spool".into())
                .spawn(move || spool(&capture, rate, &path, &stopped, SPOOL_EVERY))
                .inspect_err(|e| eprintln!("spool: {e}"))
                .ok()
                .map(|thread| (stop, thread));
        }
        self.capture = Some(capture);
        self.stream = Some(stream);
        Ok(())
    }

    fn stop(&mut self) -> Result<EncodedAudio, String> {
        // Close the device before taking the lock or encoding the recording.
        drop(self.stream.take());
        // No join: the caller waits for the words, and this thread ends by itself.
        drop(self.spool.take());
        let capture = self.capture.take().ok_or("Microphone is not recording")?;
        let mut capture = capture.lock().map_err(|_| "Recording buffer lock failed")?;
        self.first = capture.first_buffer_at;
        if let Some(error) = capture.error.take() {
            // An unplugged microphone must not cost the words said before it.
            if capture.samples.len() * 1000 < self.sample_rate as usize * MIN_BROKEN_TAKE_MS {
                return Err(error);
            }
            eprintln!("{error}. Kept the audio before it.");
        }
        capture.pcm_sink = None;
        let samples = std::mem::take(&mut capture.samples);
        drop(capture);
        encode(&samples, self.sample_rate)
    }

    fn cancel(&mut self) {
        drop(self.stream.take());
        self.pcm_sink = None;
        if let Some((stop, thread)) = self.spool.take() {
            drop(stop);
            // The caller deletes the file next, so the last write must be over.
            let _ = thread.join();
        }
        self.capture = None;
        self.first = None;
    }

    fn first_buffer_at(&self) -> Option<Instant> {
        self.capture
            .as_ref()
            .and_then(|capture| capture.lock().ok()?.first_buffer_at)
            .or(self.first)
    }
}

/// A recorder with no device, for the CI latency bench: capture "starts" at once and
/// returns no audio, so the engine drops it without a speech-to-text call.
#[derive(Default)]
pub struct NullRecorder {
    first: Option<Instant>,
}

impl Recorder for NullRecorder {
    fn start(&mut self) -> Result<(), String> {
        self.first = Some(Instant::now());
        Ok(())
    }

    fn stop(&mut self) -> Result<EncodedAudio, String> {
        Ok(EncodedAudio {
            bytes: Vec::new(),
            mime: "audio/flac",
            file_name: "audio.flac",
            duration_ms: 0,
            pcm: Vec::new(),
        })
    }

    fn cancel(&mut self) {}

    fn first_buffer_at(&self) -> Option<Instant> {
        self.first
    }
}

fn build_stream<T>(
    device: &cpal::Device,
    config: cpal::StreamConfig,
    capture: &Arc<Mutex<Capture>>,
    limit: usize,
    level: &Arc<AtomicU32>,
) -> Result<cpal::Stream, cpal::Error>
where
    T: SizedSample,
    f32: FromSample<T>,
{
    let channels = usize::from(config.channels);
    let rate = config.sample_rate;
    let data = Arc::clone(capture);
    let errors = Arc::clone(capture);
    let level = Arc::clone(level);
    device.build_input_stream(
        config,
        move |input: &[T], _| {
            let arrived = Instant::now();
            let mut outbound: Option<(PcmSink, Vec<f32>)> = None;
            if let Ok(mut capture) = data.lock() {
                if input.len() >= channels {
                    capture.first_buffer_at.get_or_insert(arrived);
                    let remaining = limit.saturating_sub(capture.samples.len());
                    let start = capture.samples.len();
                    capture
                        .samples
                        .extend(mono_frames(input, channels).take(remaining));
                    let peak = capture.samples[start..]
                        .iter()
                        .fold(0.0f32, |m, v| m.max(v.abs()));
                    // Non-negative f32 bits order like the numbers, so fetch_max keeps the peak.
                    level.fetch_max(peak.to_bits(), Ordering::Relaxed);
                    if capture.pcm_sink.is_some() && start < capture.samples.len() {
                        let mut resampler = capture
                            .resampler
                            .take()
                            .unwrap_or_else(|| Resampler::new(rate));
                        let chunk = resampler.push(&capture.samples[start..]);
                        capture.resampler = Some(resampler);
                        if !chunk.is_empty() {
                            if let Some(sink) = capture.pcm_sink.as_ref() {
                                outbound = Some((sink.clone(), chunk));
                            }
                        }
                    }
                }
            }
            if let Some((sink, chunk)) = outbound {
                if let Err(TrySendError::Full(_)) = sink.tx.try_send(chunk) {
                    sink.dropped.fetch_add(1, Ordering::Relaxed);
                }
            }
        },
        move |error| {
            // A glitch or a default-device reroute keeps the stream alive: keep the recording.
            if matches!(
                error.kind(),
                cpal::ErrorKind::Xrun | cpal::ErrorKind::DeviceChanged
            ) {
                return;
            }
            if let Ok(mut capture) = errors.lock() {
                capture
                    .error
                    .get_or_insert_with(|| format!("Microphone input failed: {error}"));
            }
        },
        None,
    )
}

pub(crate) fn mono_frames<T: Sample>(input: &[T], channels: usize) -> impl Iterator<Item = f32> + '_
where
    f32: FromSample<T>,
{
    input
        .chunks_exact(channels)
        .map(move |frame| frame.iter().map(|&s| f32::from_sample(s)).sum::<f32>() / channels as f32)
}

/// Stateful 16 kHz mono resampler shared by live chunked streaming and batch encoding.
/// Preserves filter history and fractional sample phase across callbacks for every sample rate.
struct Resampler {
    rate: u32,
    carry: Vec<f32>,
    width: usize,
    ring: Vec<f32>,
    ring_pos: usize,
    ring_count: usize,
    ring_sum: f64,
    filtered: Vec<f32>,
    consumed_input: u64,
    output_index: u64,
    step: f64,
}

impl Resampler {
    fn new(rate: u32) -> Self {
        let width = if rate > 0 {
            rate.div_ceil(OUTPUT_RATE).max(1) as usize
        } else {
            1
        };
        Self {
            rate,
            carry: Vec::new(),
            width,
            ring: vec![0.0; width],
            ring_pos: 0,
            ring_count: 0,
            ring_sum: 0.0,
            filtered: Vec::new(),
            consumed_input: 0,
            output_index: 0,
            step: f64::from(rate) / f64::from(OUTPUT_RATE),
        }
    }

    fn push(&mut self, input: &[f32]) -> Vec<f32> {
        if self.rate == 0 || input.is_empty() {
            return Vec::new();
        }
        if self.rate == OUTPUT_RATE {
            return input.to_vec();
        }
        if self.rate > OUTPUT_RATE && self.rate.is_multiple_of(OUTPUT_RATE) {
            let factor = (self.rate / OUTPUT_RATE) as usize;
            self.carry.extend_from_slice(input);
            let full = (self.carry.len() / factor) * factor;
            let out: Vec<f32> = self.carry[..full]
                .chunks_exact(factor)
                .map(|c| c.iter().sum::<f32>() / factor as f32)
                .collect();
            self.carry.drain(..full);
            return out;
        }
        self.filtered.reserve(input.len());
        for &sample in input {
            if self.ring_count == self.width {
                self.ring_sum -= f64::from(self.ring[self.ring_pos]);
            } else {
                self.ring_count += 1;
            }
            self.ring[self.ring_pos] = sample;
            self.ring_sum += f64::from(sample);
            self.ring_pos = (self.ring_pos + 1) % self.width;
            self.filtered
                .push((self.ring_sum / self.ring_count as f64) as f32);
        }
        let mut out =
            Vec::with_capacity(((self.filtered.len() as f64 / self.step).ceil() as usize).max(1));
        loop {
            let abs_pos = self.output_index as f64 * self.step;
            let rel_pos = abs_pos - self.consumed_input as f64;
            let left = rel_pos as usize;
            if left + 1 >= self.filtered.len() {
                break;
            }
            let frac = (rel_pos - left as f64) as f32;
            let a = self.filtered[left];
            let b = self.filtered[left + 1];
            out.push(a + (b - a) * frac);
            self.output_index += 1;
        }
        let next_left =
            (self.output_index as f64 * self.step - self.consumed_input as f64).max(0.0) as usize;
        let consume = next_left.min(self.filtered.len());
        if consume > 0 {
            self.filtered.drain(..consume);
            self.consumed_input += consume as u64;
        }
        out
    }

    fn finish(&mut self) -> Vec<f32> {
        if self.rate == 0 || self.rate == OUTPUT_RATE {
            return Vec::new();
        }
        if self.rate > OUTPUT_RATE && self.rate.is_multiple_of(OUTPUT_RATE) {
            if self.carry.is_empty() {
                return Vec::new();
            }
            let mean = self.carry.iter().sum::<f32>() / self.carry.len() as f32;
            self.carry.clear();
            return vec![mean];
        }
        let mut out = Vec::new();
        loop {
            let rel_pos = self.output_index as f64 * self.step - self.consumed_input as f64;
            let left = rel_pos as usize;
            if left >= self.filtered.len() {
                break;
            }
            let right = (left + 1).min(self.filtered.len() - 1);
            let frac = (rel_pos - left as f64) as f32;
            out.push(self.filtered[left] + (self.filtered[right] - self.filtered[left]) * frac);
            self.output_index += 1;
        }
        self.filtered.clear();
        out
    }
}

fn resample(input: &[f32], rate: u32) -> Vec<f32> {
    if rate == 0 || input.is_empty() {
        return Vec::new();
    }
    let mut r = Resampler::new(rate);
    let mut out = r.push(input);
    out.extend(r.finish());
    out
}

/// Append the new samples of a live recording to `path`, so a crash or a power cut keeps them.
/// It reads the shared buffer on its own thread: the audio callback never waits for the disk.
fn spool(
    capture: &Mutex<Capture>,
    rate: u32,
    path: &Path,
    stopped: &Receiver<()>,
    every: Duration,
) {
    let mut resampler = Resampler::new(rate);
    let mut written = 0;
    let mut file: Option<std::fs::File> = None;
    while stopped.recv_timeout(every) == Err(RecvTimeoutError::Timeout) {
        let new = match capture.lock() {
            // `stop` empties the buffer.
            Ok(capture) => capture.samples.get(written..).unwrap_or_default().to_vec(),
            Err(_) => return,
        };
        if new.is_empty() {
            continue;
        }
        written += new.len();
        let bytes: Vec<u8> = resampler
            .push(&new)
            .into_iter()
            .flat_map(|s| to_i16(s).to_le_bytes())
            .collect();
        let saved = (|| {
            if file.is_none() {
                if let Some(dir) = path.parent() {
                    std::fs::create_dir_all(dir)?;
                }
                file = Some(std::fs::File::create(path)?);
            }
            let Some(file) = file.as_mut() else {
                return Ok(());
            };
            file.write_all(&bytes)?;
            file.sync_data()
        })();
        if let Err(e) = saved {
            // A full disk: the take goes on in memory.
            eprintln!("spool: {e}");
            return;
        }
    }
}

/// The samples of a spool file. A torn last sample is dropped.
pub(crate) fn pcm_from_le_bytes(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(2)
        .map(|b| f32::from(i16::from_le_bytes([b[0], b[1]])) / 32768.0)
        .collect()
}

/// The samples of a take that `encode` wrote: 16 kHz, mono, 16 bit.
pub(crate) fn decode_flac(bytes: &[u8]) -> Result<Vec<f32>, String> {
    let mut reader = claxon::FlacReader::new(bytes).map_err(|e| e.to_string())?;
    let info = reader.streaminfo();
    if (info.sample_rate, info.channels, info.bits_per_sample) != (OUTPUT_RATE, 1, 16) {
        return Err("Not a dictation recording".into());
    }
    reader
        .samples()
        .map(|s| s.map(|v| v as f32 / 32768.0).map_err(|e| e.to_string()))
        .collect()
}

/// True when at least half a second is as loud as a voice. It tells "no words came back" from
/// a key press by accident in a quiet room.
pub(crate) fn has_speech(pcm: &[f32]) -> bool {
    const FRAME: usize = OUTPUT_RATE as usize / 10;
    let loud = pcm.chunks_exact(FRAME).filter(|frame| {
        let power = frame.iter().map(|s| s * s).sum::<f32>() / FRAME as f32;
        power.sqrt() > 0.01
    });
    loud.count() >= 5
}

fn to_i16(sample: f32) -> i16 {
    (sample.clamp(-1.0, 1.0) * 32768.0).round() as i16
}

pub(crate) fn encode(input: &[f32], rate: u32) -> Result<EncodedAudio, String> {
    if rate == 0 {
        return Err("Invalid input sample rate".into());
    }
    let duration_ms = input.len() as u64 * 1000 / u64::from(rate);
    let pcm = resample(input, rate);
    let samples: Vec<i32> = pcm.iter().map(|&s| i32::from(to_i16(s))).collect();
    let config = flacenc::config::Encoder::default()
        .into_verified()
        .map_err(|_| "Invalid FLAC encoder configuration")?;
    let source = flacenc::source::MemSource::from_samples(&samples, 1, 16, OUTPUT_RATE as usize);
    let stream = flacenc::encode_with_fixed_block_size(&config, source, config.block_size)
        .map_err(|e| format!("Cannot encode recording: {e}"))?;
    let mut sink = flacenc::bitsink::ByteSink::new();
    stream
        .write(&mut sink)
        .map_err(|e| format!("Cannot write recording: {e}"))?;
    Ok(EncodedAudio {
        bytes: sink.into_inner(),
        mime: "audio/flac",
        file_name: "audio.flac",
        duration_ms,
        pcm,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(rate: u32) -> Vec<f32> {
        (0..rate)
            .map(|i| (std::f32::consts::TAU * 440.0 * i as f32 / rate as f32).sin() * 0.5)
            .collect()
    }

    #[test]
    fn resampling_preserves_length_and_frequency() {
        for rate in [48_000, 32_000, 44_100] {
            let output = resample(&sine(rate), rate);
            assert!(output.len().abs_diff(16_000) <= 1);
            let crossings = output
                .windows(2)
                .filter(|w| w[0] <= 0.0 && w[1] > 0.0)
                .count();
            assert!(crossings.abs_diff(440) <= 1, "{rate}: {crossings}");
        }
    }

    #[test]
    fn stereo_mixdown_averages_channels() {
        let mono: Vec<f32> = mono_frames(&[0.5f32, -0.5, 1.0, 0.0], 2).collect();
        assert_eq!(mono, vec![0.0, 0.5]);
        let from_i16: Vec<f32> = mono_frames(&[i16::MAX, i16::MAX], 2).collect();
        assert!((from_i16[0] - 1.0).abs() < 1e-3);
    }

    #[test]
    fn i16_conversion_clips() {
        assert_eq!(to_i16(2.0), i16::MAX);
        assert_eq!(to_i16(-2.0), i16::MIN);
        assert_eq!(to_i16(0.0), 0);
    }

    #[test]
    fn flac_header_is_16k_mono_and_duration_is_right() {
        let audio = encode(&sine(48_000), 48_000).unwrap();
        assert_eq!(
            (audio.mime, audio.file_name, audio.duration_ms),
            ("audio/flac", "audio.flac", 1000)
        );
        let b = &audio.bytes;
        assert_eq!(&b[..4], b"fLaC");
        // STREAMINFO starts at byte 8: sample rate is 20 bits at offset 18, then 3 bits channels - 1.
        let rate = (u32::from(b[18]) << 12) | (u32::from(b[19]) << 4) | (u32::from(b[20]) >> 4);
        let channels = ((b[20] >> 1) & 0x7) + 1;
        assert_eq!((rate, channels), (16_000, 1));
        assert!(
            b.len() < 32_000,
            "FLAC should beat raw 16-bit PCM: {}",
            b.len()
        );
    }

    #[test]
    fn a_live_recording_is_on_disk_before_it_stops() {
        let dir = std::env::temp_dir().join(format!("scribe-spool-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("1.part");
        let capture = Arc::new(Mutex::new(Capture::default()));
        let (stop, stopped) = std::sync::mpsc::channel();
        let thread = {
            let (capture, path) = (capture.clone(), path.clone());
            std::thread::spawn(move || {
                spool(&capture, 48_000, &path, &stopped, Duration::from_millis(10))
            })
        };
        let size = |want: u64| {
            let end = Instant::now() + Duration::from_secs(5);
            loop {
                let len = std::fs::metadata(&path).map_or(0, |m| m.len());
                if len >= want || Instant::now() > end {
                    return len;
                }
                std::thread::sleep(Duration::from_millis(5));
            }
        };
        let tone = sine(48_000);
        capture.lock().unwrap().samples.extend(&tone);
        assert_eq!(
            size(32_000),
            32_000,
            "one second is safe while the mic is open"
        );
        capture.lock().unwrap().samples.extend(&tone);
        assert_eq!(size(64_000), 64_000);
        // `stop` takes the samples away. The file keeps what it has.
        capture.lock().unwrap().samples = Vec::new();
        drop(stop);
        thread.join().unwrap();
        let pcm = pcm_from_le_bytes(&std::fs::read(&path).unwrap());
        let whole = resample(&[tone.clone(), tone].concat(), 48_000);
        assert_eq!(pcm.len(), whole.len());
        assert!(pcm.iter().zip(&whole).all(|(a, b)| (a - b).abs() < 1e-3));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn flac_round_trip_gives_the_samples_back() {
        let audio = encode(&sine(48_000), 48_000).unwrap();
        let pcm = decode_flac(&audio.bytes).unwrap();
        assert_eq!(pcm.len(), audio.pcm.len());
        assert!(pcm
            .iter()
            .zip(&audio.pcm)
            .all(|(a, b)| (a - b).abs() < 1e-3));
        assert!(decode_flac(b"not flac").is_err());
    }

    #[test]
    fn a_voice_is_speech_and_a_quiet_room_is_not() {
        assert!(has_speech(&sine(16_000)));
        let hiss: Vec<f32> = sine(16_000).iter().map(|s| s * 0.01).collect();
        assert!(!has_speech(&hiss));
        assert!(!has_speech(&[]));
    }

    #[test]
    fn empty_and_zero_rate_inputs_do_not_panic() {
        assert_eq!(encode(&[], 48_000).unwrap().duration_ms, 0);
        assert!(encode(&[0.0], 0).is_err());
    }

    /// Run by hand: `cargo test real_mic -- --ignored --nocapture`.
    #[test]
    #[ignore = "Uses the real default microphone"]
    fn real_mic_timings() {
        let mut rec = CpalRecorder::new(&AudioConfig::default());
        for round in ["cold", "warm"] {
            rec.start().unwrap();
            std::thread::sleep(std::time::Duration::from_millis(1000));
            let t = rec.timings.take().unwrap();
            let first = rec.first_buffer_at().expect("first buffer");
            let enc_at = Instant::now();
            let audio = rec.stop().unwrap();
            println!(
                "{round}: lookup {:?} config {:?} build {:?} play {:?} play->first {:?} start->first {:?} | encode {:?}, {} bytes for {} ms",
                t.lookup,
                t.config,
                t.build,
                t.play,
                first - t.play_at,
                first - t.start,
                enc_at.elapsed(),
                audio.bytes.len(),
                audio.duration_ms
            );
        }
    }

    #[test]
    fn chunked_resample_matches_monolithic_across_rates() {
        for (rate, chunk_size) in [(48_000, 480), (32_000, 320), (44_100, 448), (96_000, 960)] {
            let input = sine(rate);
            let mono = resample(&input, rate);
            let mut resampler = Resampler::new(rate);
            let mut chunked = Vec::new();
            for part in input.chunks(chunk_size) {
                chunked.extend(resampler.push(part));
            }
            chunked.extend(resampler.finish());
            assert_eq!(chunked.len(), mono.len(), "rate {rate} length drifted");
            let max_err = chunked
                .iter()
                .zip(mono.iter())
                .map(|(a, b)| (a - b).abs())
                .fold(0.0f32, f32::max);
            assert!(max_err < 1e-4, "rate {rate} max_err={max_err}");
        }
    }
}
