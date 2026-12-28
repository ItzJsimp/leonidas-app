//! The dictation state machine: ready -> listening -> processing -> ready.
//! Audio, speech-to-text, polish and paste are seams, so tests run with fakes.

use crate::contract::{
    now_iso, CaptureLeaseRequest, Event, HistoryMetrics, Mode, State, SttEngine,
};
use crate::history::{History, NewItem};
use crate::stream_stt::{LiveSession, LiveStart, LiveStreamer};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc::{channel, sync_channel, Receiver, Sender, SyncSender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Short-lived focus lease held by Leonidas Chat while the chat route owns focus.
const CAPTURE_LEASE_TTL: Duration = Duration::from_secs(15);

/// Encoded audio ready for upload.
#[derive(Debug, Clone, PartialEq)]
pub struct EncodedAudio {
    pub bytes: Vec<u8>,
    /// For example `audio/wav` or `audio/flac`.
    pub mime: &'static str,
    /// Multipart file name, for example `audio.wav`.
    pub file_name: &'static str,
    pub duration_ms: u64,
    /// 16 kHz mono samples for the local model. Empty when the recorder has none.
    pub pcm: Vec<f32>,
}

pub trait Recorder: Send {
    /// Open the mic and start capture. Must return fast: it is on the hotkey path.
    fn start(&mut self) -> Result<(), String>;
    /// Stop capture and return the encoded recording.
    fn stop(&mut self) -> Result<EncodedAudio, String>;
    /// Stop capture and drop the audio.
    fn cancel(&mut self);
    /// When the first audio buffer arrived for the current or last recording.
    fn first_buffer_at(&self) -> Option<Instant>;
    /// v1.2: new audio settings for the next recording. The current one keeps its device.
    fn configure(&mut self, _cfg: &crate::config::AudioConfig) {}
    /// v1.11: optional non-blocking 16 kHz mono PCM tap for live streaming previews.
    fn set_pcm_sink(&mut self, _sink: Option<PcmSink>) {}
    /// v1.12: write the next recording to this file while it runs. `cancel` ends the last write.
    fn set_spool(&mut self, _path: Option<PathBuf>) {}
}

/// Bounded PCM16 tap shared between the audio callback and the live streamer.
/// `dropped` increments whenever the channel is full so `finish()` falls back to lossless batch STT.
#[derive(Clone)]
pub struct PcmSink {
    pub tx: SyncSender<Vec<f32>>,
    pub dropped: Arc<AtomicUsize>,
}

/// The result of a successful transcription.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Transcription {
    pub text: String,
    pub engine: SttEngine,
    pub private: bool,
    /// Who served it, as `provider/model`, for example `groq/whisper-large-v3-turbo`.
    pub source: String,
}

pub trait Transcriber: Send + Sync {
    /// Unknown privacy is treated as private for memory extraction.
    fn private_mode(&self) -> bool {
        true
    }
    fn transcribe(&self, audio: &EncodedAudio) -> Result<Transcription, String>;
    /// A take from private mode. It never leaves the device, even when private mode is off now.
    fn transcribe_private(&self, audio: &EncodedAudio) -> Result<Transcription, String> {
        self.transcribe(audio)
    }
}

/// One polished dictation.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Polished {
    pub text: String,
    /// Who served the polish: `provider/model`, `fast-path` or `none`.
    pub by: String,
    /// The Clarity rewrite ran on the polished text and its result is `text`.
    pub clarity: bool,
}

pub trait Polisher: Send + Sync {
    /// Never fails: on any error it returns the best text it has (at least `raw`).
    fn polish(&self, raw: &str) -> String;
    fn polish_traced(&self, raw: &str) -> Polished {
        Polished {
            text: self.polish(raw),
            ..Polished::default()
        }
    }
    /// Text of a private take: no cloud model reads it.
    fn polish_private(&self, raw: &str) -> Polished {
        self.polish_traced(raw)
    }
    fn rewrite(&self, _text: &str, _instruction: &str) -> Result<String, String> {
        Err("Rewrite unavailable.".into())
    }
}

/// `main` keeps one handle to change settings live; the engine owns the other.
impl<T: Transcriber + ?Sized> Transcriber for Arc<T> {
    fn private_mode(&self) -> bool {
        (**self).private_mode()
    }
    fn transcribe(&self, audio: &EncodedAudio) -> Result<Transcription, String> {
        (**self).transcribe(audio)
    }
    fn transcribe_private(&self, audio: &EncodedAudio) -> Result<Transcription, String> {
        (**self).transcribe_private(audio)
    }
}

impl<T: Polisher + ?Sized> Polisher for Arc<T> {
    fn polish(&self, raw: &str) -> String {
        (**self).polish(raw)
    }
    fn polish_traced(&self, raw: &str) -> Polished {
        (**self).polish_traced(raw)
    }
    fn polish_private(&self, raw: &str) -> Polished {
        (**self).polish_private(raw)
    }
    fn rewrite(&self, text: &str, instruction: &str) -> Result<String, String> {
        (**self).rewrite(text, instruction)
    }
}

pub trait Paster: Send + Sync {
    /// Paste into the focused window. Returns true when the paste was sent.
    fn paste(&self, text: &str) -> bool;
    /// Put text on the clipboard only. Used when the target window is gone.
    fn copy(&self, _text: &str) -> bool {
        false
    }
    /// A finished dictation: the words stay on the clipboard, and `paste` also sends Ctrl+V.
    /// `private` keeps them out of the clipboard history. Returns true when pasted.
    fn deliver(&self, text: &str, paste: bool, _private: bool) -> bool {
        self.copy(text);
        paste && self.paste(text)
    }
}

/// v1.10: the reply for a take that another device recorded. `text` is empty when nothing was heard.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteTake {
    pub text: String,
    pub raw: String,
    /// A model cleaned the text. False for a fast-path or dictionary-only result.
    pub polished: bool,
    pub transcribe_ms: u64,
    pub polish_ms: u64,
}

/// The history `app` of a take or rewrite that came from a browser.
const REMOTE_APP: &str = "Leonidas web";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EngineError {
    /// The command is not allowed in the current state.
    InvalidState(State),
}

#[derive(Debug, Clone)]
struct CaptureLease {
    target_key: String,
    keyterms: Vec<String>,
    expires_at: Instant,
}

#[derive(Debug, Clone)]
struct ActiveCapture {
    target_key: String,
    keyterms: Vec<String>,
}

struct Inner {
    state: State,
    mode: Option<Mode>,
    recorder: Box<dyn Recorder>,
    trigger_at: Option<Instant>,
    hotkey_latency: Option<Duration>,
    /// v1.2: the app in front when this recording started.
    app: String,
    private: bool,
    /// v1.11: active Composer capture focus lease from Leonidas Chat.
    capture_lease: Option<CaptureLease>,
    /// v1.11: Composer capture binding for the currently active take.
    active_capture: Option<ActiveCapture>,
    /// v1.11: live streaming STT session for the current take, if active.
    live_session: Option<Box<dyn LiveSession>>,
    /// Monotonic take id so stale partial callbacks never leak after stop/cancel.
    take_gen: u64,
    /// v1.12: the file that the current recording is written to.
    spool: Option<PathBuf>,
}

struct Shared {
    inner: Mutex<Inner>,
    subscribers: Mutex<Vec<Sender<Event>>>,
    transcriber: Box<dyn Transcriber>,
    polisher: Box<dyn Polisher>,
    paster: Box<dyn Paster>,
    min_record_ms: AtomicU64,
    /// v1.2: where finished dictations are saved; `None` keeps no history.
    history: Option<Arc<History>>,
    /// v1.2: reads the app in front for the history `app` field.
    foreground: Box<dyn Fn() -> String + Send + Sync>,
    /// A rewrite runs beside dictation, so it has its own flag and never touches `state`.
    rewriting: AtomicBool,
    /// Bumped by `cancel_rewrite`, so a cancelled rewrite never pastes.
    rewrite_gen: AtomicU64,
    /// Audio of takes whose text is not saved yet, for a retry. `None` keeps nothing.
    failed: Option<crate::failed::FailedStore>,
    /// v1.11: optional live STT streamer for Composer capture takes.
    live_streamer: Option<Arc<dyn LiveStreamer>>,
    /// v1.11: user setting toggling live preview in chat (default true).
    live_preview_in_chat: AtomicBool,
}

/// Cheap to clone; all clones drive the same engine.
#[derive(Clone)]
pub struct Engine(Arc<Shared>);

impl Engine {
    pub fn new(
        recorder: Box<dyn Recorder>,
        transcriber: Box<dyn Transcriber>,
        polisher: Box<dyn Polisher>,
        paster: Box<dyn Paster>,
        min_record_ms: u64,
        history: Option<Arc<History>>,
    ) -> Self {
        Self(Arc::new(Shared {
            inner: Mutex::new(Inner {
                state: State::Ready,
                mode: None,
                recorder,
                trigger_at: None,
                hotkey_latency: None,
                app: String::new(),
                private: true,
                capture_lease: None,
                active_capture: None,
                live_session: None,
                take_gen: 0,
                spool: None,
            }),
            subscribers: Mutex::new(Vec::new()),
            transcriber,
            polisher,
            paster,
            min_record_ms: AtomicU64::new(min_record_ms),
            history,
            foreground: Box::new(String::new),
            rewriting: AtomicBool::new(false),
            rewrite_gen: AtomicU64::new(0),
            failed: None,
            live_streamer: None,
            live_preview_in_chat: AtomicBool::new(true),
        }))
    }

    /// v1.11: attach a live streaming STT backend for Composer capture takes.
    pub fn with_live_streamer(mut self, streamer: Arc<dyn LiveStreamer>) -> Self {
        Arc::get_mut(&mut self.0)
            .expect("with_live_streamer runs before the engine is shared")
            .live_streamer = Some(streamer);
        self
    }

