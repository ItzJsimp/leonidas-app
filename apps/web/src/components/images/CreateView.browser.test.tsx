import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { CreateView } from "./CreateView";
import { useCreateMemory } from "./useCreateMemory";
import { useImagesCatalog, type GenerateRequest } from "./useImagesCatalog";

function Harness() {
  const sample = useImagesCatalog();
  const [memory, patch] = useCreateMemory();
  // The live service answers with an object. The sample service answers with the bare id.
  const generate = (request: GenerateRequest) => ({ jobId: sample.generate(request) });
  return (
    <CreateView
      api={{ ...sample, generate }}
      memory={memory}
      onChange={patch}
      notices={null}
      onEdit={() => {}}
      onReuse={() => {}}
    />
  );
}

it("fades in every picture of a new run, and leaves the old run still", async () => {
  localStorage.clear();
  await page.viewport(1280, 800);
  await using screen = await render(<Harness />);
  const pictures = () => [...screen.container.querySelectorAll<HTMLImageElement>("figure img")];
  expect(pictures().length).toBeGreaterThan(0);
  expect(pictures().flatMap((picture) => picture.getAnimations())).toHaveLength(0);

  const faded = new Set<Element>();
  let watching = true;
  const watch = () => {
    for (const picture of pictures()) {
      if (Number(getComputedStyle(picture).opacity) < 1) faded.add(picture);
    }
    if (watching) requestAnimationFrame(watch);
  };
  await userEvent.fill(screen.container.querySelector("textarea")!, "a red helmet");
  await userEvent.click(page.getByRole("button", { name: "Create 2 images" }));
  watch();
  // The first picture is done before its tile shows: the loading panel holds the page until then.
  await expect.poll(() => faded.size, { timeout: 8000 }).toBe(2);
  watching = false;
});
