//! Live streaming speech-to-text for composer Dictation preview.
//!
//! - Primary (cloud, non-private): Deepgram WebSocket (`/v1/listen`) streaming 16 kHz mono PCM16
//!   with `interim_results=true&smart_format=true&punctuate=true&endpointing=300` and merged
//!   dictionary + composer context `keyterm` hints.
//! - Fallback (private mode, offline, or no Deepgram key): sliding-window local `whisper.cpp`
//!   chunks when the local model is ready.
//! - Every live partial passes through `Dictionary::apply` (<1 ms local, zero LLM calls).
//! - On any WebSocket failure or mid-take drop, `finish()` returns `None` so the engine finishes
//!   cleanly from the full audio kept in RAM through the batch transcriber.

use crate::backup::{query_value, ProviderKey};
use crate::config::BackupConfig;
use crate::contract::SttEngine;
use crate::engine::Transcription;
use crate::local_stt::{LocalModel, ModelStatus};
use crate::polish::SharedDictionary;
use crate::ws::{WsClient, WsError, WsMessage};
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, TryRecvError};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// Deepgram caps keyterms near 500 tokens (~50 entries).
const MAX_KEYTERMS: usize = 50;
/// Connect handshake timeout. Short so a dead network fails fast into batch fallback.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(4);
/// Send KeepAlive if no audio frame went out for 8 s (Deepgram closes after 10 s idle).
const KEEP_ALIVE_AFTER: Duration = Duration::from_secs(8);
/// Wait at most 1.5 s after `CloseStream` for final results before promoting / falling back.
const CLOSE_NO_DATA_TIMEOUT: Duration = Duration::from_millis(1500);
/// 40 ms of 16 kHz mono audio = 640 samples = 1,280 PCM16 bytes (Deepgram low-latency sweet spot).
const PCM_FRAME_SAMPLES: usize = 640;
/// Flush partial tail audio if no new mic callback arrived within 40 ms.
const PARTIAL_FLUSH_AFTER: Duration = Duration::from_millis(40);
/// Sliding-window cap for local whisper preview: 25 s at 16 kHz.
const LOCAL_WINDOW_SAMPLES: usize = 16_000 * 25;
/// Minimum new audio before running another local whisper preview pass (~0.5 s).
const LOCAL_MIN_NEW_SAMPLES: usize = 8_000;
/// Minimum cadence between local whisper preview passes.
const LOCAL_CADENCE: Duration = Duration::from_millis(1200);

pub struct LiveStart {
    pub private: bool,
    pub keyterms: Vec<String>,
    pub dropped: Arc<AtomicUsize>,
    pub on_partial: Box<dyn Fn(String) + Send + Sync>,
}

pub trait LiveSession: Send {
    /// Flush remaining audio and close the stream. Returning `Some(t)` uses the finalized
    /// streaming transcript; returning `None` falls back to batch transcription on full RAM audio.
    fn finish(self: Box<Self>) -> Option<Transcription>;
    /// Abort immediately (user cancelled or take was below minimum length).
    fn cancel(self: Box<Self>);
}

pub trait LiveStreamer: Send + Sync {
    fn start(&self, rx: Receiver<Vec<f32>>, opts: LiveStart) -> Option<Box<dyn LiveSession>>;
}

/// Converts a Deepgram HTTP base URL (`https://api.deepgram.com/v1`) into its WS URL.
fn ws_listen_url(cfg: &BackupConfig, dictionary: &SharedDictionary, extra: &[String]) -> String {
    let base = cfg.deepgram_base_url.trim_end_matches('/');
    let ws_base = if let Some(rest) = base.strip_prefix("https://") {
        format!("wss://{rest}")
    } else if let Some(rest) = base.strip_prefix("http://") {
        format!("ws://{rest}")
    } else {
        base.to_owned()
    };
    let mut url = format!(
        "{ws_base}/listen?model={}&encoding=linear16&sample_rate=16000&channels=1&interim_results=true&smart_format=true&no_delay=true&punctuate=true&endpointing=300",
        query_value(&cfg.deepgram_model)
    );
    let mut seen: HashSet<String> = HashSet::new();
    let mut added = 0usize;
    let dict = dictionary.current();
    // Dictionary vocabulary goes first (matching batch DeepgramSpeech) so custom words are never
    // crowded out by composer context keyterms (project, git branch, @-files).
    for term in dict.terms().chain(extra.iter().map(String::as_str)) {
        let trimmed = term.trim();
        if trimmed.is_empty() || trimmed.len() > 80 {
            continue;
        }
        if seen.insert(trimmed.to_ascii_lowercase()) {
            url.push_str("&keyterm=");
            url.push_str(&query_value(trimmed));
            added += 1;
            if added >= MAX_KEYTERMS {
                break;
            }
        }
    }
    url
}