    /// v1.11: set the initial `livePreviewInChat` setting before sharing.
    pub fn with_live_preview_in_chat(self, enabled: bool) -> Self {
        self.0
            .live_preview_in_chat
            .store(enabled, Ordering::Relaxed);
        self
    }

    /// v1.11: apply the `livePreviewInChat` setting live to the next take.
    pub fn set_live_preview_in_chat(&self, enabled: bool) {
        self.0
            .live_preview_in_chat
            .store(enabled, Ordering::Relaxed);
    }

    /// v1.11: update or clear the short-lived Composer capture lease (`PUT /v1/capture`).
    pub fn set_capture_lease(&self, req: CaptureLeaseRequest) {
        let mut inner = self.0.inner.lock().unwrap();
        let target_key = req
            .target_key
            .map(|k| k.trim().to_owned())
            .filter(|k| !k.is_empty());
        if !req.eligible {
            inner.capture_lease = None;
            return;
        }
        let Some(target_key) = target_key else {
            inner.capture_lease = None;
            return;
        };
        inner.capture_lease = Some(CaptureLease {
            target_key: target_key.clone(),
            keyterms: req.keyterms,
            expires_at: Instant::now() + CAPTURE_LEASE_TTL,
        });
        // The user opened another chat mid-take: the live preview moves there. A cleared
        // claim keeps the last chat, so the preview never blinks during the switch.
        if inner.state != State::Listening {
            return;
        }
        match inner.active_capture.as_mut() {
            Some(take) if take.target_key != target_key => take.target_key = target_key.clone(),
            _ => return,
        }
        Self::emit(
            &self.0,
            Event::State {
                state: State::Listening,
                capture_target: Some(target_key),
                at: now_iso(),
            },
        );
    }

    /// Keep the audio of failed takes for `retry`. Call it before the first clone.
    pub fn with_failed_store(mut self, store: crate::failed::FailedStore) -> Self {
        Arc::get_mut(&mut self.0)
            .expect("with_failed_store runs before the engine is shared")
            .failed = Some(store);
        self
    }

    /// v1.12: the saved takes, for `GET` and `DELETE /v1/failed`.
    pub fn failed(&self) -> Option<&crate::failed::FailedStore> {
        self.0.failed.as_ref()
    }

    /// v1.12: save the takes that a crash or a power cut stopped, and tell the user once.
    pub fn recover_cut_off(&self, before_ms: u64) {
        let recovered = self.failed().map_or(0, |store| store.recover(before_ms));
        if recovered == 0 {
            return;
        }
        Self::emit(
            &self.0,
            Event::Error {
                code: "stt_error".into(),
                message: "A dictation was cut off. The audio is saved. Retry it in Scribe.".into(),
                at: now_iso(),
            },
        );
    }

    /// Run a saved take again: the one with this id, or the newest. Allowed in `ready` only.
    /// `Ok(None)`: nothing saved. The text goes to history and the clipboard, never into the
    /// window in front.
    pub fn retry(&self, id: Option<&str>) -> Result<Option<State>, EngineError> {
        let shared = &*self.0;
        let Some(store) = shared.failed.as_ref() else {
            return Ok(None);
        };
        // Read the file before the lock, so a slow disk never blocks status or start.
        let Some(take) = store.load(id) else {
            return Ok(None);
        };
        let mut inner = shared.inner.lock().unwrap();
        if inner.state != State::Ready {
            return Err(EngineError::InvalidState(inner.state));
        }
        store.claim(&take.path);
        let private = take.private || shared.transcriber.private_mode();
        Self::set_state(shared, &mut inner, State::Processing);
        drop(inner);
        let engine = self.clone();
        std::thread::Builder::new()
            .name("scribe-retry".into())
            .spawn(move || {
                engine.process(
                    take.audio,
                    false,
                    Mode::Toggle,
                    String::new(),
                    private,
                    TakeFile::Saved(take.path),
                    None,
                    None,
                )
            })
            .expect("spawn scribe-retry thread");
        Ok(Some(State::Processing))
    }

    /// v1.2: set how the engine reads the app in front. Call it before the first clone.
    pub fn with_foreground(mut self, read: impl Fn() -> String + Send + Sync + 'static) -> Self {
        Arc::get_mut(&mut self.0)
            .expect("with_foreground runs before the engine is shared")
            .foreground = Box::new(read);
        self
    }

    /// v1.2: apply saved audio settings to the next recording.
    pub fn set_audio(&self, cfg: &crate::config::AudioConfig) {
        self.0
            .min_record_ms
            .store(cfg.min_record_ms, Ordering::Relaxed);
        self.0.inner.lock().unwrap().recorder.configure(cfg);
    }

    /// v1.2: the dictation history, when the engine keeps one.
    pub fn history(&self) -> Option<&History> {
        self.0.history.as_deref()
    }

    pub fn state(&self) -> State {
        self.0.inner.lock().unwrap().state
    }

    /// The mode of the current recording, if listening.
    pub fn mode(&self) -> Option<Mode> {
        self.0.inner.lock().unwrap().mode
    }

    /// Hotkey time of the last recording that had a hotkey trigger.
    pub fn last_trigger_at(&self) -> Option<Instant> {
        self.0.inner.lock().unwrap().trigger_at
    }

    /// Hotkey callback to first audio buffer, for the last recording that had a hotkey trigger.
    pub fn last_hotkey_latency(&self) -> Option<Duration> {
        let mut inner = self.0.inner.lock().unwrap();
        if inner.hotkey_latency.is_none() {
            if let (Some(t), Some(first)) = (inner.trigger_at, inner.recorder.first_buffer_at()) {
                inner.hotkey_latency = first.checked_duration_since(t);
            }
        }
        inner.hotkey_latency
    }

    pub fn subscribe(&self) -> Receiver<Event> {
        let (tx, rx) = channel();
        self.0.subscribers.lock().unwrap().push(tx);
        rx
    }

    fn emit(shared: &Shared, event: Event) {
        shared
            .subscribers
            .lock()
            .unwrap()
            .retain(|tx| tx.send(event.clone()).is_ok());
    }

    fn set_state(shared: &Shared, inner: &mut Inner, state: State) {
        if inner.state != state {
            inner.state = state;
            let capture_target = match state {
                State::Listening | State::Processing => {
                    inner.active_capture.as_ref().map(|c| c.target_key.clone())
                }
                State::Ready | State::MicError => None,
            };
            Self::emit(
                shared,
                Event::State {
                    state,
                    capture_target,
                    at: now_iso(),
                },
            );
        }
    }

    pub fn report_error(&self, message: &str) {
        Self::emit(
            &self.0,
            Event::Error {
                code: "rewrite_error".into(),
                message: message.into(),
                at: now_iso(),
            },
        );
    }

    pub fn rewrite(
        &self,
        text: String,
        preset: crate::rewrite::Preset,
        app: String,
        private: bool,
        focus: impl FnOnce() -> bool + Send + 'static,
    ) -> Result<State, EngineError> {
        if private {
            self.report_error("Rewrite needs the cloud. Turn off private mode.");
            return Ok(self.state());
        }
        if self.0.rewriting.swap(true, Ordering::AcqRel) {
            return Err(EngineError::InvalidState(State::Processing));
        }
        let gen = self.0.rewrite_gen.load(Ordering::Acquire);
        let engine = self.clone();
        std::thread::spawn(move || {
            let started = Instant::now();
            let shared = &*engine.0;
            let outcome = shared.polisher.rewrite(&text, &preset.instruction);
            if shared.rewrite_gen.load(Ordering::Acquire) != gen {
                return; // Cancelled with Esc: drop the result.
            }
            match outcome {
                Ok(result) if !result.trim().is_empty() => {
                    if focus() && shared.paster.paste(&result) {
                        let at_ms = crate::contract::unix_ms_now();
                        let at = crate::contract::iso_from_unix_ms(at_ms);
                        let saved = shared.history.as_ref().map(|history| {
                            history.add(NewItem {
                                at: at.clone(),
                                mode: "rewrite".into(),
                                app,
                                raw_text: text.clone(),
                                cleaned_text: result.clone(),
                                preset: Some(preset.name),
                                stt: String::new(),
                                polish: String::new(),
                                metrics: HistoryMetrics {
                                    transcribe_ms: 0,
                                    polish_ms: millis(started.elapsed()),
                                    total_ms: millis(started.elapsed()),
                                },
                                pasted: true,
                                // Selected text is not dictation, so it stays off the public feed.
                                private: true,
                                at_ms,
                            })
                        });
                        Self::emit(
                            shared,
                            Event::Transcript {
                                text: result,
                                raw: text,
                                duration_ms: 0,
                                pasted: true,
                                engine: SttEngine::default(),
                                capture_target: None,
                                at,
                            },
                        );
                        match saved {
                            Some(Ok(item)) => Self::emit(shared, Event::History { item }),
                            Some(Err(_)) => {
                                engine.report_error("Could not save the rewrite to history.")
                            }
                            None => {}
                        }
                    } else if shared.paster.copy(&result) {
                        // Never lose a finished rewrite: the user can paste it by hand.
                        engine
                            .report_error("Rewrite is on the clipboard. Press Ctrl+V to paste it.");
                    } else {
                        engine.report_error("Could not paste the rewrite.");
                    }
                }
                Ok(_) => engine.report_error("Rewrite returned empty text."),
                Err(message) => engine.report_error(&message),
            }
            shared.rewriting.store(false, Ordering::Release);
        });
        Ok(self.state())
    }

