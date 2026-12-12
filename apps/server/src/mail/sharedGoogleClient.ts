import type { GoogleClient } from "../mailAutopilot/googleOAuth.ts";

/**
 * The Leonidas Google client that every install uses when the user saved none.
 * Google treats a desktop client's ID and secret as public values, so they may ship in the app.
 * Fill both strings from the Google Cloud "Desktop app" client (see ADR-0104). Empty means not set.
 */
const SHARED_CLIENT_ID = "";
const SHARED_CLIENT_SECRET = "";

export const sharedGoogleClient: GoogleClient | null = SHARED_CLIENT_ID
  ? { id: SHARED_CLIENT_ID, secret: SHARED_CLIENT_SECRET }
  : null;
