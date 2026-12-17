//! Minimal synchronous RFC 6455 WebSocket client (`ws://` and `wss://`) for live STT streaming.
//!
//! Built on `std::net::TcpStream` and the `rustls` + `webpki-roots` stack already locked by `ureq`,
//! adding zero new crates or async runtime.

use crate::backup::base64;
use rustls::pki_types::ServerName;
use rustls::{ClientConfig, ClientConnection, RootCertStore, StreamOwned};
use std::io::{self, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const WS_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WsMessage {
    Text(String),
    Binary(Vec<u8>),
}

#[derive(Debug)]
pub enum WsError {
    Timeout,
    Closed,
    Protocol(String),
    Io(io::Error),
}

impl std::fmt::Display for WsError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Timeout => write!(f, "WebSocket read timed out"),
            Self::Closed => write!(f, "WebSocket closed"),
            Self::Protocol(msg) => write!(f, "WebSocket protocol error: {msg}"),
            Self::Io(err) => write!(f, "WebSocket I/O error: {err}"),
        }
    }
}

impl From<io::Error> for WsError {
    fn from(err: io::Error) -> Self {
        match err.kind() {
            io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut => Self::Timeout,
            io::ErrorKind::UnexpectedEof | io::ErrorKind::ConnectionReset => Self::Closed,
            _ => Self::Io(err),
        }
    }
}

enum Transport {
    Plain(TcpStream),
    Tls(Box<StreamOwned<ClientConnection, TcpStream>>),
}

impl Transport {
    fn set_read_timeout(&self, dur: Option<Duration>) -> io::Result<()> {
        match self {
            Self::Plain(s) => s.set_read_timeout(dur),
            Self::Tls(s) => s.sock.set_read_timeout(dur),
        }
    }

    fn set_write_timeout(&self, dur: Option<Duration>) -> io::Result<()> {
        match self {
            Self::Plain(s) => s.set_write_timeout(dur),
            Self::Tls(s) => s.sock.set_write_timeout(dur),
        }
    }
}

impl Read for Transport {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        match self {
            Self::Plain(s) => s.read(buf),
            Self::Tls(s) => s.read(buf),
        }
    }
}

impl Write for Transport {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        match self {
            Self::Plain(s) => s.write(buf),
            Self::Tls(s) => s.write(buf),
        }
    }

    fn flush(&mut self) -> io::Result<()> {
        match self {
            Self::Plain(s) => s.flush(),
            Self::Tls(s) => s.flush(),
        }
    }
}

pub struct WsClient {
    io: Transport,
    /// Bytes read beyond the HTTP upgrade headers during handshake.
    buffered: Vec<u8>,
    buf_pos: usize,
    mask_state: u64,
}