    /// v1.10: one take that another device recorded, for example a phone. It gets the same
    /// speech-to-text, words and polish as a take from this mic. Nothing is pasted here, and
    /// `state` does not change, so a desktop take can run at the same time.
    pub fn dictate_audio(&self, audio: &EncodedAudio) -> Result<RemoteTake, String> {
        let shared = &*self.0;
        let started = Instant::now();
        let heard = shared.transcriber.transcribe(audio)?;
        let transcribe_ms = millis(started.elapsed());
        if heard.text.trim().is_empty() {
            return Ok(RemoteTake {
                transcribe_ms,
                ..RemoteTake::default()
            });
        }
        let polish_started = Instant::now();
        let polished = shared.polisher.polish_traced(&heard.text);
        let polish_ms = millis(polish_started.elapsed());
        self.save_remote(NewItem {
            at: String::new(),
            mode: "toggle".into(),
            app: REMOTE_APP.into(),
            raw_text: heard.text.clone(),
            cleaned_text: polished.text.clone(),
            preset: polished.clarity.then(|| "Clarity".into()),
            stt: heard.source,
            polish: polished.by.clone(),
            metrics: HistoryMetrics {
                transcribe_ms,
                polish_ms,
                total_ms: transcribe_ms + polish_ms,
            },
            pasted: true,
            private: heard.private || shared.transcriber.private_mode(),
            at_ms: 0,
        });
        Ok(RemoteTake {
            polished: !matches!(polished.by.as_str(), "" | "none" | "fast-path"),
            text: polished.text,
            raw: heard.text,
            transcribe_ms,
            polish_ms,
        })
    }

    /// v1.10: rewrite text that another device selected. The caller puts the result in place.
    pub fn rewrite_text(
        &self,
        text: &str,
        preset: crate::rewrite::Preset,
    ) -> Result<String, String> {
        let started = Instant::now();
        let result = self.0.polisher.rewrite(text, &preset.instruction)?;
        if result.trim().is_empty() {
            return Err("Rewrite returned empty text.".into());
        }
        let polish_ms = millis(started.elapsed());
        self.save_remote(NewItem {
            at: String::new(),
            mode: "rewrite".into(),
            app: REMOTE_APP.into(),
            raw_text: text.to_owned(),
            cleaned_text: result.clone(),
            preset: Some(preset.name),
            stt: String::new(),
            polish: String::new(),
            metrics: HistoryMetrics {
                transcribe_ms: 0,
                polish_ms,
                total_ms: polish_ms,
            },
            pasted: true,
            // Selected text is not dictation, so it stays off the public feed.
            private: true,
            at_ms: 0,
        });
        Ok(result)
    }

    /// Stamp one item with the time now, save it and tell the subscribers.
    fn save_remote(&self, mut item: NewItem) {
        let Some(history) = &self.0.history else {
            return;
        };
        item.at_ms = crate::contract::unix_ms_now();
        item.at = crate::contract::iso_from_unix_ms(item.at_ms);
        match history.add(item) {
            Ok(item) => Self::emit(&self.0, Event::History { item }),
            Err(_) => self.report_error("Could not save the text to history."),
        }
    }

    /// Stops a running rewrite: its result is dropped. Returns false when none runs.
    pub fn cancel_rewrite(&self) -> bool {
        if !self.0.rewriting.load(Ordering::Acquire) {
            return false;
        }
        // Bump first, so a rewrite that starts right after this reads the new value.
        self.0.rewrite_gen.fetch_add(1, Ordering::AcqRel);
        self.0.rewriting.store(false, Ordering::Release);
        true
    }

    /// True while a rewrite runs. Dictation state is separate.
    pub fn rewriting(&self) -> bool {
        self.0.rewriting.load(Ordering::Acquire)
    }

    /// Start recording. Allowed in `ready` and `mic_error`.
    /// `trigger_at` is the hotkey time, used for the latency budget.
    pub fn start(&self, mode: Mode, trigger_at: Option<Instant>) -> Result<State, EngineError> {
        self.start_with_capture(mode, trigger_at, None, None, None)
    }

    /// v1.11: start recording with optional explicit Composer capture metadata.
    pub fn start_with_capture(
        &self,
        mode: Mode,
        trigger_at: Option<Instant>,
        capture: Option<bool>,
        target_key: Option<String>,
        keyterms: Option<Vec<String>>,
    ) -> Result<State, EngineError> {
        let shared = &*self.0;
        let mut inner = shared.inner.lock().unwrap();
        if !matches!(inner.state, State::Ready | State::MicError) {
            return Err(EngineError::InvalidState(inner.state));
        }
        inner.private = shared.transcriber.private_mode();
        inner.trigger_at = trigger_at;
        inner.hotkey_latency = None;

        let now = Instant::now();
        if inner
            .capture_lease
            .as_ref()
            .is_some_and(|l| l.expires_at <= now)
        {
            inner.capture_lease = None;
        }
        let maybe_captured = match capture {
            Some(true) => true,
            Some(false) => false,
            None => inner.capture_lease.is_some(),
        };
        let want_stream = maybe_captured
            && shared.live_preview_in_chat.load(Ordering::Relaxed)
            && shared.live_streamer.is_some();
        let pcm_channel = if want_stream {
            // 1024 x 10 ms WASAPI callbacks (~10.2 s) absorbs cold TLS handshakes without drops.
            let (tx, rx) = sync_channel::<Vec<f32>>(1024);
            let dropped = Arc::new(AtomicUsize::new(0));
            inner.recorder.set_pcm_sink(Some(PcmSink {
                tx,
                dropped: dropped.clone(),
            }));
            Some((rx, dropped))
        } else {
            inner.recorder.set_pcm_sink(None);
            None
        };

        inner.spool = shared
            .failed
            .as_ref()
            .map(|store| store.spool_path(inner.private));
        let spool = inner.spool.clone();
        inner.recorder.set_spool(spool);

        match inner.recorder.start() {
            Ok(()) => {
                inner.mode = Some(mode);
                inner.take_gen = inner.take_gen.wrapping_add(1);
                let take_gen = inner.take_gen;
                // After the mic opens, so the read never delays capture.
                let app = (shared.foreground)();
                inner.app = app.clone();

                let active_capture = match capture {
                    Some(false) => None,
                    Some(true) => target_key
                        .map(|k| k.trim().to_owned())
                        .filter(|k| !k.is_empty())
                        .or_else(|| inner.capture_lease.as_ref().map(|l| l.target_key.clone()))
                        .map(|target_key| ActiveCapture {
                            target_key,
                            keyterms: keyterms
                                .or_else(|| {
                                    inner.capture_lease.as_ref().map(|l| l.keyterms.clone())
                                })
                                .unwrap_or_default(),
                        }),
                    None => inner
                        .capture_lease
                        .as_ref()
                        .filter(|_| is_leonidas_foreground(&app))
                        .map(|lease| ActiveCapture {
                            target_key: lease.target_key.clone(),
                            keyterms: lease.keyterms.clone(),
                        }),
                };
                inner.active_capture = active_capture.clone();
                inner.live_session = None;
                let private = inner.private;
                Self::set_state(shared, &mut inner, State::Listening);
                let result_state = inner.state;
                drop(inner);

                // Start live streaming outside the engine mutex so callbacks never deadlock and
                // State::Listening always precedes any Event::Partial.
                if let (Some(cap), Some((rx, dropped)), Some(streamer)) =
                    (active_capture, pcm_channel, shared.live_streamer.as_ref())
                {
                    let engine_for_cb = self.clone();
                    let session = streamer.start(
                        rx,
                        LiveStart {
                            private,
                            keyterms: if private { Vec::new() } else { cap.keyterms },
                            dropped,
                            on_partial: Box::new(move |text| {
                                engine_for_cb.emit_partial_if_current(take_gen, text);
                            }),
                        },
                    );
                    if let Some(session) = session {
                        let mut inner = shared.inner.lock().unwrap();
                        if inner.state == State::Listening && inner.take_gen == take_gen {
                            inner.live_session = Some(session);
                        } else {
                            drop(inner);
                            session.cancel();
                        }
                    }
                }
                return Ok(result_state);
            }
            Err(message) => {
                inner.recorder.set_pcm_sink(None);
                inner.spool = None;
                inner.mode = None;
                inner.active_capture = None;
                inner.live_session = None;
                Self::set_state(shared, &mut inner, State::MicError);
                Self::emit(
                    shared,
                    Event::Error {
                        code: "mic_error".into(),
                        message,
                        at: now_iso(),
                    },
                );
            }
        }
        Ok(inner.state)
    }

    fn emit_partial_if_current(&self, take_gen: u64, text: String) {
        let shared = &*self.0;
        let capture_target = {
            let inner = shared.inner.lock().unwrap();
            if inner.state != State::Listening || inner.take_gen != take_gen {
                return;
            }
            inner.active_capture.as_ref().map(|c| c.target_key.clone())
        };
        Self::emit(
            shared,
            Event::Partial {
                text,
                capture_target,
                at: now_iso(),
            },
        );
    }

    /// The take is not wanted, so its file goes too.
    fn drop_spool(shared: &Shared, inner: &mut Inner) {
        if let (Some(path), Some(store)) = (inner.spool.take(), &shared.failed) {
            store.remove(&path);
        }
    }

    /// Discard the current recording. No-op outside `listening`.
    pub fn cancel(&self) {
        let shared = &*self.0;
        let session = {
            let mut inner = shared.inner.lock().unwrap();
            if inner.state != State::Listening {
                return;
            }
            inner.recorder.cancel();
            Self::drop_spool(shared, &mut inner);
            inner.mode = None;
            inner.active_capture = None;
            let session = inner.live_session.take();
            Self::set_state(shared, &mut inner, State::Ready);
            session
        };
        if let Some(session) = session {
            session.cancel();
        }
    }

