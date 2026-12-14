import type {
  AuthBrowserSessionResult,
  AuthClientMetadata,
  AuthEnvironmentScope,
  AuthGrantScope,
  AuthPairingCredentialResult,
  ServerAuthSessionMethod,
  AuthSessionId,
  AuthSessionState,
} from "@t3tools/contracts";
import { EnvironmentHttpCommonError, PRIMARY_LOCAL_ENVIRONMENT_ID } from "@t3tools/contracts";
import type { EnvironmentHttpCommonError as EnvironmentHttpCommonErrorType } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { HttpClientError } from "effect/http";

import {
  getPairingTokenFromUrl,
  stripPairingTokenFromUrl as stripPairingTokenUrl,
} from "../../pairingUrl";

import { clearCachedPrimaryEnvironmentDescriptor } from "./descriptorCache";
import { PrimaryEnvironmentHttpClient } from "./httpClient";
import { runPrimaryHttp } from "../../lib/runtime";

const PrimaryEnvironmentRequestOperation = Schema.Literals([
  "fetch-session-state",
  "exchange-bootstrap-credential",
  "fetch-environment-descriptor",
  "create-pairing-credential",
  "list-pairing-links",
  "revoke-pairing-link",
  "list-client-sessions",
  "revoke-client-session",
  "revoke-other-client-sessions",
]);
type PrimaryEnvironmentRequestOperation = typeof PrimaryEnvironmentRequestOperation.Type;

export class PrimaryEnvironmentRequestError extends Schema.TaggedError<PrimaryEnvironmentRequestError>()(
  "PrimaryEnvironmentRequestError",
  {
    operation: PrimaryEnvironmentRequestOperation,
    status: Schema.Number,
    pairingLinkId: Schema.optional(Schema.String),
    sessionId: Schema.optional(Schema.String),
    cause: Schema.Defect(),
  },
) {
  static fromCause(input: {
    readonly operation: PrimaryEnvironmentRequestOperation;
    readonly cause: unknown;
    readonly pairingLinkId?: string;
    readonly sessionId?: string;
  }): PrimaryEnvironmentRequestError {
    const status = readHttpApiStatus(input.cause) ?? 500;
    return new PrimaryEnvironmentRequestError({
      operation: input.operation,
      status,
      ...(input.pairingLinkId !== undefined ? { pairingLinkId: input.pairingLinkId } : {}),
      ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
      cause: input.cause,
    });
  }

  override get message(): string {
    const detail = (this.cause as { detail?: unknown } | null)?.detail;
    return `Primary environment request failed during ${this.operation} (HTTP ${this.status}).${
      typeof detail === "string" ? ` ${detail}` : ""
    }`;
  }
}

const isPrimaryEnvironmentRequestError = Schema.is(PrimaryEnvironmentRequestError);

export class PrimaryEnvironmentPairingCredentialRejectedError extends Schema.TaggedError<PrimaryEnvironmentPairingCredentialRejectedError>()(
  "PrimaryEnvironmentPairingCredentialRejectedError",
  {
    providedLength: Schema.Number,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return "This code does not work. It may be used or out of date. Copy the new link that the terminal or desktop app shows at start, then paste it here.";
  }
}

export const isPrimaryEnvironmentPairingCredentialRejectedError = Schema.is(
  PrimaryEnvironmentPairingCredentialRejectedError,
);

export class PrimaryEnvironmentAuthSessionTimeoutError extends Schema.TaggedError<PrimaryEnvironmentAuthSessionTimeoutError>()(
  "PrimaryEnvironmentAuthSessionTimeoutError",
  {
    timeoutMs: Schema.Number,
    elapsedMs: Schema.Number,
  },
) {
  override get message(): string {
    return "Timed out waiting for authenticated session after bootstrap.";
  }
}

export class PrimaryEnvironmentPairingCredentialRequiredError extends Schema.TaggedError<PrimaryEnvironmentPairingCredentialRequiredError>()(
  "PrimaryEnvironmentPairingCredentialRequiredError",
  {
    providedLength: Schema.Number,
  },
) {
  override get message(): string {
    return "Enter a connection code to continue.";
  }
}

const isEnvironmentHttpCommonError = Schema.is(EnvironmentHttpCommonError);

