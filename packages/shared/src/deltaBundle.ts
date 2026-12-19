// @effect-diagnostics nodeBuiltinImport:off - signing and checking a release bundle uses Node's built-in crypto.
import * as NodeCrypto from "node:crypto";

/** What a delta bundle claims about itself. `signature` covers every other field. */
export interface DeltaManifest {
  /** Release the bundle belongs to, such as 0.125.0. */
  readonly version: string;
  /** Installer version whose native files the bundle runs on. */
  readonly nativeBase: string;
  /** Hex SHA-512 of the archive bytes. */
  readonly sha512: string;
  readonly size: number;
  /** Base64 Ed25519 signature of the fields above. */
  readonly signature: string;
}

const signedText = (m: Omit<DeltaManifest, "signature">) =>
  ["leonidas-delta-v1", m.version, m.nativeBase, m.sha512, String(m.size)].join("\n");

export const sha512Hex = (bytes: Uint8Array) =>
  NodeCrypto.createHash("sha512").update(bytes).digest("hex");

export function makeManifest(
  input: { readonly version: string; readonly nativeBase: string; readonly bytes: Uint8Array },
  privateKeyPem: string,
): DeltaManifest {
  const unsigned = {
    version: input.version,
    nativeBase: input.nativeBase,
    sha512: sha512Hex(input.bytes),
    size: input.bytes.byteLength,
  };
  const signature = NodeCrypto.sign(
    null,
    Buffer.from(signedText(unsigned)),
    NodeCrypto.createPrivateKey(privateKeyPem),
  ).toString("base64");
  return { ...unsigned, signature };
}

export type DeltaVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Checks size, digest and signature, in that order. Nothing is unpacked before this says ok. */
export function verifyDelta(input: {
  readonly manifest: DeltaManifest;
  readonly bytes: Uint8Array;
  readonly publicKeyPem: string;
}): DeltaVerdict {
  const { manifest, bytes } = input;
  if (bytes.byteLength !== manifest.size) return { ok: false, reason: "size mismatch" };
  if (sha512Hex(bytes) !== manifest.sha512) return { ok: false, reason: "digest mismatch" };
  try {
    const valid = NodeCrypto.verify(
      null,
      Buffer.from(signedText(manifest)),
      NodeCrypto.createPublicKey(input.publicKeyPem),
      Buffer.from(manifest.signature, "base64"),
    );
    return valid ? { ok: true } : { ok: false, reason: "bad signature" };
  } catch {
    return { ok: false, reason: "bad signature" };
  }
}

// A change to any of these needs a full installer. Dependencies come from the installed app, so a
// lockfile change counts too. package.json files are left out: a version bump must not force a full build.
const NATIVE_PATHS = [
  /^apps\/desktop\//,
  /^services\//,
  /^native\//,
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /^electron-builder/,
];

export function classifyChange(changedPaths: ReadonlyArray<string>): "js-only" | "native" {
  return changedPaths.some((p) => NATIVE_PATHS.some((re) => re.test(p))) ? "native" : "js-only";
}
