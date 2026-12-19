/// <reference types="vite-plus/client" />

import type { DesktopBridge } from "@t3tools/contracts";

interface ImportMetaEnv {
  readonly VITE_HTTP_URL: string;
  /** "1" shows the consent dialogs on a dev server (first-run walks). */
  readonly VITE_SHOW_CONSENT?: string;
  /** "on" turns the Essential ping on (ADR-0108). Off until counsel confirms it. */
  readonly VITE_ESSENTIAL_PING?: string;
  readonly VITE_WS_URL: string;
  readonly VITE_HOSTED_APP_URL: string;
  readonly VITE_HOSTED_APP_CHANNEL: string;
  readonly VITE_CLERK_PUBLISHABLE_KEY: string;
  readonly VITE_CLERK_JWT_TEMPLATE: string;
  readonly VITE_CLERK_CLI_OAUTH_CLIENT_ID: string;
  readonly VITE_RELAY_OTLP_TRACES_URL: string;
  readonly T3CODE_DESKTOP_UPDATE_REPOSITORY: string;
  readonly APP_VERSION: string;
  readonly LEONIDAS_VERSION_LABEL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  interface Window {
    desktopBridge?: DesktopBridge;
  }
}