export interface ServerPairingLinkRecord {
  readonly id: string;
  readonly scopes: ReadonlyArray<AuthEnvironmentScope>;
  readonly subject: string;
  readonly label?: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export interface ServerClientSessionRecord {
  readonly sessionId: AuthSessionId;
  readonly subject: string;
  readonly scopes: ReadonlyArray<AuthEnvironmentScope>;
  readonly method: ServerAuthSessionMethod;
  readonly client: AuthClientMetadata;
  readonly issuedAt: string;
  readonly expiresAt: string;
  readonly lastConnectedAt: string | null;
  readonly connected: boolean;
  readonly current: boolean;
}

type ServerAuthGateState =
  | { status: "authenticated" }
  | {
      status: "requires-auth";
      auth: AuthSessionState["auth"];
      errorMessage?: string;
    };

type RequiresAuthGateState = Extract<ServerAuthGateState, { status: "requires-auth" }>;
type PrimaryAuthRevocationListener = (state: RequiresAuthGateState) => void;

export const PRIMARY_AUTH_HINT_STORAGE_KEY = "leonidas:primary-auth-hint:v1";

let bootstrapPromise: Promise<ServerAuthGateState> | null = null;
let resolvedAuthenticatedGateState: ServerAuthGateState | null = null;
let explicitPairingRequested = false;
let optimisticVerificationPromise: Promise<void> | null = null;
let pendingAuthRevocation: RequiresAuthGateState | null = null;
let onlineReverifyCleanup: (() => void) | null = null;
const primaryAuthRevocationListeners = new Set<PrimaryAuthRevocationListener>();
const AUTH_SESSION_ESTABLISH_TIMEOUT_MS = 2_000;
const AUTH_SESSION_ESTABLISH_STEP_MS = 100;

function readPrimaryAuthHint(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage?.getItem(PRIMARY_AUTH_HINT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writePrimaryAuthHint(authenticated: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (authenticated) {
      window.localStorage?.setItem(PRIMARY_AUTH_HINT_STORAGE_KEY, "1");
    } else {
      window.localStorage?.removeItem(PRIMARY_AUTH_HINT_STORAGE_KEY);
    }
  } catch {
    // Storage can be blocked in private browsing modes.
  }
}

function clearOnlineReverifyListener(): void {
  if (onlineReverifyCleanup !== null) {
    onlineReverifyCleanup();
    onlineReverifyCleanup = null;
  }
}

function notifyPrimaryAuthRevocation(state: RequiresAuthGateState): void {
  pendingAuthRevocation = state;
  for (const listener of primaryAuthRevocationListeners) {
    listener(state);
  }
}

export function subscribePrimaryAuthRevocation(
  listener: PrimaryAuthRevocationListener,
): () => void {
  primaryAuthRevocationListeners.add(listener);
  if (pendingAuthRevocation !== null) {
    listener(pendingAuthRevocation);
  }
  return () => {
    primaryAuthRevocationListeners.delete(listener);
  };
}

function startOptimisticBackgroundAuthVerification(): void {
  if (optimisticVerificationPromise !== null || resolvedAuthenticatedGateState !== null) {
    return;
  }
  clearOnlineReverifyListener();
  const verification = bootstrapServerAuth(null)
    .then((result) => {
      if (optimisticVerificationPromise !== verification) {
        return;
      }
      if (result.status === "authenticated") {
        resolvedAuthenticatedGateState = result;
        pendingAuthRevocation = null;
        writePrimaryAuthHint(true);
        return;
      }
      resolvedAuthenticatedGateState = null;
      writePrimaryAuthHint(false);
      clearCachedPrimaryEnvironmentDescriptor();
      notifyPrimaryAuthRevocation(result);
    })
    .catch(() => {
      if (optimisticVerificationPromise !== verification) {
        return;
      }
      // Keep the cached shell usable while offline; verify again once online.
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        const onOnline = () => {
          clearOnlineReverifyListener();
          startOptimisticBackgroundAuthVerification();
        };
        window.addEventListener("online", onOnline, { once: true });
        onlineReverifyCleanup = () => {
          window.removeEventListener("online", onOnline);
        };
      }
    })
    .finally(() => {
      if (optimisticVerificationPromise === verification) {
        optimisticVerificationPromise = null;
      }
    });
  optimisticVerificationPromise = verification;
}

export function peekPairingTokenFromUrl(): string | null {
  return getPairingTokenFromUrl(new URL(window.location.href));
}

export function stripPairingTokenFromUrl() {
  const url = new URL(window.location.href);
  const next = stripPairingTokenUrl(url);
  if (next.toString() === url.toString()) {
    return;
  }
  window.history.replaceState({}, document.title, next.toString());
}

export function takePairingTokenFromUrl(): string | null {
  const token = peekPairingTokenFromUrl();
  if (!token) {
    return null;
  }
  stripPairingTokenFromUrl();
  return token;
}

function getDesktopBootstrapCredential(): string | null {
  // Both backends share the same bootstrap token (DesktopBackendConfiguration
  // mints one tokenRef and feeds it to both resolvers), so picking the
  // primary entry is fine even when the WSL backend is also registered.
  const bootstraps = window.desktopBridge?.getLocalEnvironmentBootstraps() ?? [];
  const primary = bootstraps.find((entry) => entry.id === PRIMARY_LOCAL_ENVIRONMENT_ID);
  return typeof primary?.bootstrapToken === "string" && primary.bootstrapToken.length > 0
    ? primary.bootstrapToken
    : null;
}

const AUTH_SESSION_CACHE_TTL_MS = 10_000;
let cachedAuthenticatedSession: {
  readonly value: AuthSessionState;
  readonly expiresAt: number;
} | null = null;
let inFlightSessionStatePromise: Promise<AuthSessionState> | null = null;

function clearCachedSessionState() {
  cachedAuthenticatedSession = null;
  inFlightSessionStatePromise = null;
}

async function fetchSessionStateInternal(fresh: boolean): Promise<AuthSessionState> {
  if (
    !fresh &&
    cachedAuthenticatedSession !== null &&
    cachedAuthenticatedSession.expiresAt > Date.now()
  ) {
    return cachedAuthenticatedSession.value;
  }
  if (!fresh && inFlightSessionStatePromise !== null) {
    return inFlightSessionStatePromise;
  }
  const request = retryTransientBootstrap(async () => {
    try {
      return await runPrimaryHttp(
        PrimaryEnvironmentHttpClient.pipe(
          Effect.flatMap((client) => client.auth.session({ headers: {} })),
        ),
      );
    } catch (error) {
      throw PrimaryEnvironmentRequestError.fromCause({
        operation: "fetch-session-state",
        cause: error,
      });
    }
  })
    .then((session) => {
      if (session.authenticated) {
        cachedAuthenticatedSession = {
          value: session,
          expiresAt: Date.now() + AUTH_SESSION_CACHE_TTL_MS,
        };
      }
      return session;
    })
    .finally(() => {
      if (inFlightSessionStatePromise === request) {
        inFlightSessionStatePromise = null;
      }
    });
  inFlightSessionStatePromise = request;
  return request;
}

export async function fetchSessionState(): Promise<AuthSessionState> {
  return fetchSessionStateInternal(false);
}

function readHttpApiStatus(error: unknown): number | null {
  if (isEnvironmentHttpCommonError(error)) {
    return readEnvironmentHttpErrorStatus(error);
  }
  return HttpClientError.isHttpClientError(error) && error.response !== undefined
    ? error.response.status
    : null;
}

function readEnvironmentHttpErrorStatus(error: EnvironmentHttpCommonErrorType): number {
  switch (error._tag) {
    case "EnvironmentRequestInvalidError":
      return 400;
    case "EnvironmentAuthInvalidError":
      return 401;
    case "EnvironmentScopeRequiredError":
    case "EnvironmentOperationForbiddenError":
      return 403;
    case "EnvironmentResourceNotFoundError":
      return 404;
    case "EnvironmentInternalError":
      return 500;
  }
}

async function exchangeBootstrapCredential(credential: string): Promise<AuthBrowserSessionResult> {
  return retryTransientBootstrap(async () => {
    try {
      return await runPrimaryHttp(
        PrimaryEnvironmentHttpClient.pipe(
          Effect.flatMap((client) => client.auth.browserSession({ payload: { credential } })),
        ),
      );
    } catch (error) {
      if (
        isEnvironmentHttpCommonError(error) &&
        error._tag === "EnvironmentAuthInvalidError" &&
        error.reason === "invalid_credential"
      ) {
        throw new PrimaryEnvironmentPairingCredentialRejectedError({
          providedLength: credential.length,
          cause: error,
        });
      }
      throw PrimaryEnvironmentRequestError.fromCause({
        operation: "exchange-bootstrap-credential",
        cause: error,
      });
    }
  });
}

async function waitForAuthenticatedSessionAfterBootstrap(): Promise<AuthSessionState> {
  const startedAt = Date.now();

  while (true) {
    const session = await fetchSessionStateInternal(true);
    if (session.authenticated) {
      return session;
    }

    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= AUTH_SESSION_ESTABLISH_TIMEOUT_MS) {
      throw new PrimaryEnvironmentAuthSessionTimeoutError({
        timeoutMs: AUTH_SESSION_ESTABLISH_TIMEOUT_MS,
        elapsedMs,
      });
    }

    await waitForBootstrapRetry(AUTH_SESSION_ESTABLISH_STEP_MS);
  }
}

