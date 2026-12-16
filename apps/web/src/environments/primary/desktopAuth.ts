const TOKEN_ATTEMPTS = 5;
const TOKEN_RETRY_DELAY_MS = 2_000;

// Callers wrap this in Effect.promise, so one rejection becomes a defect that
// no retry catches. Retry here so a slow backend start does not strand them.
async function fetchWithRetry(read: () => Promise<string>): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (attempt >= TOKEN_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, TOKEN_RETRY_DELAY_MS));
    }
  }
}

let desktopBearerTokenPromise: Promise<string> | null = null;

export function readDesktopPrimaryBearerToken(): Promise<string | null> {
  if (typeof window === "undefined") {
    return Promise.resolve(null);
  }
  const bridge = window.desktopBridge;
  if (!bridge) {
    return Promise.resolve(null);
  }

  desktopBearerTokenPromise ??= fetchWithRetry(bridge.getLocalEnvironmentBearerToken).catch(
    (error) => {
      desktopBearerTokenPromise = null;
      throw error;
    },
  );
  return desktopBearerTokenPromise;
}

export function __resetDesktopPrimaryAuthForTests(): void {
  desktopBearerTokenPromise = null;
}