fn samples_to_pcm16_le(samples: &[f32], out: &mut Vec<u8>) {
    out.reserve(samples.len() * 2);
    for &s in samples {
        let v = (s.clamp(-1.0, 1.0) * 32768.0).round() as i16;
        out.extend_from_slice(&v.to_le_bytes());
    }
}

fn join_segments(committed: &[String], interim: &str) -> String {
    let mut out = String::new();
    for seg in committed {
        let t = seg.trim();
        if t.is_empty() {
            continue;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(t);
    }
    let tail = interim.trim();
    if !tail.is_empty() {
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(tail);
    }
    out
}

// ---------------------------------------------------------------------------------------------
// Deepgram live WebSocket streamer
// ---------------------------------------------------------------------------------------------

pub struct DeepgramLiveStreamer {
    cfg: BackupConfig,
    key: ProviderKey,
    dictionary: Arc<SharedDictionary>,
    close_timeout: Duration,
}

impl DeepgramLiveStreamer {
    pub fn new(cfg: &BackupConfig, key: ProviderKey, dictionary: Arc<SharedDictionary>) -> Self {
        Self {
            cfg: cfg.clone(),
            key,
            dictionary,
            close_timeout: CLOSE_NO_DATA_TIMEOUT,
        }
    }

    #[cfg(test)]
    fn with_close_timeout(mut self, timeout: Duration) -> Self {
        self.close_timeout = timeout;
        self
    }

    fn enabled(&self) -> bool {
        self.cfg
            .speech
            .iter()
            .any(|p| p.eq_ignore_ascii_case("deepgram"))
    }
}

struct DeepgramLiveSession {
    cancelled: Arc<AtomicBool>,
    handle: Option<JoinHandle<Option<Transcription>>>,
}

impl LiveSession for DeepgramLiveSession {
    fn finish(mut self: Box<Self>) -> Option<Transcription> {
        self.handle.take().and_then(|h| h.join().ok()).flatten()
    }

    fn cancel(mut self: Box<Self>) {
        self.cancelled.store(true, Ordering::Release);
        // Do not block the caller waiting on network teardown; worker exits promptly on next poll.
        let _ = self.handle.take();
    }
}

impl LiveStreamer for DeepgramLiveStreamer {
    fn start(&self, rx: Receiver<Vec<f32>>, opts: LiveStart) -> Option<Box<dyn LiveSession>> {
        if opts.private || !self.enabled() {
            return None;
        }
        let key = self.key.get()?;
        let url = ws_listen_url(&self.cfg, &self.dictionary, &opts.keyterms);
        let model = self.cfg.deepgram_model.clone();
        let dictionary = self.dictionary.clone();
        let cancelled = Arc::new(AtomicBool::new(false));
        let worker_cancelled = cancelled.clone();
        let close_timeout = self.close_timeout;
        let dropped = opts.dropped;
        let on_partial = opts.on_partial;

        let handle = std::thread::Builder::new()
            .name("scribe-live-dg".into())
            .spawn(move || {
                run_deepgram_session(
                    rx,
                    &url,
                    &key,
                    &model,
                    &dictionary,
                    &worker_cancelled,
                    &dropped,
                    close_timeout,
                    &*on_partial,
                )
            })
            .ok()?;

        Some(Box::new(DeepgramLiveSession {
            cancelled,
            handle: Some(handle),
        }))
    }
}

#[allow(clippy::too_many_arguments)]
fn run_deepgram_session(
    rx: Receiver<Vec<f32>>,
    url: &str,
    key: &str,
    model: &str,
    dictionary: &SharedDictionary,
    cancelled: &AtomicBool,
    dropped: &AtomicUsize,
    close_timeout: Duration,
    on_partial: &(dyn Fn(String) + Send + Sync),
) -> Option<Transcription> {
    let auth = format!("Token {key}");
    let mut ws =
        WsClient::connect(url, &[("Authorization", auth.as_str())], CONNECT_TIMEOUT).ok()?;
    let _ = ws.set_write_timeout(Some(Duration::from_secs(3)));
    // Non-blocking socket prevents Windows 15.6 ms timer stalls on read_message() from starving
    // 10 ms WASAPI audio ingestion.
    let nonblocking = ws.set_nonblocking(true).is_ok();
    if !nonblocking {
        let _ = ws.set_read_timeout(Some(Duration::from_millis(5)));
    }

    let mut committed: Vec<String> = Vec::new();
    let mut interim = String::new();
    let mut last_emitted = String::new();
    let mut pcm_buf: Vec<u8> = Vec::with_capacity(PCM_FRAME_SAMPLES * 4);
    let mut last_sent = Instant::now();
    let mut stream_open = true;
    let mut ws_healthy = true;
    let frame_bytes = PCM_FRAME_SAMPLES * 2;

    let process_incoming = |ws: &mut WsClient,
                            committed: &mut Vec<String>,
                            interim: &mut String,
                            last_emitted: &mut String,
                            ws_healthy: &mut bool|
     -> bool {
        for _ in 0..64 {
            match ws.read_message() {
                Ok(Some(WsMessage::Text(txt))) => {
                    if let Some((transcript, is_final)) = parse_deepgram_result(&txt) {
                        if is_final {
                            if !transcript.is_empty() {
                                committed.push(transcript);
                            }
                            interim.clear();
                        } else {
                            *interim = transcript;
                        }
                        let combined = join_segments(committed, interim);
                        let refined = dictionary.current().apply(&combined);
                        if refined != *last_emitted
                            && (!refined.is_empty() || !last_emitted.is_empty())
                        {
                            *last_emitted = refined.clone();
                            if !cancelled.load(Ordering::Acquire) {
                                on_partial(refined);
                            }
                        }
                    }
                }
                Ok(Some(WsMessage::Binary(_))) => {}
                Ok(None) => return false,
                Err(WsError::Timeout) => break,
                Err(_) => {
                    *ws_healthy = false;
                    return false;
                }
            }
        }
        true
    };

    while stream_open && ws_healthy && !cancelled.load(Ordering::Acquire) {
        match rx.recv_timeout(Duration::from_millis(10)) {
            Ok(first_chunk) => {
                samples_to_pcm16_le(&first_chunk, &mut pcm_buf);
                loop {
                    match rx.try_recv() {
                        Ok(chunk) => samples_to_pcm16_le(&chunk, &mut pcm_buf),
                        Err(TryRecvError::Empty) => break,
                        Err(TryRecvError::Disconnected) => {
                            stream_open = false;
                            break;
                        }
                    }
                }
                while pcm_buf.len() >= frame_bytes {
                    let frame: Vec<u8> = pcm_buf.drain(..frame_bytes).collect();
                    if ws.send_binary(&frame).is_err() {
                        ws_healthy = false;
                        break;
                    }
                    last_sent = Instant::now();
                }
            }
            Err(RecvTimeoutError::Timeout) => {
                if !pcm_buf.is_empty() && last_sent.elapsed() >= PARTIAL_FLUSH_AFTER {
                    let frame = std::mem::take(&mut pcm_buf);
                    if ws.send_binary(&frame).is_err() {
                        ws_healthy = false;
                    } else {
                        last_sent = Instant::now();
                    }
                } else if pcm_buf.is_empty() && last_sent.elapsed() >= KEEP_ALIVE_AFTER {
                    if ws.send_text(r#"{"type":"KeepAlive"}"#).is_err() {
                        ws_healthy = false;
                    } else {
                        last_sent = Instant::now();
                    }
                }
            }
            Err(RecvTimeoutError::Disconnected) => {
                stream_open = false;
            }
        }
        if ws_healthy
            && !process_incoming(
                &mut ws,
                &mut committed,
                &mut interim,
                &mut last_emitted,
                &mut ws_healthy,
            )
        {
            if stream_open {
                ws_healthy = false;
            }
            break;
        }
    }

    if cancelled.load(Ordering::Acquire) {
        let _ = ws.send_close();
        return None;
    }

    // Never promote a transcript if any audio callback was dropped or the socket errored:
    // hand back to lossless full-RAM batch STT so accuracy cannot silently degrade.
    if !ws_healthy || dropped.load(Ordering::Acquire) > 0 {
        let _ = ws.send_close();
        return None;
    }

    if !pcm_buf.is_empty() && ws.send_binary(&pcm_buf).is_err() {
        return None;
    }
    if ws.send_text(r#"{"type":"CloseStream"}"#).is_err() {
        return None;
    }

    let mut finalized = false;
    let deadline = Instant::now() + close_timeout;
    while Instant::now() < deadline && !cancelled.load(Ordering::Acquire) {
        match ws.read_message() {
            Ok(Some(WsMessage::Text(txt))) => {
                if let Some((transcript, is_final)) = parse_deepgram_result(&txt) {
                    if is_final {
                        if !transcript.is_empty() {
                            committed.push(transcript);
                        }
                        interim.clear();
                    } else {
                        interim = transcript;
                    }
                } else if is_deepgram_metadata(&txt) {
                    finalized = true;
                    break;
                }
            }
            Ok(Some(WsMessage::Binary(_))) => {}
            Ok(None) => break,
            Err(WsError::Timeout) => {
                if nonblocking {
                    std::thread::sleep(Duration::from_millis(5));
                }
            }
            Err(_) => {
                return None;
            }
        }
    }
    let _ = ws.send_close();
    // Only trust the streamed transcript once Deepgram confirms finalization with Metadata;
    // on close timeout or premature EOF, fall back to lossless batch STT on the full recording.
    if !finalized {
        return None;
    }

    let final_raw = join_segments(&committed, &interim);
    if final_raw.trim().is_empty() {
        return None;
    }
    Some(Transcription {
        text: final_raw,
        engine: SttEngine::Groq,
        private: false,
        source: format!("deepgram/{model}"),
    })
}

fn parse_deepgram_result(json_text: &str) -> Option<(String, bool)> {
    let val: serde_json::Value = serde_json::from_str(json_text).ok()?;
    if val.get("type").and_then(|v| v.as_str()) != Some("Results") {
        return None;
    }
    let transcript = val["channel"]["alternatives"][0]["transcript"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .to_owned();
    let is_final = val["is_final"].as_bool().unwrap_or(false)
        || val["speech_final"].as_bool().unwrap_or(false);
    Some((transcript, is_final))
}

fn is_deepgram_metadata(json_text: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(json_text)
        .ok()
        .and_then(|v| v.get("type").and_then(|t| t.as_str()).map(str::to_owned))
        .is_some_and(|t| t == "Metadata")
}

// ---------------------------------------------------------------------------------------------
// Local whisper.cpp sliding-window preview streamer (Private Mode / offline / no Deepgram key)
// ---------------------------------------------------------------------------------------------

pub struct LocalChunkStreamer {
    local: Arc<dyn LocalModel>,
    dictionary: Arc<SharedDictionary>,
    cadence: Duration,
    min_new_samples: usize,
}

impl LocalChunkStreamer {
    pub fn new(local: Arc<dyn LocalModel>, dictionary: Arc<SharedDictionary>) -> Self {
        Self {
            local,
            dictionary,
            cadence: LOCAL_CADENCE,
            min_new_samples: LOCAL_MIN_NEW_SAMPLES,
        }
    }

    #[cfg(test)]
    fn with_timing(mut self, cadence: Duration, min_new_samples: usize) -> Self {
        self.cadence = cadence;
        self.min_new_samples = min_new_samples;
        self
    }
}

struct LocalChunkSession {
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl LiveSession for LocalChunkSession {
    fn finish(mut self: Box<Self>) -> Option<Transcription> {
        self.stop.store(true, Ordering::Release);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
        // Always hand back to the engine's authoritative full-take local decode so long takes
        // (>25 s window) never lose words.
        None
    }

    fn cancel(mut self: Box<Self>) {
        self.stop.store(true, Ordering::Release);
        let _ = self.handle.take();
    }
}

impl LiveStreamer for LocalChunkStreamer {
    fn start(&self, rx: Receiver<Vec<f32>>, opts: LiveStart) -> Option<Box<dyn LiveSession>> {
        if self.local.status() != ModelStatus::Ready {
            return None;
        }
        let local = self.local.clone();
        let dictionary = self.dictionary.clone();
        let stop = Arc::new(AtomicBool::new(false));
        let worker_stop = stop.clone();
        let cadence = self.cadence;
        let min_new = self.min_new_samples;
        let on_partial = opts.on_partial;

        let handle = std::thread::Builder::new()
            .name("scribe-live-local".into())
            .spawn(move || {
                let mut window: Vec<f32> = Vec::new();
                let mut new_samples = 0usize;
                let mut last_run = Instant::now() - cadence;
                let mut last_emitted = String::new();
                while !worker_stop.load(Ordering::Acquire) {
                    match rx.recv_timeout(Duration::from_millis(50)) {
                        Ok(first) => {
                            new_samples += first.len();
                            window.extend_from_slice(&first);
                            let mut disconnected = false;
                            loop {
                                match rx.try_recv() {
                                    Ok(chunk) => {
                                        new_samples += chunk.len();
                                        window.extend_from_slice(&chunk);
                                    }
                                    Err(TryRecvError::Empty) => break,
                                    Err(TryRecvError::Disconnected) => {
                                        disconnected = true;
                                        break;
                                    }
                                }
                            }
                            if window.len() > LOCAL_WINDOW_SAMPLES {
                                let drop_n = window.len() - LOCAL_WINDOW_SAMPLES;
                                window.drain(..drop_n);
                            }
                            if disconnected {
                                break;
                            }
                        }
                        Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                    if new_samples >= min_new && last_run.elapsed() >= cadence {
                        new_samples = 0;
                        last_run = Instant::now();
                        if let Ok(raw) = local.transcribe(&window) {
                            let refined = dictionary.current().apply(raw.trim());
                            if !refined.is_empty()
                                && refined != last_emitted
                                && !worker_stop.load(Ordering::Acquire)
                            {
                                last_emitted = refined.clone();
                                (on_partial)(refined);
                            }
                        }
                    }
                }
            })
            .ok()?;

        Some(Box::new(LocalChunkSession {
            stop,
            handle: Some(handle),
        }))
    }
}

// ---------------------------------------------------------------------------------------------
// Composite: Deepgram WS first (when non-private & configured), else local sliding window
// ---------------------------------------------------------------------------------------------

pub struct CompositeLiveStreamer {
    deepgram: DeepgramLiveStreamer,
    local: LocalChunkStreamer,
}

impl CompositeLiveStreamer {
    pub fn new(deepgram: DeepgramLiveStreamer, local: LocalChunkStreamer) -> Self {
        Self { deepgram, local }
    }
}

impl LiveStreamer for CompositeLiveStreamer {
    fn start(&self, rx: Receiver<Vec<f32>>, opts: LiveStart) -> Option<Box<dyn LiveSession>> {
        if !opts.private && self.deepgram.enabled() && self.deepgram.key.get().is_some() {
            return self.deepgram.start(rx, opts);
        }
        self.local.start(rx, opts)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contract::{DictionaryBody, Replacement};
    use crate::credentials::{KeyStore, MemoryKeyStore};
    use crate::ws::test_helpers::{accept_test_ws, read_client_frame, write_server_frame};
    use std::net::TcpListener;
    use std::sync::mpsc;
    use std::sync::Mutex;

    fn test_dict() -> Arc<SharedDictionary> {
        let dir = std::env::temp_dir().join(format!(
            "scribe-stream-dict-{}-{}",
            std::process::id(),
            crate::contract::unix_ms_now()
        ));
        let dict = Arc::new(SharedDictionary::new(dir.join("dictionary.json")));
        dict.save(&DictionaryBody {
            replacements: vec![Replacement {
                wrong: "clawed code".into(),
                correct: "Claude Code".into(),
            }],
            vocabulary: vec!["Leonidas".into()],
        })
        .unwrap();
        dict
    }

    fn test_key(val: &str) -> ProviderKey {
        let store = Arc::new(MemoryKeyStore::default());
        store.set(val).unwrap();
        ProviderKey::new("SCRIBE_TEST_UNSET_DG_KEY", Some(store))
    }

    #[test]
    fn deepgram_ws_streams_partials_applies_dictionary_and_finalizes() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut s, req) = accept_test_ws(&listener);
            assert!(req.contains("encoding=linear16"));
            assert!(req.contains("sample_rate=16000"));
            assert!(req.contains("interim_results=true"));
            assert!(req.contains("smart_format=true"));
            assert!(req.contains("punctuate=true"));
            assert!(req.contains("endpointing=300"));
            assert!(req.contains("keyterm=leonidas-app"));
            assert!(req.contains("keyterm=Leonidas"));
            assert!(req.contains("Authorization: Token dg_test_key"));

            // Receive at least one binary PCM16 frame.
            let (op, bin) = read_client_frame(&mut s).unwrap();
            assert_eq!(op, 0x2);
            assert!(!bin.is_empty());

            // Send interim with dictionary misspelling, then final + second interim.
            write_server_frame(
                &mut s,
                0x1,
                br#"{"type":"Results","is_final":false,"channel":{"alternatives":[{"transcript":"hello clawed code"}]}}"#,
            );
            write_server_frame(
                &mut s,
                0x1,
                br#"{"type":"Results","is_final":true,"channel":{"alternatives":[{"transcript":"hello clawed code"}]}}"#,
            );

            // Drain until CloseStream text frame.
            loop {
                let Some((op, payload)) = read_client_frame(&mut s) else {
                    panic!("expected CloseStream before EOF");
                };
                if op == 0x1 {
                    assert_eq!(payload, br#"{"type":"CloseStream"}"#);
                    break;
                }
            }
            write_server_frame(
                &mut s,
                0x1,
                br#"{"type":"Results","is_final":true,"channel":{"alternatives":[{"transcript":"world."}]}}"#,
            );
            write_server_frame(&mut s, 0x1, br#"{"type":"Metadata"}"#);
        });

        let cfg = BackupConfig {
            deepgram_base_url: format!("http://127.0.0.1:{port}/v1"),
            deepgram_model: "nova-3".into(),
            ..Default::default()
        };
        let streamer = DeepgramLiveStreamer::new(&cfg, test_key("dg_test_key"), test_dict())
            .with_close_timeout(Duration::from_secs(2));

        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(16);
        let partials: Arc<Mutex<Vec<String>>> = Arc::default();
        let partials_cb = partials.clone();
        let session = streamer
            .start(
                rx,
                LiveStart {
                    dropped: Arc::default(),
                    private: false,
                    keyterms: vec!["leonidas-app".into()],
                    on_partial: Box::new(move |t| partials_cb.lock().unwrap().push(t)),
                },
            )
            .expect("session started");

        tx.send(vec![0.1f32; 2_000]).unwrap();
        // Wait for live partial to arrive before closing.
        let deadline = Instant::now() + Duration::from_secs(2);
        while partials.lock().unwrap().is_empty() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(15));
        }
        assert_eq!(partials.lock().unwrap().as_slice(), ["hello Claude Code"]);

        drop(tx);
        let finalized = session.finish().expect("finalized transcript");
        assert_eq!(finalized.text, "hello clawed code world.");
        assert_eq!(finalized.source, "deepgram/nova-3");
        server.join().unwrap();
    }

    #[test]
    fn deepgram_ws_drop_mid_take_returns_none_for_batch_fallback() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut s, _req) = accept_test_ws(&listener);
            let _ = read_client_frame(&mut s);
            // Drop the socket abruptly mid-take!
            drop(s);
        });

        let cfg = BackupConfig {
            deepgram_base_url: format!("http://127.0.0.1:{port}/v1"),
            ..Default::default()
        };
        let streamer = DeepgramLiveStreamer::new(&cfg, test_key("dg_test_key"), test_dict())
            .with_close_timeout(Duration::from_millis(300));
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(16);
        let session = streamer
            .start(
                rx,
                LiveStart {
                    dropped: Arc::default(),
                    private: false,
                    keyterms: Vec::new(),
                    on_partial: Box::new(|_| {}),
                },
            )
            .unwrap();
        tx.send(vec![0.2f32; 2_000]).unwrap();
        std::thread::sleep(Duration::from_millis(80));
        drop(tx);
        assert!(session.finish().is_none());
        server.join().unwrap();
    }

    #[test]
    fn local_chunk_streamer_emits_dictionary_refined_partials_in_private_mode() {
        struct FakeLocal;
        impl LocalModel for FakeLocal {
            fn transcribe(&self, _pcm: &[f32]) -> Result<String, String> {
                Ok("clawed code works".into())
            }
            fn status(&self) -> ModelStatus {
                ModelStatus::Ready
            }
        }

        let local = LocalChunkStreamer::new(Arc::new(FakeLocal), test_dict())
            .with_timing(Duration::from_millis(10), 100);
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(16);
        let partials: Arc<Mutex<Vec<String>>> = Arc::default();
        let partials_cb = partials.clone();
        let session = local
            .start(
                rx,
                LiveStart {
                    dropped: Arc::default(),
                    private: true,
                    keyterms: Vec::new(),
                    on_partial: Box::new(move |t| partials_cb.lock().unwrap().push(t)),
                },
            )
            .expect("local session started");
        tx.send(vec![0.1f32; 500]).unwrap();
        let deadline = Instant::now() + Duration::from_secs(2);
        while partials.lock().unwrap().is_empty() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(15));
        }
        assert_eq!(partials.lock().unwrap().as_slice(), ["Claude Code works"]);
        drop(tx);
        // Local chunk streamer always hands off to full-take local decode on stop.
        assert!(session.finish().is_none());
    }

    #[test]
    fn wasapi_10ms_cadence_has_zero_drops_and_fast_finish() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let received_bytes = Arc::new(AtomicUsize::new(0));
        let received_bytes_srv = received_bytes.clone();
        let partial_sent_at = Arc::new(Mutex::new(Vec::<Instant>::new()));
        let partial_sent_srv = partial_sent_at.clone();

        let server = std::thread::spawn(move || {
            let (mut s, _req) = accept_test_ws(&listener);
            let mut next_partial_at = 6_400usize;
            let mut n = 0usize;
            while let Some((op, data)) = read_client_frame(&mut s) {
                match op {
                    0x2 => {
                        let total =
                            received_bytes_srv.fetch_add(data.len(), Ordering::SeqCst) + data.len();
                        if total >= next_partial_at {
                            n += 1;
                            next_partial_at += 6_400;
                            partial_sent_srv.lock().unwrap().push(Instant::now());
                            let msg = format!(
                                r#"{{"type":"Results","is_final":false,"channel":{{"alternatives":[{{"transcript":"word {n}"}}]}}}}"#
                            );
                            write_server_frame(&mut s, 0x1, msg.as_bytes());
                        }
                    }
                    0x1 => {
                        if data == br#"{"type":"CloseStream"}"# {
                            write_server_frame(
                                &mut s,
                                0x1,
                                br#"{"type":"Results","is_final":true,"channel":{"alternatives":[{"transcript":"complete lossless sentence"}]}}"#,
                            );
                            write_server_frame(&mut s, 0x1, br#"{"type":"Metadata"}"#);
                            break;
                        }
                    }
                    0x8 => break,
                    _ => {}
                }
            }
        });

        let cfg = BackupConfig {
            speech: vec!["deepgram".into()],
            deepgram_base_url: format!("http://127.0.0.1:{port}/v1"),
            deepgram_model: "nova-3".into(),
            ..BackupConfig::default()
        };
        let streamer = DeepgramLiveStreamer::new(&cfg, test_key("dg_test_key"), test_dict());
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(64);
        let partial_received_at = Arc::new(Mutex::new(Vec::<Instant>::new()));
        let partial_recv_cb = partial_received_at.clone();

        let session = streamer
            .start(
                rx,
                LiveStart {
                    dropped: Arc::default(),
                    private: false,
                    keyterms: vec![],
                    on_partial: Box::new(move |_| {
                        partial_recv_cb.lock().unwrap().push(Instant::now());
                    }),
                },
            )
            .expect("session");

        let chunks = 200usize;
        let samples_per_chunk = 160usize;
        let mut dropped = 0usize;
        let producer_start = Instant::now();
        for i in 0..chunks {
            let chunk = vec![0.1f32; samples_per_chunk];
            if tx.try_send(chunk).is_err() {
                dropped += 1;
            }
            let target = producer_start + Duration::from_millis((i as u64 + 1) * 10);
            if let Some(wait) = target.checked_duration_since(Instant::now()) {
                std::thread::sleep(wait);
            }
        }
        let stop_at = Instant::now();
        drop(tx);
        let result = session.finish();
        let stop_to_finish = stop_at.elapsed();
        server.join().unwrap();

        let got_bytes = received_bytes.load(Ordering::SeqCst);
        let expected_bytes = chunks * samples_per_chunk * 2;
        let sent = partial_sent_at.lock().unwrap();
        let recvd = partial_received_at.lock().unwrap();
        let max_partial_lag_ms = sent
            .iter()
            .zip(recvd.iter())
            .map(|(s, r)| r.saturating_duration_since(*s).as_millis())
            .max()
            .unwrap_or(0);

        assert!(
            max_partial_lag_ms < 100,
            "max partial delivery lag was {max_partial_lag_ms}ms (expected < 100ms)"
        );
        assert!(
            recvd.len() >= 8,
            "expected live partials during 2s stream, got {}",
            recvd.len()
        );

        assert_eq!(dropped, 0, "dropped {dropped}/{chunks} WASAPI chunks");
        assert_eq!(got_bytes, expected_bytes, "PCM audio truncated/dropped");
        assert!(
            stop_to_finish < Duration::from_millis(250),
            "stop_to_finish took {}ms (expected < 250ms)",
            stop_to_finish.as_millis()
        );
        assert!(result.is_some());
    }

    #[test]
    fn dropped_audio_chunks_force_lossless_batch_fallback() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut s, _req) = accept_test_ws(&listener);
            while let Some((op, _)) = read_client_frame(&mut s) {
                if op == 0x8 {
                    break;
                }
            }
        });

        let cfg = BackupConfig {
            speech: vec!["deepgram".into()],
            deepgram_base_url: format!("http://127.0.0.1:{port}/v1"),
            deepgram_model: "nova-3".into(),
            ..BackupConfig::default()
        };
        let streamer = DeepgramLiveStreamer::new(&cfg, test_key("dg_test_key"), test_dict());
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(16);
        let dropped = Arc::new(AtomicUsize::new(0));

        let session = streamer
            .start(
                rx,
                LiveStart {
                    private: false,
                    keyterms: vec![],
                    dropped: dropped.clone(),
                    on_partial: Box::new(|_| {}),
                },
            )
            .expect("session");

        tx.send(vec![0.1; 800]).unwrap();
        // Simulate an overflow drop in the audio callback.
        dropped.fetch_add(1, Ordering::Release);
        drop(tx);
        assert!(
            session.finish().is_none(),
            "finish() must return None when audio chunks were dropped so batch STT runs"
        );
        server.join().unwrap();
    }

    #[test]
    fn dictionary_terms_precede_composer_keyterms() {
        let dict = test_dict();
        let extra: Vec<String> = (0..60).map(|i| format!("file_{i}.ts")).collect();
        let url = ws_listen_url(&BackupConfig::default(), &dict, &extra);
        let dict_pos = url
            .find("keyterm=Leonidas")
            .expect("dictionary term must be present");
        let extra_pos = url
            .find("keyterm=file_0.ts")
            .expect("composer keyterm should follow");
        assert!(
            dict_pos < extra_pos,
            "dictionary terms must precede composer keyterms"
        );
        assert!(
            url.contains("no_delay=true"),
            "smart_format live streaming must enable no_delay=true: {url}"
        );
        assert!(
            !url.contains("keyterm=file_55.ts"),
            "keyterms must remain capped at MAX_KEYTERMS"
        );
    }

    #[test]
    fn deepgram_close_timeout_without_metadata_falls_back_to_batch() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut s, _req) = accept_test_ws(&listener);
            let _ = read_client_frame(&mut s);
            write_server_frame(
                &mut s,
                0x1,
                br#"{"type":"Results","is_final":false,"channel":{"alternatives":[{"transcript":"half finished"}]}}"#,
            );
            // Receive CloseStream but stall without sending Metadata.
            while let Some((op, _)) = read_client_frame(&mut s) {
                if op == 0x1 {
                    break;
                }
            }
            std::thread::sleep(Duration::from_millis(250));
        });

        let cfg = BackupConfig {
            deepgram_base_url: format!("http://127.0.0.1:{port}/v1"),
            ..Default::default()
        };
        let streamer = DeepgramLiveStreamer::new(&cfg, test_key("dg_test_key"), test_dict())
            .with_close_timeout(Duration::from_millis(80));
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(16);
        let partials: Arc<Mutex<Vec<String>>> = Arc::default();
        let partials_cb = partials.clone();
        let session = streamer
            .start(
                rx,
                LiveStart {
                    dropped: Arc::default(),
                    private: false,
                    keyterms: Vec::new(),
                    on_partial: Box::new(move |t| partials_cb.lock().unwrap().push(t)),
                },
            )
            .unwrap();
        tx.send(vec![0.1f32; 2_000]).unwrap();
        let deadline = Instant::now() + Duration::from_secs(2);
        while partials.lock().unwrap().is_empty() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
        drop(tx);
        assert!(
            session.finish().is_none(),
            "unfinalized CloseStream timeout must return None to trigger lossless batch STT"
        );
        server.join().unwrap();
    }

    #[test]
    fn empty_non_final_result_clears_retracted_interim_word() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut s, _req) = accept_test_ws(&listener);
            let _ = read_client_frame(&mut s);
            write_server_frame(
                &mut s,
                0x1,
                br#"{"type":"Results","is_final":true,"channel":{"alternatives":[{"transcript":"hello"}]}}"#,
            );
            write_server_frame(
                &mut s,
                0x1,
                br#"{"type":"Results","is_final":false,"channel":{"alternatives":[{"transcript":"uh"}]}}"#,
            );
            write_server_frame(
                &mut s,
                0x1,
                br#"{"type":"Results","is_final":false,"channel":{"alternatives":[{"transcript":""}]}}"#,
            );
            while let Some((op, _)) = read_client_frame(&mut s) {
                if op == 0x1 {
                    break;
                }
            }
            write_server_frame(&mut s, 0x1, br#"{"type":"Metadata"}"#);
        });

        let cfg = BackupConfig {
            deepgram_base_url: format!("http://127.0.0.1:{port}/v1"),
            ..Default::default()
        };
        let streamer = DeepgramLiveStreamer::new(&cfg, test_key("dg_test_key"), test_dict())
            .with_close_timeout(Duration::from_secs(2));
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(16);
        let partials: Arc<Mutex<Vec<String>>> = Arc::default();
        let partials_cb = partials.clone();
        let session = streamer
            .start(
                rx,
                LiveStart {
                    dropped: Arc::default(),
                    private: false,
                    keyterms: Vec::new(),
                    on_partial: Box::new(move |t| partials_cb.lock().unwrap().push(t)),
                },
            )
            .unwrap();
        tx.send(vec![0.1f32; 2_000]).unwrap();
        let deadline = Instant::now() + Duration::from_secs(2);
        while partials.lock().unwrap().len() < 3 && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
        assert_eq!(
            partials.lock().unwrap().as_slice(),
            ["hello", "hello uh", "hello"]
        );
        drop(tx);
        let finalized = session.finish().expect("finalized transcript");
        assert_eq!(finalized.text, "hello");
        server.join().unwrap();
    }
}