impl WsClient {
    pub fn connect(
        url: &str,
        headers: &[(&str, &str)],
        connect_timeout: Duration,
    ) -> Result<Self, WsError> {
        let parsed = parse_ws_url(url)?;
        let addr = (parsed.host.as_str(), parsed.port)
            .to_socket_addrs()
            .map_err(WsError::Io)?
            .next()
            .ok_or_else(|| WsError::Protocol("could not resolve host".into()))?;
        let tcp = TcpStream::connect_timeout(&addr, connect_timeout).map_err(WsError::Io)?;
        let _ = tcp.set_nodelay(true);
        let _ = tcp.set_read_timeout(Some(connect_timeout));
        let _ = tcp.set_write_timeout(Some(connect_timeout));

        let mut io = if parsed.tls {
            let config = tls_config()?;
            let server_name = ServerName::try_from(parsed.host.clone())
                .map_err(|_| WsError::Protocol("invalid TLS host name".into()))?;
            let conn = ClientConnection::new(config, server_name)
                .map_err(|e| WsError::Protocol(format!("TLS init failed: {e}")))?;
            Transport::Tls(Box::new(StreamOwned::new(conn, tcp)))
        } else {
            Transport::Plain(tcp)
        };

        let key_bytes = next_nonce16();
        let key = base64(&key_bytes);
        let host_header =
            if (parsed.tls && parsed.port == 443) || (!parsed.tls && parsed.port == 80) {
                parsed.host.clone()
            } else {
                format!("{}:{}", parsed.host, parsed.port)
            };

        let mut req = format!(
            "GET {} HTTP/1.1\r\nHost: {}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {}\r\nSec-WebSocket-Version: 13\r\n",
            parsed.path_and_query, host_header, key
        );
        for (name, value) in headers {
            req.push_str(name);
            req.push_str(": ");
            req.push_str(value);
            req.push_str("\r\n");
        }
        req.push_str("\r\n");
        io.write_all(req.as_bytes()).map_err(WsError::Io)?;
        io.flush().map_err(WsError::Io)?;

        // Read HTTP 101 response headers without losing trailing frame bytes.
        let mut raw = Vec::with_capacity(1024);
        let mut chunk = [0u8; 1024];
        let header_end = loop {
            if let Some(pos) = find_header_end(&raw) {
                break pos;
            }
            if raw.len() > 16 * 1024 {
                return Err(WsError::Protocol("HTTP upgrade headers too large".into()));
            }
            let n = io.read(&mut chunk).map_err(WsError::from)?;
            if n == 0 {
                return Err(WsError::Closed);
            }
            raw.extend_from_slice(&chunk[..n]);
        };

        let header_text = std::str::from_utf8(&raw[..header_end])
            .map_err(|_| WsError::Protocol("non-UTF-8 HTTP response".into()))?;
        let mut lines = header_text.split("\r\n");
        let status = lines
            .next()
            .ok_or_else(|| WsError::Protocol("empty HTTP response".into()))?;
        if !status.contains(" 101 ") && !status.ends_with(" 101") {
            return Err(WsError::Protocol(format!("upgrade rejected: {status}")));
        }

        let expected_accept = websocket_accept(&key);
        let mut accept_ok = false;
        for line in lines {
            if let Some((name, val)) = line.split_once(':') {
                if name.trim().eq_ignore_ascii_case("sec-websocket-accept")
                    && val.trim() == expected_accept
                {
                    accept_ok = true;
                }
            }
        }
        if !accept_ok {
            return Err(WsError::Protocol("invalid Sec-WebSocket-Accept".into()));
        }

        let leftover = raw[header_end + 4..].to_vec();
        let seed = next_seed();
        Ok(Self {
            io,
            buffered: leftover,
            buf_pos: 0,
            mask_state: seed,
        })
    }

    pub fn set_read_timeout(&self, dur: Option<Duration>) -> Result<(), WsError> {
        self.io.set_read_timeout(dur).map_err(WsError::Io)
    }

    pub fn set_write_timeout(&self, dur: Option<Duration>) -> Result<(), WsError> {
        self.io.set_write_timeout(dur).map_err(WsError::Io)
    }

    pub fn send_text(&mut self, text: &str) -> Result<(), WsError> {
        self.send_frame(0x1, text.as_bytes())
    }

    pub fn send_binary(&mut self, data: &[u8]) -> Result<(), WsError> {
        self.send_frame(0x2, data)
    }

    pub fn send_close(&mut self) -> Result<(), WsError> {
        // Normal closure (1000)
        self.send_frame(0x8, &1000u16.to_be_bytes())
    }

    fn next_mask(&mut self) -> [u8; 4] {
        // xorshift64* for RFC 6455 client masking key.
        let mut x = self.mask_state;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.mask_state = x;
        let v = x.wrapping_mul(0x2545_F491_4F6C_DD1D);
        let bytes = (v as u32).to_be_bytes();
        if bytes == [0, 0, 0, 0] {
            [1, 2, 3, 4]
        } else {
            bytes
        }
    }

    fn send_frame(&mut self, opcode: u8, payload: &[u8]) -> Result<(), WsError> {
        let mask = self.next_mask();
        let mut frame = Vec::with_capacity(14 + payload.len());
        frame.push(0x80 | (opcode & 0x0F));
        let len = payload.len();
        if len < 126 {
            frame.push(0x80 | (len as u8));
        } else if len <= u16::MAX as usize {
            frame.push(0x80 | 126);
            frame.extend_from_slice(&(len as u16).to_be_bytes());
        } else {
            frame.push(0x80 | 127);
            frame.extend_from_slice(&(len as u64).to_be_bytes());
        }
        frame.extend_from_slice(&mask);
        for (i, &b) in payload.iter().enumerate() {
            frame.push(b ^ mask[i & 3]);
        }
        self.io.write_all(&frame).map_err(WsError::from)?;
        self.io.flush().map_err(WsError::from)
    }

