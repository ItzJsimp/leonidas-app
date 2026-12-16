//! v1.10: dictation and rewrite for another device, for example the phone web app.
//! Both need the cloud: the offline model reads only the recorder's own samples.

use crate::engine::{EncodedAudio, Engine};
use crate::http::{body, error, json, MAX_BODY};
use crate::rewrite;
use crate::settings::Settings;
use serde::Deserialize;
use std::io::Read;
use tiny_http::{Method, Request};

/// Under the 25 MB that Groq accepts for one file.
const MAX_AUDIO: usize = 24 * 1024 * 1024;

#[derive(Deserialize)]
struct RewriteRequest {
    text: String,
    preset: String,
}

fn split_url(request: &Request) -> (&str, &str) {
    request.url().split_once('?').unwrap_or((request.url(), ""))
}

pub fn owns(request: &Request) -> bool {
    matches!(split_url(request).0, "/v1/dictate" | "/v1/rewrite")
}

/// The largest body a path accepts.
pub fn body_limit(request: &Request) -> usize {
    if split_url(request).0 == "/v1/dictate" {
        MAX_AUDIO
    } else {
        MAX_BODY
    }
}

fn fail(request: Request, status: u16, code: &str, message: &str) {
    let value = serde_json::json!({ "error": code, "message": message });
    json(request, status, &value);
}

pub fn route(mut request: Request, engine: &Engine, settings: &Settings) {
    let dictate = split_url(&request).0 == "/v1/dictate";
    let config = settings.current();
    if !dictate && request.method() == &Method::Get {
        let presets: Vec<_> = rewrite::presets(&config)
            .iter()
            .map(|p| serde_json::json!({ "name": p.name, "description": rewrite::summary(p) }))
            .collect();
        return json(request, 200, &serde_json::json!({ "presets": presets }));
    }
    if request.method() != &Method::Post {
        return error(request, 405, "method_not_allowed");
    }
    if config.private_mode {
        let message =
            "Private mode is on. Turn it off in Scribe settings to use dictation and rewrite here.";
        return fail(request, 409, "private_mode", message);
    }
    if dictate {
        let Some(audio) = audio(&mut request) else {
            return error(request, 400, "bad_request");
        };
        return match engine.dictate_audio(&audio) {
            Ok(take) => json(request, 200, &take),
            Err(message) => fail(request, 502, "stt_error", &message),
        };
    }
    let Ok(command) = body::<RewriteRequest>(&mut request) else {
        return error(request, 400, "bad_request");
    };
    let preset = rewrite::presets(&config)
        .into_iter()
        .find(|p| p.name == command.preset);
    let Some(preset) = preset.filter(|_| !command.text.trim().is_empty()) else {
        return error(request, 400, "bad_request");
    };
    match engine.rewrite_text(&command.text, preset) {
        Ok(text) => json(request, 200, &serde_json::json!({ "text": text })),
        Err(message) => fail(request, 502, "rewrite_error", &message),
    }
}

/// The body is the audio file as the browser recorded it. `None` for an unknown type or no bytes.
fn audio(request: &mut Request) -> Option<EncodedAudio> {
    let content_type = request
        .headers()
        .iter()
        .find(|h| h.field.equiv("Content-Type"))?
        .value
        .as_str()
        .split(';')
        .next()?
        .trim()
        .to_ascii_lowercase();
    let (mime, file_name) = match content_type.as_str() {
        "audio/webm" => ("audio/webm", "audio.webm"),
        "audio/mp4" | "audio/m4a" => ("audio/mp4", "audio.m4a"),
        "audio/ogg" => ("audio/ogg", "audio.ogg"),
        "audio/wav" | "audio/x-wav" => ("audio/wav", "audio.wav"),
        _ => return None,
    };
    let duration_ms = split_url(request)
        .1
        .split('&')
        .find_map(|pair| pair.strip_prefix("durationMs="))
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    let mut bytes = Vec::new();
    request
        .as_reader()
        .take((MAX_AUDIO + 1) as u64)
        .read_to_end(&mut bytes)
        .ok()?;
    (!bytes.is_empty() && bytes.len() <= MAX_AUDIO).then_some(EncodedAudio {
        bytes,
        mime,
        file_name,
        duration_ms,
        pcm: Vec::new(),
    })
}
