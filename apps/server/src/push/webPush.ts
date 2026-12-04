// @effect-diagnostics nodeBuiltinImport:off - key files and signing are Node APIs.
// @effect-diagnostics globalDate:off - plain module; the clock is a parameter for tests.
// Web Push without a payload: the push service only wakes the phone, and the phone's service
// worker shows a fixed message. No chat text ever goes through Apple's or Google's servers, and
// no encryption code is needed. shortcut: no payload means no per-event text; add RFC 8291
// encryption if alerts must name the chat.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const SUBJECT = "https://github.com/ItzJsimp/leonidas-app";
const JWT_LIFETIME_S = 12 * 60 * 60;
const MAX_PHONES = 20;

interface VapidFile {
  readonly publicKey: string;
  readonly privateJwk: NodeCrypto.JsonWebKey;
}

const b64url = (input: Buffer | string): string => Buffer.from(input).toString("base64url");

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(NodeFS.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, value: unknown): void {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  NodeFS.writeFileSync(file, JSON.stringify(value), { mode: 0o600 });
}

/** The server's own key pair, made once. The public half is what a phone subscribes with. */
export function loadVapid(dir: string): VapidFile {
  const file = NodePath.join(dir, "vapid.json");
  const saved = readJson<VapidFile>(file);
  if (saved?.publicKey && saved.privateJwk) return saved;
  const { publicKey, privateKey } = NodeCrypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const jwk = publicKey.export({ format: "jwk" });
  const raw = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(jwk.x!, "base64url"),
    Buffer.from(jwk.y!, "base64url"),
  ]);
  const created = { publicKey: b64url(raw), privateJwk: privateKey.export({ format: "jwk" }) };
  writeJson(file, created);
  return created;
}

/** The `Authorization` value a push service wants: a signed token for its own origin. */
export function vapidAuthorization(vapid: VapidFile, endpoint: string, nowS: number): string {
  const claims = { aud: new URL(endpoint).origin, exp: nowS + JWT_LIFETIME_S, sub: SUBJECT };
  const unsigned = `${b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${b64url(
    JSON.stringify(claims),
  )}`;
  const signature = NodeCrypto.sign("sha256", Buffer.from(unsigned), {
    key: NodeCrypto.createPrivateKey({ key: vapid.privateJwk, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${unsigned}.${b64url(signature)}, k=${vapid.publicKey}`;
}

/** Only real push services may be called: https, and never a local or private address. */
export function isPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === "https:" &&
      url.hostname.includes(".") &&
      !/^(localhost|\d+\.\d+\.\d+\.\d+|\[.*\])$/u.test(url.hostname)
    );
  } catch {
    return false;
  }
}

export interface PushStore {
  readonly publicKey: string;
  readonly add: (endpoint: string) => void;
  readonly remove: (endpoint: string) => void;
  readonly count: () => number;
  /** Wakes every phone. A phone the push service no longer knows is dropped. */
  readonly notify: () => Promise<void>;
}

export function makePushStore(
  dir: string,
  send: typeof fetch = fetch,
  now: () => number = () => Date.now(),
  /** Called when a push service refuses a wake-up, so a broken setup shows in the log. */
  onRejected: (host: string, status: number) => void = () => {},
): PushStore {
  const vapid = loadVapid(dir);
  const file = NodePath.join(dir, "subscriptions.json");
  let endpoints = (readJson<string[]>(file) ?? []).filter(isPushEndpoint);
  const save = () => writeJson(file, endpoints);
  return {
    publicKey: vapid.publicKey,
    add: (endpoint) => {
      if (endpoints.includes(endpoint)) return;
      endpoints = [...endpoints, endpoint].slice(-MAX_PHONES);
      save();
    },
    remove: (endpoint) => {
      endpoints = endpoints.filter((known) => known !== endpoint);
      save();
    },
    count: () => endpoints.length,
    notify: async () => {
      const gone: string[] = [];
      await Promise.all(
        endpoints.map(async (endpoint) => {
          try {
            const response = await send(endpoint, {
              method: "POST",
              headers: {
                Authorization: vapidAuthorization(vapid, endpoint, Math.floor(now() / 1000)),
                TTL: "3600",
                Urgency: "high",
                "Content-Length": "0",
              },
              signal: AbortSignal.timeout(10_000),
            });
            if (response.status === 404 || response.status === 410) gone.push(endpoint);
            else if (response.status >= 300) onRejected(new URL(endpoint).host, response.status);
          } catch {
            // A phone that is offline or a push service that is down: the next alert tries again.
          }
        }),
      );
      if (gone.length > 0) {
        endpoints = endpoints.filter((known) => !gone.includes(known));
        save();
      }
    },
  };
}
