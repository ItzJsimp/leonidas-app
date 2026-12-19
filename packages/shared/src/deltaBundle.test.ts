// @effect-diagnostics nodeBuiltinImport:off - the test makes a throwaway key pair with Node crypto.
import * as NodeCrypto from "node:crypto";
import { describe, expect, it } from "vite-plus/test";

import { classifyChange, makeManifest, verifyDelta } from "./deltaBundle.ts";

const keys = () => {
  const pair = NodeCrypto.generateKeyPairSync("ed25519");
  return {
    privateKeyPem: pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKeyPem: pair.publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
};
const bytes = new TextEncoder().encode("bundle bytes");

describe("verifyDelta", () => {
  const { privateKeyPem, publicKeyPem } = keys();
  const manifest = makeManifest(
    { version: "0.125.0", nativeBase: "0.124.0", bytes },
    privateKeyPem,
  );

  it("accepts a signed bundle", () => {
    expect(verifyDelta({ manifest, bytes, publicKeyPem })).toEqual({ ok: true });
  });

  it("rejects changed bytes before it checks the signature", () => {
    const tampered = new TextEncoder().encode("bundle bytez");
    expect(verifyDelta({ manifest, bytes: tampered, publicKeyPem })).toEqual({
      ok: false,
      reason: "digest mismatch",
    });
    expect(verifyDelta({ manifest, bytes: new Uint8Array(3), publicKeyPem })).toEqual({
      ok: false,
      reason: "size mismatch",
    });
  });

  it("rejects a changed version, a changed base and another key", () => {
    expect(
      verifyDelta({ manifest: { ...manifest, version: "9.9.9" }, bytes, publicKeyPem }),
    ).toEqual({
      ok: false,
      reason: "bad signature",
    });
    expect(
      verifyDelta({ manifest: { ...manifest, nativeBase: "0.1.0" }, bytes, publicKeyPem }),
    ).toEqual({
      ok: false,
      reason: "bad signature",
    });
    expect(verifyDelta({ manifest, bytes, publicKeyPem: keys().publicKeyPem })).toEqual({
      ok: false,
      reason: "bad signature",
    });
  });
});

describe("classifyChange", () => {
  it("treats web and server edits as js-only", () => {
    expect(classifyChange(["apps/web/src/a.tsx", "apps/server/src/b.ts", "package.json"])).toBe(
      "js-only",
    );
  });
  it("sends desktop, native, scribe and lockfile edits to a full installer", () => {
    for (const path of [
      "apps/desktop/src/main.ts",
      "native/x/lib.rs",
      "services/scribe-engine/a.rs",
      "pnpm-lock.yaml",
    ]) {
      expect(classifyChange(["apps/web/src/a.tsx", path])).toBe("native");
    }
  });
});
