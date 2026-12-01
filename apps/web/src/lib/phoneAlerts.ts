// Alerts while the Home Screen app is closed: the browser's Web Push, no app store needed.
// Apple allows it only for a Home Screen app on iOS 16.4 or newer, after the user taps a switch.

export type PhoneAlertsSupport = "ready" | "needs-home-screen" | "unsupported";

export function phoneAlertsSupport(): PhoneAlertsSupport {
  if (!("serviceWorker" in navigator) || !("Notification" in window)) {
    // iOS hides these in a normal Safari tab; they appear once the page runs as a Home Screen app.
    return /iPhone|iPad/u.test(navigator.userAgent) ? "needs-home-screen" : "unsupported";
  }
  return "PushManager" in window ? "ready" : "unsupported";
}

/** The browser wants the server key as bytes. */
export function keyToBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/gu, "+").replace(/_/gu, "/");
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/** Asks for permission (call from a tap), then subscribes with the server's key. */
export async function subscribeToPush(publicKey: string): Promise<PushSubscription | "denied"> {
  if ((await Notification.requestPermission()) !== "granted") return "denied";
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyToBytes(publicKey),
  });
}
