// @effect-diagnostics nodeBuiltinImport:off - the test reads real key files.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { isPushEndpoint, loadVapid, makePushStore, vapidAuthorization } from "./webPush.ts";

const tmp = () => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "push-"));
const APPLE = "https://web.push.apple.com/abc";

describe("web push", () => {
  it("keeps one key pair and signs a token the public key verifies", () => {
    const vapid = loadVapid(tmp());
    const header = vapidAuthorization(vapid, `${APPLE}?x=1`, 1_000);
    const [h, c, s] = /t=([^,]+)/u.exec(header)![1]!.split(".") as [string, string, string];
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toMatchObject({
      aud: "https://web.push.apple.com",
      exp: 1_000 + 43_200,
    });
    const raw = Buffer.from(vapid.publicKey, "base64url");
    expect(raw.length).toBe(65);
    const key = NodeCrypto.createPublicKey({
      key: {
        kty: "EC",
        crv: "P-256",
        x: raw.subarray(1, 33).toString("base64url"),
        y: raw.subarray(33).toString("base64url"),
      },
      format: "jwk",
    });
    expect(
      NodeCrypto.verify(
        "sha256",
        Buffer.from(`${h}.${c}`),
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(s, "base64url"),
      ),
    ).toBe(true);
  });

  it("reuses the saved key pair", () => {
    const dir = tmp();
    expect(loadVapid(dir).publicKey).toBe(loadVapid(dir).publicKey);
  });

  it("accepts only public https push addresses", () => {
    expect(isPushEndpoint(APPLE)).toBe(true);
    expect(isPushEndpoint("http://web.push.apple.com/a")).toBe(false);
    expect(isPushEndpoint("https://localhost/a")).toBe(false);
    expect(isPushEndpoint("https://10.0.0.5/a")).toBe(false);
    expect(isPushEndpoint("nope")).toBe(false);
  });

  it("wakes each phone and drops one the service no longer knows", async () => {
    const dir = tmp();
    const calls: string[] = [];
    const send = (async (url: string) => {
      calls.push(url);
      return { status: url.endsWith("gone") ? 410 : 201 } as Response;
    }) as unknown as typeof fetch;
    const store = makePushStore(dir, send);
    store.add(APPLE);
    store.add("https://fcm.googleapis.com/gone");
    await store.notify();
    expect(calls).toHaveLength(2);
    expect(store.count()).toBe(1);
    expect(makePushStore(dir, send).count()).toBe(1);
  });

  it("reports a refusal that is not a gone phone", async () => {
    const send = (async () => ({ status: 403 }) as Response) as unknown as typeof fetch;
    const seen: Array<[string, number]> = [];
    const store = makePushStore(
      tmp(),
      send,
      () => 0,
      (host, status) => seen.push([host, status]),
    );
    store.add(APPLE);
    await store.notify();
    expect(seen).toEqual([[new URL(APPLE).host, 403]]);
    expect(store.count()).toBe(1);
  });
});