    fn read_exact_bytes(&mut self, dst: &mut [u8]) -> Result<(), WsError> {
        let mut offset = 0;
        if self.buf_pos < self.buffered.len() {
            let avail = self.buffered.len() - self.buf_pos;
            let take = avail.min(dst.len());
            dst[..take].copy_from_slice(&self.buffered[self.buf_pos..self.buf_pos + take]);
            self.buf_pos += take;
            offset += take;
            if self.buf_pos == self.buffered.len() {
                self.buffered.clear();
                self.buf_pos = 0;
            }
        }
        while offset < dst.len() {
            match self.io.read(&mut dst[offset..]) {
                Ok(0) => return Err(WsError::Closed),
                Ok(n) => offset += n,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(e) => {
                    // If we already read a prefix of a frame before timing out, push it back so
                    // the next read does not corrupt framing.
                    if offset > 0 {
                        let mut prefix = dst[..offset].to_vec();
                        prefix.extend_from_slice(&self.buffered[self.buf_pos..]);
                        self.buffered = prefix;
                        self.buf_pos = 0;
                    }
                    return Err(WsError::from(e));
                }
            }
        }
        Ok(())
    }

    /// Reads the next data message (`Text` or `Binary`). Automatically answers `Ping` frames.
    /// Returns `Ok(None)` when the peer closes cleanly.
    pub fn read_message(&mut self) -> Result<Option<WsMessage>, WsError> {
        let mut fragmented_opcode: Option<u8> = None;
        let mut assembled: Vec<u8> = Vec::new();
        loop {
            let mut hdr = [0u8; 2];
            match self.read_exact_bytes(&mut hdr) {
                Ok(()) => {}
                Err(WsError::Closed) if fragmented_opcode.is_none() => return Ok(None),
                Err(e) => return Err(e),
            }
            let fin = (hdr[0] & 0x80) != 0;
            let opcode = hdr[0] & 0x0F;
            let masked = (hdr[1] & 0x80) != 0;
            let len_code = hdr[1] & 0x7F;
            let len: usize = match len_code {
                0..=125 => usize::from(len_code),
                126 => {
                    let mut b = [0u8; 2];
                    self.read_exact_bytes(&mut b)?;
                    usize::from(u16::from_be_bytes(b))
                }
                _ => {
                    let mut b = [0u8; 8];
                    self.read_exact_bytes(&mut b)?;
                    let v = u64::from_be_bytes(b);
                    usize::try_from(v)
                        .map_err(|_| WsError::Protocol("frame length overflow".into()))?
                }
            };
            if len > MAX_FRAME_BYTES || assembled.len().saturating_add(len) > MAX_FRAME_BYTES {
                return Err(WsError::Protocol("frame exceeds size limit".into()));
            }
            let mask_key = if masked {
                let mut m = [0u8; 4];
                self.read_exact_bytes(&mut m)?;
                Some(m)
            } else {
                None
            };
            let mut payload = vec![0u8; len];
            if len > 0 {
                self.read_exact_bytes(&mut payload)?;
            }
            if let Some(m) = mask_key {
                for (i, b) in payload.iter_mut().enumerate() {
                    *b ^= m[i & 3];
                }
            }
            match opcode {
                0x8 => {
                    let _ = self.send_frame(0x8, &[]);
                    return Ok(None);
                }
                0x9 => {
                    let _ = self.send_frame(0xA, &payload);
                }
                0xA => {}
                0x1 | 0x2 => {
                    if fin && fragmented_opcode.is_none() {
                        return if opcode == 0x1 {
                            String::from_utf8(payload)
                                .map(|s| Some(WsMessage::Text(s)))
                                .map_err(|_| WsError::Protocol("invalid UTF-8 text frame".into()))
                        } else {
                            Ok(Some(WsMessage::Binary(payload)))
                        };
                    }
                    fragmented_opcode = Some(opcode);
                    assembled.clear();
                    assembled.extend_from_slice(&payload);
                }
                0x0 => {
                    let Some(op) = fragmented_opcode else {
                        return Err(WsError::Protocol("unexpected continuation frame".into()));
                    };
                    assembled.extend_from_slice(&payload);
                    if fin {
                        let data = std::mem::take(&mut assembled);
                        return if op == 0x1 {
                            String::from_utf8(data)
                                .map(|s| Some(WsMessage::Text(s)))
                                .map_err(|_| WsError::Protocol("invalid UTF-8 text frame".into()))
                        } else {
                            Ok(Some(WsMessage::Binary(data)))
                        };
                    }
                }
                other => {
                    return Err(WsError::Protocol(format!("unsupported opcode {other}")));
                }
            }
        }
    }
}

struct ParsedUrl {
    tls: bool,
    host: String,
    port: u16,
    path_and_query: String,
}

