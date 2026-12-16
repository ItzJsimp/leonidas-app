import { assert, describe, it } from "@effect/vitest";

import { readBody, tidyText } from "./gmailBody.ts";

const b64 = (s: string, encoding: BufferEncoding = "utf8") =>
  Buffer.from(s, encoding).toString("base64url");
const noAttachment = async (): Promise<string> => "";

describe("readBody", () => {
  it("keeps the HTML and replaces a text part that only says undefined", async () => {
    const got = await readBody(
      {
        mimeType: "multipart/alternative",
        parts: [
          { mimeType: "text/plain", body: { data: b64("undefined") } },
          { mimeType: "text/html", body: { data: b64("<p>Your order shipped</p>") } },
        ],
      },
      noAttachment,
    );
    assert.equal(got.text, "Your order shipped");
    assert.equal(got.html, "<p>Your order shipped</p>");
  });

  it("loads a large body from its attachment and reads its character set", async () => {
    const got = await readBody(
      {
        mimeType: "text/html",
        headers: [{ name: "Content-Type", value: 'text/html; charset="windows-1252"' }],
        body: { attachmentId: "big", size: 9 },
      },
      async () => b64("<p>café</p>", "latin1"),
    );
    assert.equal(got.html, "<p>café</p>");
  });

  it("fills in an inline picture", async () => {
    const got = await readBody(
      {
        mimeType: "multipart/related",
        parts: [
          { mimeType: "text/html", body: { data: b64('<img src="cid:logo@x">') } },
          {
            mimeType: "image/png",
            filename: "logo.png",
            headers: [{ name: "Content-ID", value: "<logo@x>" }],
            body: { data: b64("png"), size: 3 },
          },
        ],
      },
      noAttachment,
    );
    assert.equal(got.html, `<img src="data:image/png;base64,${btoa("png")}">`);
  });

  it("decodes entities and removes newsletter padding", () => {
    assert.equal(
      tidyText("Jsimp&rsquo;s deal &#847;&zwnj; &#847;&zwnj;\r\n\r\n\r\n\r\n   now"),
      "Jsimp’s deal\n\nnow",
    );
  });
});