    /// Stop recording and transcribe on a worker thread. Allowed in `listening` only.
    pub fn stop(&self, paste: bool) -> Result<State, EngineError> {
        let shared = &*self.0;
        let mut inner = shared.inner.lock().unwrap();
        if inner.state != State::Listening {
            return Err(EngineError::InvalidState(inner.state));
        }
        let mode = inner.mode.take().unwrap_or(Mode::Hold);
        let app = std::mem::take(&mut inner.app);
        let started_private = inner.private;
        let private = started_private || shared.transcriber.private_mode();
        // A composer take ends where the user is now: the composer that holds the claim,
        // else the focused window. `paste: false` is the composer's own button, so it stays.
        let front = (shared.foreground)();
        let claimed = inner
            .capture_lease
            .as_ref()
            .filter(|l| l.expires_at > Instant::now() && is_leonidas_foreground(&front))
            .map(|l| l.target_key.clone());
        match (inner.active_capture.take(), claimed) {
            (Some(take), Some(target_key)) => {
                inner.active_capture = Some(ActiveCapture { target_key, ..take })
            }
            (Some(take), None) if !paste => inner.active_capture = Some(take),
            _ => {}
        }
        let active_capture = inner.active_capture.clone();
        let live_session = inner.live_session.take();
        // Suppress Win32 Ctrl+V whenever Leonidas Chat owns this take via Composer capture.
        let effective_paste = paste && active_capture.is_none();
        if let (Some(t), Some(first)) = (inner.trigger_at, inner.recorder.first_buffer_at()) {
            inner.hotkey_latency = first.checked_duration_since(t);
        }
        let audio = match inner.recorder.stop() {
            Ok(audio) => audio,
            Err(message) => {
                inner.active_capture = None;
                Self::set_state(shared, &mut inner, State::MicError);
                Self::emit(
                    shared,
                    Event::Error {
                        code: "mic_error".into(),
                        message,
                        at: now_iso(),
                    },
                );
                drop(inner);
                if let Some(session) = live_session {
                    session.cancel();
                }
                return Ok(State::MicError);
            }
        };
        if audio.duration_ms < shared.min_record_ms.load(Ordering::Relaxed) {
            Self::drop_spool(shared, &mut inner);
            inner.active_capture = None;
            Self::set_state(shared, &mut inner, State::Ready);
            drop(inner);
            if let Some(session) = live_session {
                session.cancel();
            }
            return Ok(State::Ready);
        }
        let take_file = TakeFile::Recorded(inner.spool.take());
        Self::set_state(shared, &mut inner, State::Processing);
        drop(inner);
        // If Private Mode was turned on mid-take, cancel any live cloud session so
        // its streamed result is never used and local transcription runs instead.
        let live_session = if !started_private && private {
            if let Some(session) = live_session {
                session.cancel();
            }
            None
        } else {
            live_session
        };
        let capture_target = active_capture.map(|c| c.target_key);
        let engine = self.clone();
        std::thread::Builder::new()
            .name("scribe-process".into())
            .spawn(move || {
                engine.process(
                    audio,
                    effective_paste,
                    mode,
                    app,
                    private,
                    take_file,
                    capture_target,
                    live_session,
                )
            })
            .expect("spawn scribe-process thread");
        Ok(State::Processing)
    }

    #[allow(clippy::too_many_arguments)]
    fn process(
        &self,
        audio: EncodedAudio,
        paste: bool,
        mode: Mode,
        app: String,
        private: bool,
        take_file: TakeFile,
        capture_target: Option<String>,
        live_session: Option<Box<dyn LiveSession>>,
    ) {
        let shared = &*self.0;
        let started = Instant::now();
        let is_retry = matches!(take_file, TakeFile::Saved(_));
        // Save the audio beside the transcription, so a take is on disk and costs no time.
        let (kept, stt_result) = std::thread::scope(|scope| {
            let saving = match (&take_file, &shared.failed) {
                (TakeFile::Recorded(spool), Some(store)) => {
                    let audio = &audio;
                    Some(scope.spawn(move || store.keep(spool.as_deref(), audio, private)))
                }
                _ => None,
            };
            let streamed = live_session
                .and_then(|session| session.finish())
                .filter(|t| !t.text.trim().is_empty());
            let stt_result = match streamed {
                Some(t) => Ok(t),
                None if private => shared.transcriber.transcribe_private(&audio),
                None => shared.transcriber.transcribe(&audio),
            };
            let kept = match (&take_file, saving) {
                (TakeFile::Saved(path), _) => Some(path.clone()),
                (_, Some(saving)) => match saving.join() {
                    Ok(Ok(path)) => Some(path),
                    Ok(Err(e)) => {
                        eprintln!("take not saved: {e}");
                        None
                    }
                    Err(_) => None,
                },
                _ => None,
            };
            (kept, stt_result)
        });
        let settle = |done: bool| {
            if let (Some(path), Some(store)) = (&kept, &shared.failed) {
                store.settle(path, done);
            }
            // The final save failed but the text is safe: the spool file has no use now.
            if let (true, TakeFile::Recorded(Some(spool)), Some(store)) =
                (done, &take_file, &shared.failed)
            {
                store.remove(spool);
            }
        };
        let stt_result = match stt_result {
            // A voice with no words back is a failed take, not silence.
            Ok(t)
                if t.text.trim().is_empty()
                    && kept.is_some()
                    && (is_retry || crate::audio::has_speech(&audio.pcm)) =>
            {
                Err("No words came back for this recording.".into())
            }
            other => other,
        };
        match stt_result {
            Ok(t) if t.text.trim().is_empty() => settle(true),
            Ok(t) => {
                let transcribed = Instant::now();
                let private = private || t.private || shared.transcriber.private_mode();
                let polished_take = if private {
                    shared.polisher.polish_private(&t.text)
                } else {
                    shared.polisher.polish_traced(&t.text)
                };
                let text = polished_take.text;
                let polished = Instant::now();
                let pasted = !text.is_empty() && shared.paster.deliver(&text, paste, private);
                let at_ms = crate::contract::unix_ms_now();
                let at = crate::contract::iso_from_unix_ms(at_ms);
                let saved = shared.history.as_ref().map(|history| {
                    history.add(NewItem {
                        at: at.clone(),
                        mode: mode_name(mode).into(),
                        preset: polished_take.clarity.then(|| "Clarity".into()),
                        stt: t.source.clone(),
                        polish: polished_take.by,
                        app,
                        raw_text: t.text.clone(),
                        cleaned_text: text.clone(),
                        metrics: HistoryMetrics {
                            transcribe_ms: millis(transcribed - started),
                            polish_ms: millis(polished - transcribed),
                            total_ms: millis(started.elapsed()),
                        },
                        pasted: pasted || capture_target.is_some(),
                        private,
                        at_ms,
                    })
                });
                // The audio goes only when the words are in the history.
                settle(!matches!(saved, Some(Err(_))));
                Self::emit(
                    shared,
                    Event::Transcript {
                        text,
                        raw: t.text,
                        duration_ms: audio.duration_ms,
                        pasted,
                        engine: t.engine,
                        capture_target,
                        at: at.clone(),
                    },
                );
                match saved {
                    Some(Ok(item)) => Self::emit(shared, Event::History { item }),
                    // Store errors can contain paths. Send only a fixed message.
                    Some(Err(_)) => Self::emit(
                        shared,
                        Event::Error {
                            code: "store_error".into(),
                            message: "Could not save the dictation to history.".into(),
                            at,
                        },
                    ),
                    None => {}
                }
            }
            Err(mut message) => {
                settle(false);
                if kept.is_some() {
                    message.push_str(" The audio is saved. Retry it in Scribe.");
                }
                Self::emit(
                    shared,
                    Event::Error {
                        code: "stt_error".into(),
                        message,
                        at: now_iso(),
                    },
                )
            }
        }
        let mut inner = shared.inner.lock().unwrap();
        inner.active_capture = None;
        Self::set_state(shared, &mut inner, State::Ready);
    }
}

/// Where the audio of a take is on disk.
enum TakeFile {
    /// A new take, with the file the recorder wrote while the user talked.
    Recorded(Option<PathBuf>),
    /// A saved take that runs again.
    Saved(PathBuf),
}

/// True when `app` is empty (non-Windows / unreadable / tests) or matches Leonidas / Electron.
/// Prevents a stale focus lease from hijacking a paste aimed at another desktop app.
fn is_leonidas_foreground(app: &str) -> bool {
    if app.is_empty() {
        return true;
    }
    let lower = app.to_ascii_lowercase();
    lower.contains("leonidas") || lower.contains("electron")
}

fn mode_name(mode: Mode) -> &'static str {
    match mode {
        Mode::Hold => "hold",
        Mode::Toggle => "toggle",
    }
}

fn millis(d: Duration) -> u64 {
    u64::try_from(d.as_millis()).unwrap_or(u64::MAX)
}

/// Test doubles, shared with other modules' tests.
#[cfg(test)]
pub mod fakes {
    use super::*;

    #[derive(Default)]
    pub struct FakeRecorder {
        pub fail_start: bool,
        pub duration_ms: u64,
        pub first: Option<Instant>,
        pub pcm: Vec<f32>,
        pub spool: Option<PathBuf>,
    }

    impl Recorder for FakeRecorder {
        fn set_spool(&mut self, path: Option<PathBuf>) {
            self.spool = path;
        }
        fn start(&mut self) -> Result<(), String> {
            if self.fail_start {
                return Err("No input device".into());
            }
            self.first = Some(Instant::now());
            if let Some(path) = &self.spool {
                std::fs::create_dir_all(path.parent().unwrap()).unwrap();
                std::fs::write(path, [0; 4]).unwrap();
            }
            Ok(())
        }
        fn stop(&mut self) -> Result<EncodedAudio, String> {
            Ok(EncodedAudio {
                bytes: vec![1, 2, 3],
                mime: "audio/wav",
                file_name: "audio.wav",
                duration_ms: self.duration_ms,
                pcm: self.pcm.clone(),
            })
        }
        fn cancel(&mut self) {}
        fn first_buffer_at(&self) -> Option<Instant> {
            self.first
        }
    }