fn parse_ws_url(url: &str) -> Result<ParsedUrl, WsError> {
    let (tls, rest, default_port) = if let Some(rest) = url.strip_prefix("wss://") {
        (true, rest, 443u16)
    } else if let Some(rest) = url.strip_prefix("ws://") {
        (false, rest, 80u16)
    } else {
        return Err(WsError::Protocol(
            "URL must start with ws:// or wss://".into(),
        ));
    };
    let (authority, path_and_query) = match rest.find('/') {
        Some(idx) => (&rest[..idx], rest[idx..].to_owned()),
        None => (rest, "/".to_owned()),
    };
    if authority.is_empty() {
        return Err(WsError::Protocol("missing host".into()));
    }
    let (host, port) = if let Some(bracket_end) = authority
        .strip_prefix('[')
        .and_then(|s| s.find(']').map(|i| (&s[..i], &s[i + 1..])))
    {
        let port = match bracket_end.1.strip_prefix(':') {
            Some(p) => p
                .parse::<u16>()
                .map_err(|_| WsError::Protocol("invalid port".into()))?,
            None if bracket_end.1.is_empty() => default_port,
            None => return Err(WsError::Protocol("invalid authority".into())),
        };
        (bracket_end.0.to_owned(), port)
    } else if let Some((h, p)) = authority.rsplit_once(':') {
        let port = p
            .parse::<u16>()
            .map_err(|_| WsError::Protocol("invalid port".into()))?;
        (h.to_owned(), port)
    } else {
        (authority.to_owned(), default_port)
    };
    if host.is_empty() {
        return Err(WsError::Protocol("missing host".into()));
    }
    Ok(ParsedUrl {
        tls,
        host,
        port,
        path_and_query,
    })
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

fn tls_config() -> Result<Arc<ClientConfig>, WsError> {
    static CONFIG: OnceLock<Result<Arc<ClientConfig>, String>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            let mut roots = RootCertStore::empty();
            roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
            let provider = Arc::new(rustls::crypto::ring::default_provider());
            ClientConfig::builder_with_provider(provider)
                .with_safe_default_protocol_versions()
                .map_err(|e| e.to_string())
                .map(|b| Arc::new(b.with_root_certificates(roots).with_no_client_auth()))
        })
        .clone()
        .map_err(WsError::Protocol)
}

fn next_seed() -> u64 {
    static COUNTER: AtomicU64 = AtomicU64::new(1);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let t = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0x9E37_79B9_7F4A_7C15);
    let v = t ^ n.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ (std::process::id() as u64);
    if v == 0 {
        0xCAFE_BABE_DEAD_BEEF
    } else {
        v
    }
}

fn next_nonce16() -> [u8; 16] {
    let a = next_seed().to_be_bytes();
    let b = next_seed().to_be_bytes();
    let mut out = [0u8; 16];
    out[..8].copy_from_slice(&a);
    out[8..].copy_from_slice(&b);
    out
}

pub(crate) fn websocket_accept(key: &str) -> String {
    let mut input = Vec::with_capacity(key.len() + WS_GUID.len());
    input.extend_from_slice(key.as_bytes());
    input.extend_from_slice(WS_GUID.as_bytes());
    base64(&sha1(&input))
}

/// RFC 3174 SHA-1 used exclusively for the RFC 6455 `Sec-WebSocket-Accept` handshake check.
fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x6745_2301;
    let mut h1: u32 = 0xEFCD_AB89;
    let mut h2: u32 = 0x98BA_DCFE;
    let mut h3: u32 = 0x1032_5476;
    let mut h4: u32 = 0xC3D2_E1F0;

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while padded.len() % 64 != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 80];
    for block in padded.as_chunks::<64>().0 {
        for (i, &chunk) in block.as_chunks::<4>().0.iter().enumerate() {
            w[i] = u32::from_be_bytes(chunk);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A82_7999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9_EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1B_BCDC),
                _ => (b ^ c ^ d, 0xCA62_C1D6),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    let mut out = [0u8; 20];
    out[0..4].copy_from_slice(&h0.to_be_bytes());
    out[4..8].copy_from_slice(&h1.to_be_bytes());
    out[8..12].copy_from_slice(&h2.to_be_bytes());
    out[12..16].copy_from_slice(&h3.to_be_bytes());
    out[16..20].copy_from_slice(&h4.to_be_bytes());
    out
}

#[cfg(test)]
pub(crate) mod test_helpers {
    use super::*;
    use std::net::TcpListener;