const TRANSIENT_BOOTSTRAP_STATUS_CODES = new Set([502, 503, 504]);
const BOOTSTRAP_RETRY_TIMEOUT_MS = 15_000;
const BOOTSTRAP_RETRY_FAST_WINDOW_MS = 4_000;
const BOOTSTRAP_RETRY_FAST_STEPS_MS = [50, 75, 100] as const;
const BOOTSTRAP_RETRY_SLOW_STEPS_MS = [150, 250, 500] as const;

export async function retryTransientBootstrap<T>(operation: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  let attempt = 0;
  let slowAttempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (!isTransientBootstrapError(error)) {
        throw error;
      }

      const elapsedMs = Date.now() - startedAt;
      if (elapsedMs >= BOOTSTRAP_RETRY_TIMEOUT_MS) {
        throw error;
      }

      let delayMs: number;
      if (elapsedMs < BOOTSTRAP_RETRY_FAST_WINDOW_MS) {
        delayMs =
          BOOTSTRAP_RETRY_FAST_STEPS_MS[
            Math.min(attempt, BOOTSTRAP_RETRY_FAST_STEPS_MS.length - 1)
          ] ?? 100;
      } else {
        delayMs =
          BOOTSTRAP_RETRY_SLOW_STEPS_MS[
            Math.min(slowAttempt, BOOTSTRAP_RETRY_SLOW_STEPS_MS.length - 1)
          ] ?? 500;
        slowAttempt += 1;
      }
      attempt += 1;
      await waitForBootstrapRetry(delayMs);
    }
  }
}

