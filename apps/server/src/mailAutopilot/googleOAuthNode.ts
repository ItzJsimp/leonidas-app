// @effect-diagnostics nodeBuiltinImport:off globalTimers:off - thin Node wrappers: a loopback web server, a timer and hashing.
import * as NodeCrypto from "node:crypto";
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";

import { ProviderError } from "@t3tools/mail-autopilot";

import type { LoopbackRedirect, LoopbackSession, OAuthCrypto } from "./googleOAuth.ts";

export const nodeOAuthCrypto: OAuthCrypto = {
  randomBytes: (n) => new Uint8Array(NodeCrypto.randomBytes(n)),
  sha256: (data) => new Uint8Array(NodeCrypto.createHash("sha256").update(data).digest()),
};

/** The page the browser shows after Google. Self-contained: it loads nothing. */
const resultPage = (title: string, line: string, mark: string): string =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Leonidas</title><style>
:root{color-scheme:dark light}
body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 Inter,system-ui,sans-serif;background:light-dark(#f4f1ea,#161719);color:light-dark(#1d1d1f,#ececee)}
main{width:min(360px,calc(100vw - 48px));box-sizing:border-box;padding:36px 32px;text-align:center;border-radius:16px;background:light-dark(#fff,#202124);border:1px solid light-dark(#e3dfd6,#2e2f33)}
.mark{width:52px;height:52px;margin:0 auto 20px;border-radius:50%;display:grid;place-items:center;font-size:26px;color:#fff;background:#b3262e}
h1{margin:0 0 6px;font-size:19px;font-weight:600}
p{margin:0;color:light-dark(#66666c,#a3a4aa)}
small{display:block;margin-top:24px;letter-spacing:.14em;text-transform:uppercase;font-size:11px;color:light-dark(#8a8a90,#77787e)}
</style><main><div class="mark" aria-hidden="true">${mark}</div><h1>${title}</h1><p>${line}</p><small>Leonidas</small></main></html>`;

const DONE_PAGE = resultPage(
  "You are signed in",
  "Leonidas is ready. You can close this tab.",
  "&#10003;",
);
const DENIED_PAGE = resultPage(
  "Sign-in did not finish",
  "Go back to Leonidas and try again. You can close this tab.",
  "!",
);

/** A web server on 127.0.0.1 and a random port that accepts one `/callback` request, then stops. */
export const nodeLoopbackListener = {
  async start(): Promise<LoopbackSession> {
    let settle: (r: LoopbackRedirect) => void = () => {};
    const redirect = new Promise<LoopbackRedirect>((resolve) => {
      settle = resolve;
    });
    let answered = false;
    const server = NodeHttp.createServer((req, res) => {
      const host = req.headers.host ?? "";
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      // The host check stops a web page from reaching this server through a rebound name.
      if (req.method !== "GET" || url.pathname !== "/callback" || answered) {
        res.writeHead(404).end();
        return;
      }
      if (host !== `127.0.0.1:${(server.address() as NodeNet.AddressInfo).port}`) {
        res.writeHead(400).end();
        return;
      }
      answered = true;
      res
        .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(url.searchParams.has("error") ? DENIED_PAGE : DONE_PAGE);
      settle({
        code: url.searchParams.get("code"),
        state: url.searchParams.get("state"),
        error: url.searchParams.get("error"),
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const port = (server.address() as NodeNet.AddressInfo).port;
    return {
      redirectUri: `http://127.0.0.1:${port}/callback`,
      next: (timeoutMs) =>
        new Promise<LoopbackRedirect>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new ProviderError("transient", "sign-in timed out")),
            timeoutMs,
          );
          void redirect.then((r) => {
            clearTimeout(timer);
            resolve(r);
          });
        }),
      close: () => {
        server.close();
        server.closeAllConnections();
      },
    };
  },
};