    pub struct FakeStt(pub Result<String, String>);
    impl Transcriber for FakeStt {
        fn transcribe(&self, _: &EncodedAudio) -> Result<Transcription, String> {
            self.0.clone().map(|text| Transcription {
                text,
                engine: SttEngine::Groq,
                private: false,
                source: "fake/stt".into(),
            })
        }
    }

    pub struct UpperPolish;
    impl Polisher for UpperPolish {
        fn polish(&self, raw: &str) -> String {
            raw.to_uppercase()
        }
    }

    #[derive(Default)]
    pub struct FakePaster(pub Mutex<Vec<String>>);
    impl Paster for Arc<FakePaster> {
        fn paste(&self, text: &str) -> bool {
            self.0.lock().unwrap().push(text.to_owned());
            true
        }
    }

    /// An engine with fakes: STT returns `stt`, polish upper-cases, paste records.
    pub fn engine(recorder: FakeRecorder, stt: Result<&str, &str>) -> (Engine, Arc<FakePaster>) {
        let paster = Arc::new(FakePaster::default());
        let stt = FakeStt(stt.map(str::to_owned).map_err(str::to_owned));
        let engine = Engine::new(
            Box::new(recorder),
            Box::new(stt),
            Box::new(UpperPolish),
            Box::new(paster.clone()),
            250,
            None,
        );
        (engine, paster)
    }
}

#[cfg(test)]
mod tests {
    use super::fakes::*;
    use super::*;

    fn next_transcript_or_error(rx: &Receiver<Event>) -> Event {
        loop {
            let e = rx.recv_timeout(Duration::from_secs(2)).expect("event");
            if matches!(e, Event::Transcript { .. } | Event::Error { .. }) {
                return e;
            }
        }
    }

    fn wait_ready(engine: &Engine) {
        let deadline = Instant::now() + Duration::from_secs(2);
        while engine.state() != State::Ready && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(engine.state(), State::Ready);
    }

    #[test]
    fn rewrite_pastes_and_saves_history_and_private_mode_never_calls_model() {
        struct Rewriter;
        impl Polisher for Rewriter {
            fn polish(&self, raw: &str) -> String {
                raw.into()
            }
            fn rewrite(&self, text: &str, _: &str) -> Result<String, String> {
                Ok(format!("rewritten {text}"))
            }
        }
        let path = std::env::temp_dir()
            .join(format!("scribe-rewrite-{}", std::process::id()))
            .join("history.jsonl");
        let _ = std::fs::remove_file(&path);
        let history = Arc::new(History::open(&path));
        let paster = Arc::new(FakePaster::default());
        let engine = Engine::new(
            Box::new(FakeRecorder::default()),
            Box::new(FakeStt(Ok(String::new()))),
            Box::new(Rewriter),
            Box::new(paster.clone()),
            250,
            Some(history.clone()),
        );
        let rx = engine.subscribe();
        let preset = crate::rewrite::Preset {
            name: "Shorter".into(),
            instruction: "Shorten".into(),
            description: None,
        };
        engine
            .rewrite("text".into(), preset.clone(), "app".into(), true, || true)
            .unwrap();
        assert!(matches!(next_transcript_or_error(&rx), Event::Error { .. }));
        assert!(paster.0.lock().unwrap().is_empty());
        engine
            .rewrite("text".into(), preset, "app".into(), false, || true)
            .unwrap();
        assert!(matches!(
            next_transcript_or_error(&rx),
            Event::Transcript { pasted: true, .. }
        ));
        wait_ready(&engine);
        assert_eq!(*paster.0.lock().unwrap(), ["rewritten text"]);
        let page = history.page(10, None, Some("rewrite"));
        assert_eq!(page.items[0].preset.as_deref(), Some("Shorter"));
        assert_eq!(page.items[0].raw_text, "text");
    }

    #[test]
    fn a_remote_take_is_polished_and_saved_and_never_pasted() {
        let path = std::env::temp_dir()
            .join(format!("scribe-remote-{}", std::process::id()))
            .join("history.jsonl");
        let _ = std::fs::remove_file(&path);
        let history = Arc::new(History::open(&path));
        let paster = Arc::new(FakePaster::default());
        let engine = Engine::new(
            Box::new(FakeRecorder::default()),
            Box::new(FakeStt(Ok("hello phone".into()))),
            Box::new(UpperPolish),
            Box::new(paster.clone()),
            250,
            Some(history.clone()),
        );
        let audio = EncodedAudio {
            bytes: vec![1],
            mime: "audio/mp4",
            file_name: "audio.m4a",
            duration_ms: 1000,
            pcm: Vec::new(),
        };
        let take = engine.dictate_audio(&audio).unwrap();
        assert_eq!(take.text, "HELLO PHONE");
        assert_eq!(take.raw, "hello phone");
        assert!(paster.0.lock().unwrap().is_empty());
        assert_eq!(engine.state(), State::Ready);
        let page = history.page(10, None, None);
        assert_eq!(page.items[0].cleaned_text, "HELLO PHONE");
        assert_eq!(page.items[0].app, REMOTE_APP);
    }

    #[test]
    fn rewrite_goes_to_the_clipboard_when_the_window_is_gone() {
        struct Copier(Mutex<Vec<String>>);
        impl Paster for Arc<Copier> {
            fn paste(&self, _: &str) -> bool {
                panic!("must not paste into the wrong window")
            }
            fn copy(&self, text: &str) -> bool {
                self.0.lock().unwrap().push(text.to_owned());
                true
            }
        }
        struct Rewriter;
        impl Polisher for Rewriter {
            fn polish(&self, raw: &str) -> String {
                raw.into()
            }
            fn rewrite(&self, text: &str, _: &str) -> Result<String, String> {
                Ok(format!("rewritten {text}"))
            }
        }
        let copier = Arc::new(Copier(Mutex::default()));
        let engine = Engine::new(
            Box::new(FakeRecorder::default()),
            Box::new(FakeStt(Ok(String::new()))),
            Box::new(Rewriter),
            Box::new(copier.clone()),
            250,
            None,
        );
        let rx = engine.subscribe();
        let preset = crate::rewrite::Preset {
            name: "Shorter".into(),
            instruction: "Shorten".into(),
            description: None,
        };
        engine
            .rewrite("text".into(), preset, String::new(), false, || false)
            .unwrap();
        assert!(
            matches!(next_transcript_or_error(&rx), Event::Error { message, .. } if message.contains("clipboard"))
        );
        wait_ready(&engine);
        assert_eq!(*copier.0.lock().unwrap(), ["rewritten text"]);
    }

    #[test]
    fn rewrite_runs_while_dictation_records() {
        struct Slow;
        impl Polisher for Slow {
            fn polish(&self, raw: &str) -> String {
                raw.into()
            }
            fn rewrite(&self, text: &str, _: &str) -> Result<String, String> {
                std::thread::sleep(Duration::from_millis(100));
                Ok(format!("rewritten {text}"))
            }
        }
        let paster = Arc::new(FakePaster::default());
        let engine = Engine::new(
            Box::new(FakeRecorder::default()),
            Box::new(FakeStt(Ok("spoken".into()))),
            Box::new(Slow),
            Box::new(paster.clone()),
            250,
            None,
        );
        let rx = engine.subscribe();
        assert_eq!(engine.start(Mode::Toggle, None), Ok(State::Listening));
        let preset = crate::rewrite::Preset {
            name: "Shorter".into(),
            instruction: "Shorten".into(),
            description: None,
        };
        assert_eq!(
            engine.rewrite("text".into(), preset.clone(), String::new(), false, || true),
            Ok(State::Listening)
        );
        assert!(engine
            .rewrite("again".into(), preset, String::new(), false, || true)
            .is_err());
        assert!(matches!(
            next_transcript_or_error(&rx),
            Event::Transcript { pasted: true, .. }
        ));
        assert_eq!(engine.state(), State::Listening);
        assert_eq!(*paster.0.lock().unwrap(), ["rewritten text"]);
    }

    #[test]
    fn cancelled_rewrite_never_pastes_and_a_new_one_works() {
        struct Slow;
        impl Polisher for Slow {
            fn polish(&self, raw: &str) -> String {
                raw.into()
            }
            fn rewrite(&self, text: &str, _: &str) -> Result<String, String> {
                std::thread::sleep(Duration::from_millis(150));
                Ok(format!("rewritten {text}"))
            }
        }
        let paster = Arc::new(FakePaster::default());
        let engine = Engine::new(
            Box::new(FakeRecorder::default()),
            Box::new(FakeStt(Ok(String::new()))),
            Box::new(Slow),
            Box::new(paster.clone()),
            250,
            None,
        );
        let preset = crate::rewrite::Preset {
            name: "Shorter".into(),
            instruction: "Shorten".into(),
            description: None,
        };
        assert!(!engine.cancel_rewrite());
        engine
            .rewrite("old".into(), preset.clone(), String::new(), false, || true)
            .unwrap();
        assert!(engine.cancel_rewrite());
        assert!(!engine.rewriting());
        engine
            .rewrite("new".into(), preset, String::new(), false, || true)
            .unwrap();
        std::thread::sleep(Duration::from_millis(400));
        assert_eq!(*paster.0.lock().unwrap(), ["rewritten new"]);
        assert!(!engine.rewriting());
    }

