"""Render the card at 800x480 in headless Chromium and threshold it to 1-bit.

Approximates the TRMNL HA app with palette=bw and dither_method=none.
Writes PNGs to tests/render/out/ and fails on any browser console error.

Run:  python3 tests/render/render.py          (needs: playwright, pillow)
      python3 tests/render/render.py --docs   (also refreshes docs/preview-1bit.png)
Uses Playwright's bundled Chromium; set CHROME=/path/to/chrome to use another.
"""

import json
import os
import sys
import urllib.parse
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
DOCS = HERE.parent.parent / "docs"

SHOTS = {
    "full": ("full", {"entity": "sensor.todoist_due", "max_items": 10}),
    "today_first": ("full", {"entity": "sensor.todoist_due", "order": "today_first",
                             "max_items": "input_number.trmnl_todo_limit"}),
    "deadlines_offline": ("dloff", {"entity": "sensor.todoist_due", "max_items": 4}),
    "empty": ("empty", {"entity": "sensor.todoist_due"}),
    "unavailable": ("unavail", {"entity": "sensor.todoist_due"}),
}


def main() -> int:
    OUT.mkdir(exist_ok=True)
    errors: list[str] = []
    with sync_playwright() as p:
        launch = {"args": ["--no-sandbox"]}
        if os.environ.get("CHROME"):
            launch["executable_path"] = os.environ["CHROME"]
        browser = p.chromium.launch(**launch)
        page = browser.new_page(viewport={"width": 800, "height": 480})
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        for name, (scenario, cfg) in SHOTS.items():
            url = (HERE / "harness.html").as_uri() + "?" + urllib.parse.urlencode(
                {"s": scenario, "cfg": json.dumps(cfg)})
            page.goto(url)
            page.wait_for_timeout(300)
            height = page.evaluate(
                "document.querySelector('trmnl-todoist-card').getBoundingClientRect().height")
            shot = OUT / f"{name}.png"
            page.screenshot(path=str(shot))
            one_bit = Image.open(shot).convert("L").point(lambda v: 255 if v > 127 else 0).convert("1")
            one_bit.save(OUT / f"{name}_1bit.png")
            print(f"{name:18} height {height:6.1f}px  {'OVERFLOW' if height > 480 else 'fits'}")
        browser.close()
    if "--docs" in sys.argv:
        DOCS.mkdir(exist_ok=True)
        (OUT / "full_1bit.png").replace(DOCS / "preview-1bit.png")
        print("updated docs/preview-1bit.png")
    if errors:
        print("console errors:", *errors, sep="\n  ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