    pub(crate) fn accept_test_ws(listener: &TcpListener) -> (TcpStream, String) {
        let (mut stream, _) = listener.accept().unwrap();
        let mut req = Vec::new();
        let mut buf = [0u8; 1024];
        while !req.windows(4).any(|w| w == b"\r\n\r\n") {
            let n = stream.read(&mut buf).unwrap();
            assert!(n > 0);
            req.extend_from_slice(&buf[..n]);
        }
        let text = String::from_utf8_lossy(&req).into_owned();
        let key = text
            .lines()
            .find_map(|line| {
                let (k, v) = line.split_once(':')?;
                k.trim()
                    .eq_ignore_ascii_case("sec-websocket-key")
                    .then(|| v.trim().to_owned())
            })
            .expect("missing Sec-WebSocket-Key");
        let accept = websocket_accept(&key);
        let reply = format!(
            "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n"
        );
        stream.write_all(reply.as_bytes()).unwrap();
        stream.flush().unwrap();
        (stream, text)
    }

    pub(crate) fn read_client_frame(stream: &mut TcpStream) -> Option<(u8, Vec<u8>)> {
        let mut hdr = [0u8; 2];
        if stream.read_exact(&mut hdr).is_err() {
            return None;
        }
        let opcode = hdr[0] & 0x0F;
        let masked = (hdr[1] & 0x80) != 0;
        assert!(masked, "RFC 6455 requires client frames to be masked");
        let len: usize = match hdr[1] & 0x7F {
            n @ 0..=125 => usize::from(n),
            126 => {
                let mut b = [0u8; 2];
                stream.read_exact(&mut b).ok()?;
                usize::from(u16::from_be_bytes(b))
            }
            _ => {
                let mut b = [0u8; 8];
                stream.read_exact(&mut b).ok()?;
                u64::from_be_bytes(b) as usize
            }
        };
        let mut mask = [0u8; 4];
        stream.read_exact(&mut mask).ok()?;
        let mut payload = vec![0u8; len];
        if len > 0 {
            stream.read_exact(&mut payload).ok()?;
        }
        for (i, b) in payload.iter_mut().enumerate() {
            *b ^= mask[i & 3];
        }
        Some((opcode, payload))
    }

    pub(crate) fn write_server_frame(stream: &mut TcpStream, opcode: u8, payload: &[u8]) {
        let mut out = Vec::with_capacity(10 + payload.len());
        out.push(0x80 | (opcode & 0x0F));
        if payload.len() < 126 {
            out.push(payload.len() as u8);
        } else if payload.len() <= u16::MAX as usize {
            out.push(126);
            out.extend_from_slice(&(payload.len() as u16).to_be_bytes());
        } else {
            out.push(127);
            out.extend_from_slice(&(payload.len() as u64).to_be_bytes());
        }
        out.extend_from_slice(payload);
        stream.write_all(&out).unwrap();
        stream.flush().unwrap();
    }
}

#[cfg(test)]
mod tests {
    use super::test_helpers::*;
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn rfc6455_accept_vector() {
        assert_eq!(
            websocket_accept("dGhlIHNhbXBsZSBub25jZQ=="),
            "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
        );
    }

    #[test]
    fn handshake_binary_text_ping_and_close_round_trip() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut s, req) = accept_test_ws(&listener);
            assert!(req.contains("GET /v1/listen?model=nova-3 HTTP/1.1"));
            assert!(req.contains("Authorization: Token secret"));

            let (op, bin) = read_client_frame(&mut s).unwrap();
            assert_eq!(op, 0x2);
            assert_eq!(bin, vec![1, 2, 3, 4]);

            // Send a Ping; client must answer Pong automatically before delivering the text frame.
            write_server_frame(&mut s, 0x9, b"hi");
            write_server_frame(&mut s, 0x1, br#"{"ok":true}"#);

            let (op, pong) = read_client_frame(&mut s).unwrap();
            assert_eq!(op, 0xA);
            assert_eq!(pong, b"hi");

            let (op, txt) = read_client_frame(&mut s).unwrap();
            assert_eq!(op, 0x1);
            assert_eq!(txt, br#"{"type":"CloseStream"}"#);

            write_server_frame(&mut s, 0x8, &1000u16.to_be_bytes());
        });

        let mut client = WsClient::connect(
            &format!("ws://127.0.0.1:{port}/v1/listen?model=nova-3"),
            &[("Authorization", "Token secret")],
            Duration::from_secs(2),
        )
        .unwrap();
        client.send_binary(&[1, 2, 3, 4]).unwrap();
        assert_eq!(
            client.read_message().unwrap(),
            Some(WsMessage::Text(r#"{"ok":true}"#.into()))
        );
        client.send_text(r#"{"type":"CloseStream"}"#).unwrap();
        assert_eq!(client.read_message().unwrap(), None);
        server.join().unwrap();
    }
}