    #[test]
    fn rewrite_failure_does_not_paste() {
        let (engine, paster) = engine(FakeRecorder::default(), Ok(""));
        let rx = engine.subscribe();
        let preset = crate::rewrite::Preset {
            name: "test".into(),
            instruction: "test".into(),
            description: None,
        };
        engine
            .rewrite("text".into(), preset, String::new(), false, || true)
            .unwrap();
        assert!(matches!(next_transcript_or_error(&rx), Event::Error { .. }));
        wait_ready(&engine);
        assert!(paster.0.lock().unwrap().is_empty());
    }

    fn history_engine(name: &str) -> (Engine, Arc<History>, std::path::PathBuf) {
        let dir =
            std::env::temp_dir().join(format!("scribe-eng-hist-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("history.jsonl");
        let history = Arc::new(History::open(&path));
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            }),
            Box::new(FakeStt(Ok("hello world".into()))),
            Box::new(UpperPolish),
            Box::new(Arc::new(FakePaster::default())),
            250,
            Some(history.clone()),
        );
        (engine, history, path)
    }

    #[test]
    fn a_take_every_provider_failed_is_kept_and_a_retry_saves_and_copies_it() {
        struct Flaky(AtomicBool);
        impl Transcriber for Flaky {
            fn private_mode(&self) -> bool {
                false
            }
            fn transcribe(&self, _: &EncodedAudio) -> Result<Transcription, String> {
                if self.0.swap(false, Ordering::SeqCst) {
                    return Err("Could not reach Groq.".into());
                }
                Ok(Transcription {
                    text: "hello again".into(),
                    engine: SttEngine::Groq,
                    private: false,
                    source: "deepgram/nova-3".into(),
                })
            }
        }
        #[derive(Default)]
        struct Copies(Mutex<Vec<String>>);
        impl Paster for Arc<Copies> {
            fn paste(&self, _: &str) -> bool {
                false
            }
            fn copy(&self, text: &str) -> bool {
                self.0.lock().unwrap().push(text.to_owned());
                true
            }
        }
        let dir = std::env::temp_dir().join(format!("scribe-eng-retry-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let history = Arc::new(History::open(&dir.join("history.jsonl")));
        let copies = Arc::new(Copies::default());
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            }),
            Box::new(Flaky(AtomicBool::new(true))),
            Box::new(UpperPolish),
            Box::new(copies.clone()),
            250,
            Some(history.clone()),
        )
        .with_failed_store(crate::failed::FailedStore::new(&dir.join("failed")));
        let store = crate::failed::FailedStore::new(&dir.join("failed"));
        assert_eq!(engine.retry(None), Ok(None));
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        engine.stop(true).unwrap();
        match next_history_or_error(&rx) {
            Event::Error { code, message, .. } => {
                assert_eq!(code, "stt_error");
                assert!(message.contains("Retry it in Scribe"), "{message}");
            }
            e => panic!("{e:?}"),
        }
        wait_ready(&engine);
        assert_eq!(store.count(), 1);
        assert_eq!(engine.retry(None), Ok(Some(State::Processing)));
        match next_history_or_error(&rx) {
            Event::History { item } => {
                assert_eq!(item.cleaned_text, "HELLO AGAIN");
                assert_eq!(item.stt, "deepgram/nova-3");
            }
            e => panic!("{e:?}"),
        }
        wait_ready(&engine);
        assert_eq!(store.count(), 0);
        assert_eq!(*copies.0.lock().unwrap(), ["HELLO AGAIN"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Speech-to-text that answers from a list, and says which calls had to stay on the device.
    struct Script(
        Mutex<Vec<Result<&'static str, &'static str>>>,
        Mutex<Vec<bool>>,
    );
    impl Script {
        fn answer(&self, private: bool) -> Result<Transcription, String> {
            self.1.lock().unwrap().push(private);
            let next = self.0.lock().unwrap().remove(0);
            next.map_err(str::to_owned).map(|text| Transcription {
                text: text.into(),
                engine: SttEngine::Groq,
                private,
                source: "fake/stt".into(),
            })
        }
    }
    impl Transcriber for Script {
        fn private_mode(&self) -> bool {
            false
        }
        fn transcribe(&self, _: &EncodedAudio) -> Result<Transcription, String> {
            self.answer(false)
        }
        fn transcribe_private(&self, _: &EncodedAudio) -> Result<Transcription, String> {
            self.answer(true)
        }
    }

    /// An engine with a store and one second of voice per take.
    fn keeping_engine(
        name: &str,
        answers: Vec<Result<&'static str, &'static str>>,
    ) -> (Engine, Arc<Script>, PathBuf) {
        let dir = std::env::temp_dir().join(format!("scribe-keep-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let script = Arc::new(Script(Mutex::new(answers), Mutex::default()));
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 1000,
                pcm: vec![0.2; 16_000],
                ..Default::default()
            }),
            Box::new(script.clone()),
            Box::new(UpperPolish),
            Box::new(Arc::new(FakePaster::default())),
            250,
            Some(Arc::new(History::open(&dir.join("history.jsonl")))),
        )
        .with_failed_store(crate::failed::FailedStore::new(&dir.join("failed")));
        (engine, script, dir)
    }

    fn files(dir: &std::path::Path) -> usize {
        std::fs::read_dir(dir.join("failed")).map_or(0, |d| d.count())
    }

    #[test]
    fn a_take_is_on_disk_while_it_records_and_leaves_no_file_when_it_works() {
        let (engine, _, dir) = keeping_engine("happy", vec![Ok("hello")]);
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        assert_eq!(files(&dir), 1);
        engine.stop(false).unwrap();
        assert!(matches!(next_history_or_error(&rx), Event::History { .. }));
        wait_ready(&engine);
        assert_eq!(files(&dir), 0);
        // The user pressed Escape: nothing is kept.
        engine.start(Mode::Toggle, None).unwrap();
        engine.cancel();
        assert_eq!(files(&dir), 0);
    }

    #[test]
    fn a_voice_with_no_words_back_is_kept_and_a_failed_retry_keeps_it() {
        let (engine, _, _) =
            keeping_engine("empty", vec![Ok(""), Ok(" "), Err("Offline."), Ok("hi")]);
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        engine.stop(false).unwrap();
        for _ in 0..3 {
            assert!(matches!(next_history_or_error(&rx), Event::Error { .. }));
            wait_ready(&engine);
            let id = engine.failed().unwrap().list()[0].id.clone();
            assert_eq!(engine.retry(Some(&id)), Ok(Some(State::Processing)));
        }
        assert!(matches!(next_history_or_error(&rx), Event::History { .. }));
        wait_ready(&engine);
        assert!(engine.failed().unwrap().list().is_empty());
    }

    #[test]
    fn a_private_take_is_kept_and_its_retry_never_uses_the_cloud() {
        let (engine, script, _) = keeping_engine("private", vec![Err("No model."), Ok("secret")]);
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        // Private mode was on when the take started, and it is off now.
        engine.0.inner.lock().unwrap().private = true;
        engine.stop(false).unwrap();
        assert!(matches!(next_history_or_error(&rx), Event::Error { .. }));
        wait_ready(&engine);
        assert!(engine.failed().unwrap().list()[0].private);
        engine.retry(None).unwrap();
        match next_history_or_error(&rx) {
            Event::History { item } => assert_eq!(item.private, Some(true)),
            e => panic!("{e:?}"),
        }
        assert_eq!(*script.1.lock().unwrap(), [true, true]);
    }

    #[test]
    fn audio_stays_when_the_history_cannot_be_written() {
        let (engine, _, dir) = keeping_engine("full-disk", vec![Ok("hello")]);
        std::fs::create_dir_all(dir.join("history.jsonl")).unwrap();
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        engine.stop(false).unwrap();
        match next_history_or_error(&rx) {
            Event::Error { code, .. } => assert_eq!(code, "store_error"),
            e => panic!("{e:?}"),
        }
        assert_eq!(engine.failed().unwrap().count(), 1);
    }

    #[test]
    fn a_cut_off_take_is_announced_once_after_a_restart() {
        let (engine, _, dir) = keeping_engine("cut-off", vec![]);
        std::fs::create_dir_all(dir.join("failed")).unwrap();
        std::fs::write(dir.join("failed/1000.part"), vec![1u8; 64_000]).unwrap();
        let rx = engine.subscribe();
        engine.recover_cut_off(2000);
        engine.recover_cut_off(2000);
        assert_eq!(engine.failed().unwrap().list()[0].duration_ms, 2000);
        match rx.try_recv() {
            Ok(Event::Error { message, .. }) => assert!(message.contains("Retry it in Scribe")),
            e => panic!("{e:?}"),
        }
        assert!(rx.try_recv().is_err());
    }

    fn next_history_or_error(rx: &Receiver<Event>) -> Event {
        loop {
            let e = rx.recv_timeout(Duration::from_secs(2)).expect("event");
            if matches!(e, Event::History { .. } | Event::Error { .. }) {
                return e;
            }
        }
    }

    #[test]
    fn a_transcript_is_saved_and_announced_as_history() {
        let (engine, history, _) = history_engine("saved");
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        engine.stop(false).unwrap();
        match next_history_or_error(&rx) {
            Event::History { item } => {
                assert_eq!(
                    (
                        item.mode.as_str(),
                        item.raw_text.as_str(),
                        item.cleaned_text.as_str()
                    ),
                    ("toggle", "hello world", "HELLO WORLD")
                );
                assert_eq!((item.words, item.pasted), (2, false));
                assert_eq!(item.private, Some(true));
                assert!(item.metrics.total_ms >= item.metrics.transcribe_ms);
                // The serving speech provider is saved with the line.
                assert_eq!(item.stt, "fake/stt");
            }
            e => panic!("{e:?}"),
        }
        wait_ready(&engine);
        assert_eq!(history.page(10, None, None).items.len(), 1);
    }

    #[test]
    fn the_app_in_front_at_start_is_saved_with_the_item() {
        let (engine, history, _) = history_engine("app");
        let engine = engine.with_foreground(|| "Code.exe".into());
        let rx = engine.subscribe();
        engine.start(Mode::Hold, None).unwrap();
        engine.stop(false).unwrap();
        match next_history_or_error(&rx) {
            Event::History { item } => assert_eq!(item.app, "Code.exe"),
            e => panic!("{e:?}"),
        }
        wait_ready(&engine);
        assert_eq!(history.page(1, None, None).items[0].app, "Code.exe");
    }

    #[test]
    fn a_failed_save_reports_store_error() {
        let (engine, _, path) = history_engine("fails");
        // A folder where the file should be makes the append fail.
        std::fs::create_dir_all(&path).unwrap();
        let rx = engine.subscribe();
        engine.start(Mode::Hold, None).unwrap();
        engine.stop(false).unwrap();
        match next_history_or_error(&rx) {
            Event::Error { code, .. } => assert_eq!(code, "store_error"),
            e => panic!("{e:?}"),
        }
        wait_ready(&engine);
    }

    #[test]
    fn happy_path_polishes_and_pastes() {
        let (engine, paster) = engine(
            FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            },
            Ok("hello world"),
        );
        let rx = engine.subscribe();
        assert_eq!(
            engine.start(Mode::Hold, Some(Instant::now())),
            Ok(State::Listening)
        );
        assert_eq!(engine.mode(), Some(Mode::Hold));
        assert_eq!(engine.stop(true), Ok(State::Processing));
        match next_transcript_or_error(&rx) {
            Event::Transcript {
                text,
                raw,
                pasted,
                duration_ms,
                ..
            } => {
                assert_eq!(
                    (text.as_str(), raw.as_str(), pasted, duration_ms),
                    ("HELLO WORLD", "hello world", true, 1000)
                );
            }
            e => panic!("{e:?}"),
        }
        assert_eq!(*paster.0.lock().unwrap(), vec!["HELLO WORLD"]);
        assert!(engine.last_hotkey_latency().is_some());
        wait_ready(&engine);
    }

    #[test]
    fn state_events_in_order() {
        let (engine, _) = engine(
            FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            },
            Ok("x"),
        );
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        engine.stop(false).unwrap();
        let states: Vec<State> =
            std::iter::from_fn(|| rx.recv_timeout(Duration::from_secs(2)).ok())
                .filter_map(|e| {
                    if let Event::State { state, .. } = e {
                        Some(state)
                    } else {
                        None
                    }
                })
                .take(3)
                .collect();
        assert_eq!(
            states,
            vec![State::Listening, State::Processing, State::Ready]
        );
    }

    #[test]
    fn wrong_state_is_rejected() {
        let (engine, _) = engine(
            FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            },
            Ok("x"),
        );
        assert_eq!(
            engine.stop(true),
            Err(EngineError::InvalidState(State::Ready))
        );
        engine.start(Mode::Hold, None).unwrap();
        assert_eq!(
            engine.start(Mode::Hold, None),
            Err(EngineError::InvalidState(State::Listening))
        );
    }

    #[test]
    fn mic_failure_reports_and_allows_retry() {
        let (engine, _) = engine(
            FakeRecorder {
                fail_start: true,
                ..Default::default()
            },
            Ok("x"),
        );
        let rx = engine.subscribe();
        assert_eq!(engine.start(Mode::Hold, None), Ok(State::MicError));
        let got: Vec<Event> = rx.try_iter().collect();
        assert!(got
            .iter()
            .any(|e| matches!(e, Event::Error { code, .. } if code == "mic_error")));
        assert_eq!(engine.start(Mode::Hold, None), Ok(State::MicError));
    }

    #[test]
    fn short_recording_is_dropped_without_stt() {
        let (engine, paster) = engine(
            FakeRecorder {
                duration_ms: 100,
                ..Default::default()
            },
            Ok("x"),
        );
        engine.start(Mode::Hold, None).unwrap();
        assert_eq!(engine.stop(true), Ok(State::Ready));
        assert!(paster.0.lock().unwrap().is_empty());
    }

    #[test]
    fn set_audio_changes_the_minimum_length_for_the_next_recording() {
        let (engine, paster) = engine(
            FakeRecorder {
                duration_ms: 300,
                ..Default::default()
            },
            Ok("x"),
        );
        engine.set_audio(&crate::config::AudioConfig {
            min_record_ms: 500,
            ..Default::default()
        });
        engine.start(Mode::Hold, None).unwrap();
        assert_eq!(engine.stop(true), Ok(State::Ready));
        assert!(paster.0.lock().unwrap().is_empty());
    }

    #[test]
    fn cancel_discards() {
        let (engine, paster) = engine(
            FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            },
            Ok("x"),
        );
        engine.start(Mode::Toggle, None).unwrap();
        engine.cancel();
        assert_eq!(engine.state(), State::Ready);
        assert!(paster.0.lock().unwrap().is_empty());
    }

    #[test]
    fn stt_failure_emits_error_and_returns_to_ready() {
        let (engine, paster) = engine(
            FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            },
            Err("401"),
        );
        let rx = engine.subscribe();
        engine.start(Mode::Hold, None).unwrap();
        engine.stop(true).unwrap();
        assert!(
            matches!(next_transcript_or_error(&rx), Event::Error { code, .. } if code == "stt_error")
        );
        assert!(paster.0.lock().unwrap().is_empty());
        wait_ready(&engine);
    }

    #[test]
    fn paste_false_does_not_paste() {
        let (engine, paster) = engine(
            FakeRecorder {
                duration_ms: 1000,
                ..Default::default()
            },
            Ok("x"),
        );
        let rx = engine.subscribe();
        engine.start(Mode::Hold, None).unwrap();
        engine.stop(false).unwrap();
        assert!(matches!(
            next_transcript_or_error(&rx),
            Event::Transcript { pasted: false, .. }
        ));
        assert!(paster.0.lock().unwrap().is_empty());
    }

    struct FakeLiveStreamer {
        partials: Vec<String>,
        final_result: Option<String>,
        cancelled: Arc<AtomicBool>,
    }

    struct FakeLiveSession {
        final_result: Option<String>,
        cancelled: Arc<AtomicBool>,
    }

    impl LiveSession for FakeLiveSession {
        fn finish(self: Box<Self>) -> Option<Transcription> {
            self.final_result.map(|text| Transcription {
                text,
                engine: SttEngine::Groq,
                private: false,
                source: "deepgram/nova-3".into(),
            })
        }
        fn cancel(self: Box<Self>) {
            self.cancelled.store(true, Ordering::Release);
        }
    }

    impl LiveStreamer for FakeLiveStreamer {
        fn start(&self, _rx: Receiver<Vec<f32>>, opts: LiveStart) -> Option<Box<dyn LiveSession>> {
            for p in &self.partials {
                (opts.on_partial)(p.clone());
            }
            Some(Box::new(FakeLiveSession {
                final_result: self.final_result.clone(),
                cancelled: self.cancelled.clone(),
            }))
        }
    }

    #[test]
    fn composer_capture_lease_streams_partials_and_suppresses_os_paste() {
        let paster = Arc::new(FakePaster::default());
        let cancelled = Arc::new(AtomicBool::new(false));
        let streamer = Arc::new(FakeLiveStreamer {
            partials: vec!["hello live".into()],
            final_result: Some("hello live world".into()),
            cancelled,
        });
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 900,
                ..Default::default()
            }),
            Box::new(FakeStt(Ok("batch fallback should not run".into()))),
            Box::new(UpperPolish),
            Box::new(paster.clone()),
            250,
            None,
        )
        .with_foreground(|| "Leonidas.exe".into())
        .with_live_streamer(streamer);

        engine.set_capture_lease(CaptureLeaseRequest {
            eligible: true,
            target_key: Some("env:thread-42".into()),
            keyterms: vec!["leonidas-app".into()],
        });

        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();

        // Must emit Partial with capture_target while listening.
        let mut saw_partial = false;
        let mut saw_listening = false;
        for _ in 0..4 {
            let ev = rx.recv_timeout(Duration::from_secs(1)).unwrap();
            match ev {
                Event::Partial {
                    text,
                    capture_target,
                    ..
                } => {
                    assert_eq!(text, "hello live");
                    assert_eq!(capture_target.as_deref(), Some("env:thread-42"));
                    saw_partial = true;
                }
                Event::State {
                    state: State::Listening,
                    capture_target,
                    ..
                } => {
                    assert_eq!(capture_target.as_deref(), Some("env:thread-42"));
                    saw_listening = true;
                }
                _ => {}
            }
            if saw_partial && saw_listening {
                break;
            }
        }
        assert!(saw_partial && saw_listening);

        // Stopping with paste=true must suppress Win32 Ctrl+V and emit polished streamed text.
        engine.stop(true).unwrap();
        let ev = next_transcript_or_error(&rx);
        match ev {
            Event::Transcript {
                text,
                pasted,
                capture_target,
                ..
            } => {
                assert_eq!(text, "HELLO LIVE WORLD");
                assert!(!pasted);
                assert_eq!(capture_target.as_deref(), Some("env:thread-42"));
            }
            other => panic!("expected Transcript, got {other:?}"),
        }
        assert!(paster.0.lock().unwrap().is_empty());
    }

    #[test]
    fn mid_take_private_mode_cancels_live_session_and_uses_local_stt() {
        struct TogglePrivateStt(Arc<AtomicBool>);
        impl Transcriber for TogglePrivateStt {
            fn private_mode(&self) -> bool {
                self.0.load(Ordering::Acquire)
            }
            fn transcribe(&self, _: &EncodedAudio) -> Result<Transcription, String> {
                Ok(Transcription {
                    text: "local private transcript".into(),
                    engine: SttEngine::Local,
                    private: true,
                    source: "local/whisper".into(),
                })
            }
        }

        let private_flag = Arc::new(AtomicBool::new(false));
        let cancelled = Arc::new(AtomicBool::new(false));
        let streamer = Arc::new(FakeLiveStreamer {
            partials: vec!["cloud partial".into()],
            final_result: Some("cloud text must be discarded".into()),
            cancelled: cancelled.clone(),
        });
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 900,
                ..Default::default()
            }),
            Box::new(TogglePrivateStt(private_flag.clone())),
            Box::new(UpperPolish),
            Box::new(Arc::new(FakePaster::default())),
            250,
            None,
        )
        .with_live_streamer(streamer);

        engine.set_capture_lease(CaptureLeaseRequest {
            eligible: true,
            target_key: Some("env:thread-private".into()),
            keyterms: Vec::new(),
        });

        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        // Flip Private Mode ON while the take is still recording.
        private_flag.store(true, Ordering::Release);
        engine.stop(false).unwrap();

        match next_transcript_or_error(&rx) {
            Event::Transcript { text, .. } => {
                assert_eq!(text, "LOCAL PRIVATE TRANSCRIPT");
            }
            other => panic!("expected Transcript, got {other:?}"),
        }
        assert!(
            cancelled.load(Ordering::Acquire),
            "cloud live session must be cancelled when Private Mode is enabled mid-take"
        );
    }

    #[test]
    fn live_stream_drop_falls_back_to_batch_transcriber() {
        let paster = Arc::new(FakePaster::default());
        let streamer = Arc::new(FakeLiveStreamer {
            partials: vec!["partial before drop".into()],
            final_result: None,
            cancelled: Arc::new(AtomicBool::new(false)),
        });
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 900,
                ..Default::default()
            }),
            Box::new(FakeStt(Ok("recovered from full audio".into()))),
            Box::new(UpperPolish),
            Box::new(paster.clone()),
            250,
            None,
        )
        .with_live_streamer(streamer);

        let rx = engine.subscribe();
        engine
            .start_with_capture(Mode::Toggle, None, Some(true), Some("env:t9".into()), None)
            .unwrap();
        claim(&engine, Some("env:t9"));
        engine.stop(true).unwrap();
        match next_transcript_or_error(&rx) {
            Event::Transcript {
                text,
                capture_target,
                pasted,
                ..
            } => {
                assert_eq!(text, "RECOVERED FROM FULL AUDIO");
                assert_eq!(capture_target.as_deref(), Some("env:t9"));
                assert!(!pasted);
            }
            other => panic!("expected Transcript, got {other:?}"),
        }
    }

    #[test]
    fn non_leonidas_foreground_ignores_stale_lease_and_pastes_normally() {
        let paster = Arc::new(FakePaster::default());
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 900,
                ..Default::default()
            }),
            Box::new(FakeStt(Ok("for chrome".into()))),
            Box::new(UpperPolish),
            Box::new(paster.clone()),
            250,
            None,
        )
        .with_foreground(|| "chrome.exe".into());

        engine.set_capture_lease(CaptureLeaseRequest {
            eligible: true,
            target_key: Some("env:thread-1".into()),
            keyterms: Vec::new(),
        });
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        engine.stop(true).unwrap();
        match next_transcript_or_error(&rx) {
            Event::Transcript {
                pasted,
                capture_target,
                ..
            } => {
                assert!(pasted);
                assert!(capture_target.is_none());
            }
            other => panic!("expected Transcript, got {other:?}"),
        }
        assert_eq!(paster.0.lock().unwrap().as_slice(), ["FOR CHROME"]);
    }

    #[test]
    fn cancel_aborts_live_session_and_blur_clears_lease() {
        let cancelled = Arc::new(AtomicBool::new(false));
        let streamer = Arc::new(FakeLiveStreamer {
            partials: Vec::new(),
            final_result: Some("unused".into()),
            cancelled: cancelled.clone(),
        });
        let paster = Arc::new(FakePaster::default());
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 900,
                ..Default::default()
            }),
            Box::new(FakeStt(Ok("after blur".into()))),
            Box::new(UpperPolish),
            Box::new(paster.clone()),
            250,
            None,
        )
        .with_live_streamer(streamer);

        engine.set_capture_lease(CaptureLeaseRequest {
            eligible: true,
            target_key: Some("env:t1".into()),
            keyterms: Vec::new(),
        });
        engine.start(Mode::Toggle, None).unwrap();
        engine.cancel();
        assert!(cancelled.load(Ordering::Acquire));

        // Window blur clears the lease immediately so the next hotkey pastes normally.
        engine.set_capture_lease(CaptureLeaseRequest {
            eligible: false,
            target_key: None,
            keyterms: Vec::new(),
        });
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        engine.stop(true).unwrap();
        assert!(matches!(
            next_transcript_or_error(&rx),
            Event::Transcript {
                pasted: true,
                capture_target: None,
                ..
            }
        ));
    }

    /// Keeps the live callbacks, so a test can send a partial after the user moved.
    struct HeldStreamer(Arc<Mutex<Option<LiveStart>>>);
    impl LiveStreamer for HeldStreamer {
        fn start(&self, _rx: Receiver<Vec<f32>>, opts: LiveStart) -> Option<Box<dyn LiveSession>> {
            *self.0.lock().unwrap() = Some(opts);
            None
        }
    }

    #[derive(Default)]
    struct Desk {
        pasted: Mutex<Vec<String>>,
        clipboard: Mutex<Vec<String>>,
    }
    impl Paster for Arc<Desk> {
        fn paste(&self, text: &str) -> bool {
            self.pasted.lock().unwrap().push(text.to_owned());
            true
        }
        fn copy(&self, text: &str) -> bool {
            self.clipboard.lock().unwrap().push(text.to_owned());
            true
        }
    }

    type Partials = Arc<Mutex<Option<LiveStart>>>;

    /// An engine with live preview, and a foreground app the test can change.
    fn follow_engine() -> (Engine, Arc<Desk>, Partials, Arc<Mutex<&'static str>>) {
        let desk = Arc::new(Desk::default());
        let partials = Partials::default();
        let front = Arc::new(Mutex::new("Leonidas.exe"));
        let read = front.clone();
        let engine = Engine::new(
            Box::new(FakeRecorder {
                duration_ms: 900,
                ..Default::default()
            }),
            Box::new(FakeStt(Ok("my idea".into()))),
            Box::new(UpperPolish),
            Box::new(desk.clone()),
            250,
            None,
        )
        .with_foreground(move || (*read.lock().unwrap()).to_owned())
        .with_live_streamer(Arc::new(HeldStreamer(partials.clone())));
        (engine, desk, partials, front)
    }

    fn claim(engine: &Engine, key: Option<&str>) {
        engine.set_capture_lease(CaptureLeaseRequest {
            eligible: key.is_some(),
            target_key: key.map(str::to_owned),
            keyterms: Vec::new(),
        });
    }

    #[test]
    fn composer_capture_follows_the_chat_in_front() {
        let (engine, desk, partials, _) = follow_engine();
        claim(&engine, Some("env:old"));
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        // A chat switch: the old composer clears its claim, then the new one claims.
        claim(&engine, None);
        claim(&engine, Some("env:new"));
        (partials.lock().unwrap().as_ref().unwrap().on_partial)("my".into());

        let mut targets = Vec::new();
        for _ in 0..3 {
            match rx.recv_timeout(Duration::from_secs(1)).unwrap() {
                Event::State { capture_target, .. } | Event::Partial { capture_target, .. } => {
                    targets.push(capture_target.unwrap())
                }
                other => panic!("unexpected {other:?}"),
            }
        }
        assert_eq!(targets, ["env:old", "env:new", "env:new"]);

        engine.stop(true).unwrap();
        match next_transcript_or_error(&rx) {
            Event::Transcript {
                pasted,
                capture_target,
                ..
            } => {
                assert!(!pasted);
                assert_eq!(capture_target.as_deref(), Some("env:new"));
            }
            other => panic!("expected Transcript, got {other:?}"),
        }
        assert!(desk.pasted.lock().unwrap().is_empty());
        assert_eq!(*desk.clipboard.lock().unwrap(), ["MY IDEA"]);
    }

    #[test]
    fn composer_take_stopped_in_another_app_pastes_there() {
        // The second case has a stale claim: the window blur has not arrived yet.
        for cleared in [true, false] {
            let (engine, desk, _, front) = follow_engine();
            claim(&engine, Some("env:old"));
            let rx = engine.subscribe();
            engine.start(Mode::Toggle, None).unwrap();
            if cleared {
                claim(&engine, None);
            }
            *front.lock().unwrap() = "chrome.exe";
            engine.stop(true).unwrap();
            assert!(matches!(
                next_transcript_or_error(&rx),
                Event::Transcript {
                    pasted: true,
                    capture_target: None,
                    ..
                }
            ));
            assert_eq!(*desk.pasted.lock().unwrap(), ["MY IDEA"]);
            assert_eq!(*desk.clipboard.lock().unwrap(), ["MY IDEA"]);
        }
    }

    #[test]
    fn composer_stop_button_keeps_the_take_without_a_claim() {
        let (engine, desk, ..) = follow_engine();
        claim(&engine, Some("env:old"));
        let rx = engine.subscribe();
        engine.start(Mode::Toggle, None).unwrap();
        claim(&engine, None);
        engine.stop(false).unwrap();
        assert!(matches!(
            next_transcript_or_error(&rx),
            Event::Transcript {
                pasted: false,
                capture_target: Some(t),
                ..
            } if t == "env:old"
        ));
        assert_eq!(*desk.clipboard.lock().unwrap(), ["MY IDEA"]);
    }
}
