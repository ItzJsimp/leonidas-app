import { describe, expect, it } from "vite-plus/test";

import { htmlToText, toMailDocument } from "./mailHtml";

describe("toMailDocument", () => {
  it("removes scripts, handlers, forms, redirects and tracking pictures", () => {
    const { document: out } = toMailDocument(
      `<head><meta http-equiv="refresh" content="0;url=https://evil.test"><base href="https://evil.test"></head>
       <body onload="x()"><script>x()</script><iframe src="https://evil.test"></iframe>
       <form action="https://evil.test"><input></form>
       <a href="javascript:x()">bad</a><a href="/api/local">local</a>
       <img src="https://t.test/open.gif" width="1" height="1"><img src="/api/local.png">
       <p>Hello</p></body>`,
    );
    expect(out).toContain("Hello");
    expect(out).not.toMatch(
      /evil\.test|<script|<iframe|<form|<input|onload|javascript:|\/api\/|open\.gif/,
    );
  });

  const SHOP = `<style>.a{color:red}</style><table class="a"><tr><td><a href="https://shop.test">Shop</a><img src="http://cdn.test/hero.png" width="600"><img src="data:image/png;base64,AAAA" width="20"></td></tr></table>`;

  it("keeps the layout, styles and web links, and blocks remote pictures until allowed", () => {
    const hidden = toMailDocument(SHOP);
    expect(hidden.hasRemote).toBe(true);
    expect(hidden.document).toContain(".a{color:red}");
    expect(hidden.document).toContain('href="https://shop.test"');
    expect(hidden.document).toContain("default-src 'none'");
    expect(hidden.document).toContain("img-src data:;");
    expect(hidden.document).toContain("font-src data:");
    expect(hidden.document).toContain("data:image/png;base64,AAAA");
    expect(hidden.document).not.toContain("cdn.test");
  });

  it("loads remote pictures over https once the reader allows them", () => {
    const shown = toMailDocument(SHOP, true);
    expect(shown.document).toContain('src="https://cdn.test/hero.png"');
    expect(shown.document).toContain("img-src https: data:");
  });

  it("reports no remote pictures for plain mail and for inline pictures alone", () => {
    expect(toMailDocument("<p>Hello</p>").hasRemote).toBe(false);
    expect(toMailDocument('<img src="data:image/png;base64,AAAA" width="20">').hasRemote).toBe(
      false,
    );
  });

  it("counts a picture in a style rule as remote and blocks it", () => {
    const out = toMailDocument('<div style="background:url(https://cdn.test/bg.png)">Hi</div>');
    expect(out.hasRemote).toBe(true);
    expect(out.document).toContain("img-src data:;");
  });
});

describe("htmlToText", () => {
  it("keeps the words and the line breaks a reader sees, and drops styles and scripts", () => {
    const text = htmlToText(
      `<head><title>T</title><style>.a{color:red}</style></head><body><h1>40% off</h1><p>Shop the sale</p><table><tr><td>Shop</td><td>now</td></tr></table><script>x()</script><div>Bye<br>for now</div></body>`,
    );
    expect(text).toBe("40% off\nShop the sale\nShop now\nBye\nfor now");
  });
});
