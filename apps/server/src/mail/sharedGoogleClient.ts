import type { GoogleClient } from "../mailAutopilot/googleOAuth.ts";

declare const __LEONIDAS_BUILD_GOOGLE_CLIENT_ID__: string | undefined;
declare const __LEONIDAS_BUILD_GOOGLE_CLIENT_SECRET__: string | undefined;

/**
 * The Leonidas Google client that a release build uses when the user saved none.
 * The release workflow injects both values from repository secrets. They never sit in git.
 * A dev build has none, so Mail then needs LEONIDAS_GOOGLE_CLIENT_ID and _SECRET (see ADR-0104).
 */
const buildId =
  typeof __LEONIDAS_BUILD_GOOGLE_CLIENT_ID__ === "undefined"
    ? ""
    : __LEONIDAS_BUILD_GOOGLE_CLIENT_ID__.trim();
const buildSecret =
  typeof __LEONIDAS_BUILD_GOOGLE_CLIENT_SECRET__ === "undefined"
    ? ""
    : __LEONIDAS_BUILD_GOOGLE_CLIENT_SECRET__.trim();

export const sharedGoogleClient: GoogleClient | null =
  buildId && buildSecret ? { id: buildId, secret: buildSecret } : null;
