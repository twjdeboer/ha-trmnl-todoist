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


CLIMATE = {"type": "custom:trmnl-climate-card", "exclude_floors": ["technical"], "exclude_areas": ["Shed"]}
AGENDA = {"type": "custom:trmnl-agenda-card"}
PARCELS = {"type": "custom:trmnl-parcels-card"}

# Dashboard cards (tests/render/dashboard.html), with the browser in UTC and the clock
# fixed at 2026-12-18 08:40 Europe/Amsterdam. Without cfg: the three-column dashboard.
# name: (query, slot width, slot height or None)
DASH_SHOTS = {
    "dash_full": ({}, 800, 480),
    "dash_no_parcels": ({"parcels": "none"}, 800, 480),
    "dash_many_parcels": ({"parcels": "many"}, 800, 480),
    "dash_agenda_empty": ({"agenda": "empty", "parcels": "none"}, 800, 480),
    "dash_agenda_fail": ({"agenda": "fail"}, 800, 480),
    "climate_quadrant": ({"cfg": CLIMATE}, 400, 240),
    "climate_no_sensors": ({"climate": "nosensors", "cfg": CLIMATE}, 266, 240),
    "agenda_short": ({"cfg": AGENDA}, 266, 200),
    "agenda_listed": ({"cfg": {**AGENDA, "entities": ["calendar.work"], "days": 1}}, 266, 240),
    "agenda_sparse": ({"agenda": "sparse", "cfg": AGENDA}, 266, 240),
    "agenda_none": ({"agenda": "empty", "cfg": AGENDA}, 266, 240),
    "climate_no_icons": ({"cfg": {**CLIMATE, "show_icons": False}}, 266, 480),
    "parcels_alone": ({"parcels": "many", "cfg": PARCELS}, 266, None),
}
DASH_TIME = "2026-12-18T07:40:00Z"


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
        ctx = browser.new_context(viewport={"width": 800, "height": 480}, timezone_id="UTC")
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.clock.set_fixed_time(DASH_TIME)
        for name, (query, w, h) in DASH_SHOTS.items():
            q = {k: json.dumps(v) if k == "cfg" else v for k, v in query.items()}
            q["w"] = w
            if h:
                q["h"] = h
            page.goto((HERE / "dashboard.html").as_uri() + "?" + urllib.parse.urlencode(q))
            page.wait_for_timeout(400)
            limit = h or 480
            shot = OUT / f"{name}.png"
            page.screenshot(path=str(shot), clip={"x": 0, "y": 0, "width": w, "height": limit})
            one_bit = Image.open(shot).convert("L").point(lambda v: 255 if v > 127 else 0).convert("1")
            one_bit.save(OUT / f"{name}_1bit.png")
            height = page.evaluate("document.getElementById('slot').scrollHeight")
            print(f"{name:22} {w}x{h or 'auto'}  content {height:6.1f}px  "
                  f"{'OVERFLOW' if height > limit else 'fits'}")
        browser.close()
    if "--docs" in sys.argv:
        DOCS.mkdir(exist_ok=True)
        (OUT / "full_1bit.png").replace(DOCS / "preview-1bit.png")
        (OUT / "mini_quadrant_1bit.png").replace(DOCS / "preview-mini-1bit.png")
        (OUT / "dash_full_1bit.png").replace(DOCS / "preview-dashboard-1bit.png")
        print("updated docs/preview-1bit.png, docs/preview-mini-1bit.png, docs/preview-dashboard-1bit.png")
    if errors:
        print("console errors:", *errors, sep="\n  ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
