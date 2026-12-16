"""Render the cards in headless Chromium and threshold them to 1-bit.

Approximates the TRMNL HA app with palette=bw and dither_method=none.
Writes PNGs to tests/render/out/ and fails on any browser console error.

Run:  python3 tests/render/render.py          (needs: playwright, pillow)
      python3 tests/render/render.py --docs   (also refreshes the docs/preview-*.png images)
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

FULL = "trmnl-todoist-card"
MINI = "trmnl-todoist-mini-card"
E = {"entity": "sensor.todoist_due"}

# name: (scenario, card config, card element, slot width, slot height or None)
SHOTS = {
    "full": ("full", {**E, "max_items": 10}, FULL, 800, 480),
    "today_first": ("full", {**E, "order": "today_first",
                             "max_items": "input_number.trmnl_todo_limit"}, FULL, 800, 480),
    "deadlines_offline": ("dloff", {**E, "max_items": 4}, FULL, 800, 480),
    "empty": ("empty", E, FULL, 800, 480),
    "unavailable": ("unavail", E, FULL, 800, 480),
    # Mini card: quadrant, three-column layouts, and a slot with no height.
    "mini_quadrant": ("full", E, MINI, 400, 240),
    "mini_third_full": ("full", E, MINI, 266, 480),
    "mini_third_full_fs20": ("full", {**E, "font_size": 20}, MINI, 266, 480),
    "mini_third_half": ("full", E, MINI, 266, 240),
    "mini_no_slot_height": ("full", E, MINI, 400, None),
    "mini_few": ("few", E, MINI, 400, 240),
    "mini_empty": ("empty", E, MINI, 400, 240),
    "mini_unavailable": ("unavail", E, MINI, 400, 240),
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
        for name, (scenario, cfg, tag, w, h) in SHOTS.items():
            q = {"s": scenario, "cfg": json.dumps(cfg), "tag": tag, "w": w}
            if h:
                q["h"] = h
            page.goto((HERE / "harness.html").as_uri() + "?" + urllib.parse.urlencode(q))
            page.wait_for_timeout(300)
            # Content height inside the card (the host clips anything taller than its slot).
            height = page.evaluate(
                f"document.querySelector('{tag}').shadowRoot.querySelector('.wrap').scrollHeight")
            limit = h or 480
            shot = OUT / f"{name}.png"
            page.screenshot(path=str(shot), clip={"x": 0, "y": 0, "width": w, "height": limit})
            one_bit = Image.open(shot).convert("L").point(lambda v: 255 if v > 127 else 0).convert("1")
            one_bit.save(OUT / f"{name}_1bit.png")
            print(f"{name:22} {w}x{h or 'auto'}  content {height:6.1f}px  "
                  f"{'OVERFLOW' if height > limit else 'fits'}")
        browser.close()
    if "--docs" in sys.argv:
        DOCS.mkdir(exist_ok=True)
        (OUT / "full_1bit.png").replace(DOCS / "preview-1bit.png")
        (OUT / "mini_quadrant_1bit.png").replace(DOCS / "preview-mini-1bit.png")
        print("updated docs/preview-1bit.png, docs/preview-mini-1bit.png")
    if errors:
        print("console errors:", *errors, sep="\n  ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
