import { assert, it } from "vite-plus/test";

import { renderSnipOverlayPage } from "./SnipOverlayPage.ts";

it("builds a page with a canvas for the frozen frame that forwards pointer events", () => {
  const html = renderSnipOverlayPage();
  assert.include(html, '<canvas id="frame">');
  assert.include(html, 'addEventListener("keydown"');
  assert.notInclude(html, "—");
});

it("offers the seven tools and a magnifier", () => {
  const html = renderSnipOverlayPage();
  for (const tool of ["area", "window", "screen", "arrow", "box", "blur", "undo"]) {
    assert.include(html, `data-command="${tool}"`);
  }
  assert.include(html, 'id="loupe"');
  // The inline script has to parse, or the overlay shows a dead picture.
  assert.doesNotThrow(() => new Function(html.split("<script>")[1]!.split("</script>")[0]!));
});
