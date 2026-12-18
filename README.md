# ha-trmnl-todoist

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz/docs/faq/custom_repositories/)
[![Validate](https://github.com/twjdeboer/ha-trmnl-todoist/actions/workflows/validate.yml/badge.svg)](https://github.com/twjdeboer/ha-trmnl-todoist/actions/workflows/validate.yml)

Home Assistant integration that shows every Todoist task due today or overdue, across all projects, with dashboard cards laid out for a 1-bit e-ink display (TRMNL OG, 800×480).

![1-bit render at 800×480](https://raw.githubusercontent.com/twjdeboer/ha-trmnl-todoist/main/docs/preview-1bit.png)

- Tasks from all Todoist projects, each labelled with its project.
- A task's due day is the **earlier of its date and its deadline**; tasks with only a deadline are included.
- Sorted by **Todoist priority** first (p1 at the top), then by date.
- Overdue and today are distinguishable without colour or grey: inverted vs outlined section bars, filled vs hollow markers.
- Configurable number of rows (fixed, or from an `input_number`), `+N more` when truncated.
- Pure black and white, whole-pixel borders, emoji stripped, Todoist markdown flattened.
- A compact mini card for a quarter or a column of the screen, next to other information.
- One install through HACS: set up from the UI, no YAML, reuses your Todoist integration's token, cards loaded automatically.

## How it works

```
Todoist integration (todo.* entities) ──todo.get_items──┐
                                                         ├─► sensor.todoist_due ─► custom:trmnl-todoist-card ─► TRMNL HA app ─► TRMNL
Todoist API v1 (deadlines, priorities) ─────────────────┘     (TRMNL Todoist           (Lovelace, 1-bit layout)    (screenshot)
                                                                integration)
```

- **Tasks, project names, dates** come from the core Todoist integration, every minute. `todo.get_items` reads the integration's cache, so it adds no Todoist API calls. New projects are picked up automatically.
- **Deadlines and priorities** come from Todoist's API, one call every 5 minutes, because Home Assistant's to-do items have neither. They are matched to the integration's tasks by task ID. If that call fails, the sensor keeps working on dates only, without priority sorting, and sets `deadlines_ok: false`.
- **The cards** are part of the integration. It serves them and loads them on every dashboard, with its version in the URL so browsers pick up a new version after an update.
- **All date maths runs in Home Assistant's timezone**, not in the browser: the screenshot browser may run in UTC.

## Requirements

- Home Assistant 2025.1 or later, with the [Todoist integration](https://www.home-assistant.io/integrations/todoist/) set up. Brand icons show from Home Assistant 2026.3.
- [HACS](https://hacs.xyz/).
- For the e-ink display: the [TRMNL HA app](https://github.com/usetrmnl/trmnl-home-assistant), sending to TRMNL cloud or a self-hosted server.

## Install

Upgrading from 1.x? Follow [Upgrading from 1.x](#upgrading-from-1x) first.

1. **Add the repository to HACS**

   [![Open your Home Assistant instance and open this repository inside HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=twjdeboer&repository=ha-trmnl-todoist&category=integration)

   Or by hand: HACS → ⋮ → Custom repositories → repository `https://github.com/twjdeboer/ha-trmnl-todoist`, type **Integration**.

2. **Download** *TRMNL Todoist* in HACS, then restart Home Assistant.

3. **Add the integration**: Settings → Devices & services → Add integration → *TRMNL Todoist*. Leave the token empty to use your Todoist integration's token, or enter another one (Todoist → Settings → Integrations → Developer). This creates `sensor.todoist_due` and loads the cards; reload the browser to see them in the card picker.

4. **Dashboard**: create a dashboard with URL `dashboard-trmnl`, hide it from the sidebar, and paste `dashboards/trmnl-dashboard.yaml` into its raw configuration editor.

5. **TRMNL HA app**: capture `/dashboard-trmnl/todo` with the TRMNL OG preset or viewport `800x480`, palette `bw`, dither method `none`, zoom `1`. The card is already pure black and white, so dithering only adds speckle around the text.

To change the token later: Settings → Devices & services → TRMNL Todoist → ⋮ → Reconfigure.

### Upgrading from 1.x

Version 1.x was a YAML package plus a card. The integration replaces both and keeps the sensor's name and attributes, so your dashboards keep working.

1. **Remove the 1.x pieces**
   - Delete `packages/todoist_due.yaml`. Remove `packages: !include_dir_named packages` from `configuration.yaml` if nothing else uses it, and `sensor.todoist_due` from `recorder: exclude:` (the integration keeps the task lists out of the database itself).
   - Delete `todoist_api_bearer` from `secrets.yaml`.
   - Settings → Dashboards → ⋮ → Resources: delete the `trmnl-todoist-card.js` resource.
   - Installed the card with HACS? Remove *TRMNL Todoist Card* in HACS, then delete the repository under HACS → ⋮ → Custom repositories, so it can be added again as an integration. Copied it by hand? Delete `www/trmnl-todoist-card.js`.
2. **Restart**, then Settings → Entities: delete the old `sensor.todoist_due` (it shows as no longer provided), so the integration's sensor can take its name.
3. **Install** as above.

If the integration's sensor ends up as `sensor.todoist_due_2`, the old sensor is still registered: Home Assistant shows a repair notice. Delete the old one and rename the new one to `sensor.todoist_due`.

## Card options

```yaml
type: custom:trmnl-todoist-card
entity: sensor.todoist_due
max_items: 10
```

| Option | Default | Description |
| --- | --- | --- |
| `entity` | *required* | `sensor.todoist_due` from the integration. |
| `max_items` | `10` | Rows to show, 1–50. A number, or an entity ID (`input_number.*`, `number.*`, `sensor.*`) to change it from the UI. |
| `order` | `overdue_first` | `overdue_first` or `today_first`. |
| `overdue_sort` | `oldest` | `oldest` or `newest` first, within each priority. |
| `font_size` | `20` | Base size in px; everything scales from it. 20px fits about 11 rows on 800×480. |
| `title` | `Todo` | Header text. |
| `show_header` | `true` | Hide the header with `false`. |
| `strip_emoji` | `true` | Emoji dither to noise on 1-bit panels. |
| `empty_text` | `All caught up` | Shown when nothing is due. |

### Reading the display

| Element | Meaning |
| --- | --- |
| Black bar, filled ■ | Overdue |
| Outlined bar, hollow □ | Due today |
| `23d` | Days overdue |
| `14:00` | Due time today (blank: no time set) |
| White-on-black `DL` | Deadline is today |
| White-on-black `2d` | Deadline passed 2 days ago |
| `DL offline` in header | Deadlines and priorities could not be fetched; dates only |
| `+3 more` | Tasks beyond `max_items` |

## Mini card

![Mini card, 1-bit render at 400×240](https://raw.githubusercontent.com/twjdeboer/ha-trmnl-todoist/main/docs/preview-mini-1bit.png)

A compact list for part of a TRMNL screen, next to other cards: a quadrant (400×240), a column of a three-column layout, or any other slot. It shows the title and task names only: no sections, dates or projects. Same file and sensor as the full card; no extra install.

```yaml
type: custom:trmnl-todoist-mini-card
entity: sensor.todoist_due
```

It fills the height of its slot and fits as many rows as that height allows, re-fitting when the slot changes. Narrower slots keep the same rows and cut long names shorter. When there are more tasks than rows, the last row shows how many are left and the start of their names, as many as fit.

| Slot | Rows at `font_size: 16` |
| --- | --- |
| 400×240 (quadrant) | 9 |
| 266×240 (third column, half height) | 9 |
| 266×480 (third column, full height) | 20 |

The slot needs a height for this: a sections view with a set card height, a grid card, or a layout card. In a slot with no height (a masonry view, a vertical stack) the card is 240px high; set `height` to change that.

| Option | Default | Description |
| --- | --- | --- |
| `entity` | *required* | `sensor.todoist_due` from the integration. |
| `title` | `Todo` | Header text. |
| `show_count` | `true` | Total due today plus overdue, right of the title. |
| `height` | `auto` | `auto` fills the slot (240px if the slot has no height), or a fixed height in px. |
| `font_size` | `16` | Base size in px. Rows follow from it: smaller text fits more rows. |
| `order` | `overdue_first` | `overdue_first` or `today_first`. |
| `overdue_sort` | `oldest` | `oldest` or `newest` first, within each priority. |
| `strip_emoji` | `true` | Emoji dither to noise on 1-bit panels. |
| `empty_text` | `All caught up` | Shown when nothing is due. |

| Element | Meaning |
| --- | --- |
| Filled ■ / hollow □ | Overdue / due today |
| Small ◆ after the name | Deadline today or passed |
| `+5` and short names | Tasks that didn't fit, in the same order |

## Sensor

`sensor.todoist_due`: state is the total due today plus overdue; unavailable when no Todoist to-do lists respond. The task lists aren't recorded in the history database.

| Attribute | Content |
| --- | --- |
| `overdue_count`, `today_count` | Totals |
| `deadlines_ok` | `false` if the Todoist API call (deadlines and priorities) failed |
| `overdue`, `today` | Up to 50 each: `{summary, project, time, days, dl_days, priority}` |

- `days`: days since the effective due day (earlier of date and deadline).
- `time`: due time, only when the date (not the deadline) is that day.
- `dl_days`: days since the deadline if it is today or past, otherwise `null`.
- `priority`: 1–4 as in the Todoist app, 1 = p1 (urgent), 4 = p4 (none, or unknown).
- Order: priority first (p1 at the top), then overdue oldest first; today timed tasks by time, then deadlines, then the rest.

## Security

- **Task text is never inserted as HTML** (`textContent` only), so content from shared projects or email-forwarded tasks can't inject markup into the dashboard.
- **The Todoist token has full account access**; personal tokens can't be scoped. By default the integration uses the Todoist integration's token and stores none of its own. A token you enter is stored in Home Assistant's config entries, like the Todoist integration's. Keep Home Assistant backups encrypted.
- **The cards are served without authentication** (`/trmnl_todoist/`), like `/local/`. They hold no secrets.
- **Use a dedicated non-admin Home Assistant user** for the TRMNL HA app's access token.
- **Outbound access**: Home Assistant needs HTTPS to `api.todoist.com` (already required by the Todoist integration). Allow it if you block internet access from the Home Assistant network.

## Limitations

- Overdue means the due day is before today; a task due today at 09:00 stays under Today after 09:00.
- Deadlines and priorities are fetched for up to 2,000 tasks that are due today, overdue or have a deadline of today or earlier (10 API pages). Beyond that, tasks lose their deadline and sort as p4.
- Tasks update every minute; deadlines and priorities every 5 minutes.

## Development

```sh
pip install -r requirements_test.txt
pytest                                 # logic and Home Assistant tests

pip install playwright pillow && playwright install chromium
python3 tests/render/render.py         # renders the cards to tests/render/out/
python3 tests/render/render.py --docs  # also refreshes docs/preview-*.png
```

- `custom_components/trmnl_todoist/logic.py` holds the date, deadline and priority logic, with no Home Assistant imports; `tests/test_logic.py` tests it on its own.
- `tests/test_integration.py` runs the integration in Home Assistant's test harness: setup flow, sensor, API errors and paging, cards, the 1.x repair notice.
- The cards are `custom_components/trmnl_todoist/frontend/trmnl-todoist-card.js`; `tests/render/` renders them in headless Chromium and thresholds the result to 1-bit.

### Releasing

HACS installs from GitHub releases. To release:

1. Bump the version in `custom_components/trmnl_todoist/manifest.json`, `const.py`, the header of `frontend/trmnl-todoist-card.js`, and `CHANGELOG.md`. A test checks that they agree.
2. Push to `main` and check that the *Validate* workflow (HACS, hassfest, tests) passes.
3. Publish a GitHub release (not just a tag) named after the version, e.g. `v2.0.0`.

## License

[MIT](LICENSE)
