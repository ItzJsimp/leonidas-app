import { describe, expect, it } from "vite-plus/test";

import { toMailDocument } from "./mailHtml";

describe("toMailDocument", () => {
  it("removes scripts, handlers, forms, redirects and tracking pictures", () => {
    const out = toMailDocument(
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

  it("keeps the layout, styles, pictures and web links, under a strict policy", () => {
    const out = toMailDocument(
      `<style>.a{color:red}</style><table class="a"><tr><td><a href="https://shop.test">Shop</a><img src="http://cdn.test/hero.png" width="600"></td></tr></table>`,
    );
    expect(out).toContain(".a{color:red}");
    expect(out).toContain('href="https://shop.test"');
    expect(out).toContain('src="https://cdn.test/hero.png"');
    expect(out).toContain("default-src 'none'");
  });
});
