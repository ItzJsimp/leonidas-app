"""Make the guide card pictures from the real app, in an empty first run.

Run from the repo root:
  uv run --no-project --with playwright --with pillow python scripts/make-guide-pictures.py

It starts `scripts/dev-isolated.ps1 -Mode web -FirstRun -PortOffset 33000`, pairs a browser
with the printed link (about 2 minutes), opens the page of each tab guide at 1440x900,
checks the page holds no data of the person, and writes `apps/web/public/guides/<id>.webp`.
It stops the server and the browser at the end. The first run holds no personal data.
"""

import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "apps" / "web" / "public" / "guides"
WIDTH, HEIGHT, OUT_WIDTH = 1440, 900, 640
PORT_OFFSET = 33000
# The chat page shows this folder. A folder at the drive root keeps the user name off the picture.
SANDBOX = Path(ROOT.anchor) / "leonidas-guide-pictures-run"
LINK = re.compile(r"https?://[^\s\"']*(?:pair|token)[^\s\"']*", re.IGNORECASE)
# A page that shows any of these holds real data: the script refuses to save it.
# The side rail shows once the app has loaded and paired.
EMPTY_FIRST_RUN = "Add a project, or start without one."
READY = "[data-rail-item]"
PRIVATE = re.compile(r"[A-Za-z]:\\Users\\|/Users/|/home/[a-z]|@gmail\.|@outlook\.", re.IGNORECASE)


def guide_pages() -> list[tuple[str, str]]:
    """Every tab guide as (id, page), read from guides.ts. Group headings are skipped."""
    source = (ROOT / "apps/web/src/teach/guides.ts").read_text(encoding="utf8")
    found = re.findall(r'^  guide\(\s*"([a-z-]+)",\s*"(/[^"]*)"', source, re.MULTILINE)
    # A Trading tab shows only in a Trading workspace, which a new user does not have. Those cards
    # keep the old drawing.
    return [(i, p) for i, p in found if not i.startswith("group-") and not p.startswith("/trading")]


def start_server() -> tuple[subprocess.Popen, str]:
    cmd = [
        "pwsh", "-NoProfile", "-File", "scripts/dev-isolated.ps1",
        "-Mode", "web", "-FirstRun", "-PortOffset", str(PORT_OFFSET), "-SandboxDir", str(SANDBOX),
    ]
    proc = subprocess.Popen(
        cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf8"
    )
    deadline = time.time() + 300
    assert proc.stdout is not None
    for line in proc.stdout:
        match = LINK.search(line)
        if match:
            return proc, match.group(0)
        if time.time() > deadline:
            break
    raise RuntimeError("No pairing link appeared in the server output.")


def launch(p):
    """The bundled browser if present, else the Chrome or Edge that Windows already has."""
    for channel in (None, "chrome", "msedge"):
        try:
            return p.chromium.launch(channel=channel) if channel else p.chromium.launch()
        except Exception:
            continue
    raise RuntimeError("No browser found. Run: uv run --no-project --with playwright playwright install chromium")


def ready(page) -> bool:
    """Wait for the side rail. The app may say "Still connecting", so select Reload a few times."""
    for _ in range(4):
        try:
            page.wait_for_selector(READY, timeout=30_000, state="attached")
            return True
        except Exception:
            reload = page.get_by_role("button", name="Reload")
            if reload.count():
                reload.first.click()
    return False


def stop_server(proc: subprocess.Popen) -> None:
    # taskkill /T ends the whole tree, so no dev server stays behind.
    subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)


def main() -> int:
    guides = guide_pages()
    shutil.rmtree(SANDBOX, ignore_errors=True)  # A clean first run every time.
    OUT.mkdir(parents=True, exist_ok=True)
    proc, link = start_server()
    failed: list[str] = []
    try:
        with sync_playwright() as p:
            browser = launch(p)
            try:
                page = browser.new_context(viewport={"width": WIDTH, "height": HEIGHT}).new_page()
                page.goto(link, wait_until="load", timeout=120_000)
                # The dev server builds the app on first load, so allow for a slow start.
                page.wait_for_selector(READY, timeout=180_000)
                # Save nothing unless this is the empty first run: no project, and the welcome page.
                if EMPTY_FIRST_RUN not in page.inner_text("body"):
                    print("FAIL the page is not the empty first-run state")
                    return 1
                # The usage question, setup dialog and tour cover the page, and they can come late. Close both.
                # A slow dev server also shows a notice, so hide the notices.
                page.add_style_tag(content='[data-slot^="toast-viewport"] { display: none !important; }')
                quiet = 0
                while quiet < 4:
                    quiet += 1
                    for name in ("Decline", "Finish later", "Skip"):
                        button = page.get_by_role("button", name=name, exact=True)
                        if button.count():
                            button.first.click()
                            quiet = 0
                    page.wait_for_timeout(1000)
                for guide_id, route in guides:
                    # A full reload of the dev server is slow and drops the session. Move inside the app.
                    page.evaluate(
                        "(route) => { history.pushState({}, '', route); dispatchEvent(new PopStateEvent('popstate')); }",
                        route,
                    )
                    if not ready(page):
                        print("DEBUG", guide_id, page.url, page.inner_text("body")[:300].replace("\n", " / "))
                        failed.append(f"{guide_id}: the app did not load")
                        continue
                    page.wait_for_timeout(2500)
                    text = page.inner_text("body")
                    found = PRIVATE.search(text)
                    if found:
                        at = found.start()
                        failed.append(f"{guide_id}: the page shows personal data: {text[max(0, at - 30):at + 40]!r}")
                        continue
                    shot = OUT / f"{guide_id}.png.tmp"
                    page.screenshot(path=str(shot), type="png")
                    image = Image.open(shot).convert("RGB")
                    image = image.resize((OUT_WIDTH, OUT_WIDTH * HEIGHT // WIDTH), Image.LANCZOS)
                    image.save(OUT / f"{guide_id}.webp", "WEBP", quality=70, method=6)
                    image.close()
                    shot.unlink()
                    print(f"ok {guide_id}")
            finally:
                browser.close()
    finally:
        stop_server(proc)
        shutil.rmtree(SANDBOX, ignore_errors=True)
    for reason in failed:
        print(f"FAIL {reason}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