function waitForBootstrapRetry(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

function isTransientTransportCause(cause: unknown): boolean {
  if (HttpClientError.isHttpClientError(cause) && cause.response === undefined) {
    return true;
  }
  if (cause instanceof TypeError) {
    return true;
  }
  return cause instanceof DOMException && cause.name === "AbortError";
}

function isTransientBootstrapError(error: unknown): boolean {
  if (isPrimaryEnvironmentRequestError(error)) {
    return (
      TRANSIENT_BOOTSTRAP_STATUS_CODES.has(error.status) || isTransientTransportCause(error.cause)
    );
  }

  return isTransientTransportCause(error);
}

async function bootstrapServerAuth(urlCredential: string | null): Promise<ServerAuthGateState> {
  if (urlCredential) {
    clearCachedSessionState();
  }
  const currentSession = await fetchSessionStateInternal(urlCredential !== null);
  if (currentSession.authenticated && !urlCredential) {
    return { status: "authenticated" };
  }

  const bootstrapCredential = urlCredential ?? getDesktopBootstrapCredential();
  if (!bootstrapCredential) {
    return {
      status: "requires-auth",
      auth: currentSession.auth,
    };
  }

  try {
    clearCachedSessionState();
    await exchangeBootstrapCredential(bootstrapCredential);
    await waitForAuthenticatedSessionAfterBootstrap();
    return { status: "authenticated" };
  } catch (error) {
    clearCachedSessionState();
    return {
      status: "requires-auth",
      auth: currentSession.auth,
      errorMessage: error instanceof Error ? error.message : "Authentication failed.",
    };
  }
}

export async function submitServerAuthCredential(credential: string): Promise<void> {
  const trimmedCredential = credential.trim();
  if (!trimmedCredential) {
    throw new PrimaryEnvironmentPairingCredentialRequiredError({
      providedLength: credential.length,
    });
  }

  clearCachedSessionState();
  resolvedAuthenticatedGateState = null;
  await exchangeBootstrapCredential(trimmedCredential);
  await waitForAuthenticatedSessionAfterBootstrap();
  resolvedAuthenticatedGateState = { status: "authenticated" };
  pendingAuthRevocation = null;
  optimisticVerificationPromise = null;
  clearOnlineReverifyListener();
  writePrimaryAuthHint(true);
  bootstrapPromise = null;
  explicitPairingRequested = false;
  stripPairingTokenFromUrl();
}

export async function createServerPairingCredential(input?: {
  readonly label?: string;
  readonly scopes?: ReadonlyArray<AuthGrantScope>;
}): Promise<AuthPairingCredentialResult> {
  const trimmedLabel = input?.label?.trim();
  try {
    return await runPrimaryHttp(
      PrimaryEnvironmentHttpClient.pipe(
        Effect.flatMap((client) =>
          client.auth.pairingCredential({
            headers: {},
            payload: {
              ...(trimmedLabel ? { label: trimmedLabel } : {}),
              ...(input?.scopes ? { scopes: input.scopes } : {}),
            },
          }),
        ),
      ),
    );
  } catch (error) {
    throw PrimaryEnvironmentRequestError.fromCause({
      operation: "create-pairing-credential",
      cause: error,
    });
  }
}

export async function revokeServerPairingLink(id: string): Promise<void> {
  try {
    await runPrimaryHttp(
      PrimaryEnvironmentHttpClient.pipe(
        Effect.flatMap((client) => client.auth.revokePairingLink({ headers: {}, payload: { id } })),
      ),
    );
  } catch (error) {
    throw PrimaryEnvironmentRequestError.fromCause({
      operation: "revoke-pairing-link",
      pairingLinkId: id,
      cause: error,
    });
  }
}

export async function revokeServerClientSession(sessionId: AuthSessionId): Promise<void> {
  try {
    await runPrimaryHttp(
      PrimaryEnvironmentHttpClient.pipe(
        Effect.flatMap((client) =>
          client.auth.revokeClient({ headers: {}, payload: { sessionId } }),
        ),
      ),
    );
  } catch (error) {
    throw PrimaryEnvironmentRequestError.fromCause({
      operation: "revoke-client-session",
      sessionId,
      cause: error,
    });
  }
}

export async function revokeOtherServerClientSessions(): Promise<number> {
  try {
    const result = await runPrimaryHttp(
      PrimaryEnvironmentHttpClient.pipe(
        Effect.flatMap((client) => client.auth.revokeOtherClients({ headers: {} })),
      ),
    );
    return result.revokedCount;
  } catch (error) {
    throw PrimaryEnvironmentRequestError.fromCause({
      operation: "revoke-other-client-sessions",
      cause: error,
    });
  }
}

export async function resolveInitialServerAuthGateState(): Promise<ServerAuthGateState> {
  // An explicit pairing link replaces this browser's grant, even when the
  // current cookie or a cached gate already authenticates it. Keep that intent
  // after stripping the token, which causes the router to load this gate again.
  const normalizedPathname = window.location.pathname.replace(/\/+$/, "");
  if (normalizedPathname !== "/pair") {
    explicitPairingRequested = false;
  } else if (peekPairingTokenFromUrl()) {
    explicitPairingRequested = true;
  }
  if (explicitPairingRequested) {
    clearCachedSessionState();
    pendingAuthRevocation = null;
    optimisticVerificationPromise = null;
    clearOnlineReverifyListener();
    writePrimaryAuthHint(false);
    clearCachedPrimaryEnvironmentDescriptor();
    const currentSession = await fetchSessionStateInternal(true);
    return { status: "requires-auth", auth: currentSession.auth };
  }

  const urlCredential = takePairingTokenFromUrl();
  const previousPromise = bootstrapPromise;
  if (urlCredential) {
    resolvedAuthenticatedGateState = null;
    pendingAuthRevocation = null;
    optimisticVerificationPromise = null;
    clearOnlineReverifyListener();
  } else {
    if (pendingAuthRevocation !== null) {
      const revoked = pendingAuthRevocation;
      pendingAuthRevocation = null;
      return revoked;
    }

    if (previousPromise) {
      return previousPromise;
    }

    if (resolvedAuthenticatedGateState?.status === "authenticated") {
      return resolvedAuthenticatedGateState;
    }

    if (normalizedPathname !== "/pair" && readPrimaryAuthHint()) {
      startOptimisticBackgroundAuthVerification();
      return { status: "authenticated" };
    }
  }

  const nextPromise = previousPromise
    ? previousPromise
        .catch(() => undefined)
        .then(() => {
          resolvedAuthenticatedGateState = null;
          return bootstrapServerAuth(urlCredential);
        })
    : bootstrapServerAuth(urlCredential);
  bootstrapPromise = nextPromise;
  return nextPromise
    .then((result) => {
      if (bootstrapPromise === nextPromise) {
        if (result.status === "authenticated") {
          resolvedAuthenticatedGateState = result;
          pendingAuthRevocation = null;
          writePrimaryAuthHint(true);
        } else {
          writePrimaryAuthHint(false);
          clearCachedPrimaryEnvironmentDescriptor();
        }
      }
      return result;
    })
    .finally(() => {
      if (bootstrapPromise === nextPromise) {
        bootstrapPromise = null;
      }
    });
}

export function __resetServerAuthBootstrapForTests() {
  clearCachedSessionState();
  bootstrapPromise = null;
  resolvedAuthenticatedGateState = null;
  explicitPairingRequested = false;
  optimisticVerificationPromise = null;
  pendingAuthRevocation = null;
  clearOnlineReverifyListener();
  primaryAuthRevocationListeners.clear();
  writePrimaryAuthHint(false);
  clearCachedPrimaryEnvironmentDescriptor();
}
