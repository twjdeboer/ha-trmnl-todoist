# ha-trmnl-todoist

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz/docs/faq/custom_repositories/)
[![Validate](https://github.com/twjdeboer/ha-trmnl-todoist/actions/workflows/validate.yml/badge.svg)](https://github.com/twjdeboer/ha-trmnl-todoist/actions/workflows/validate.yml)

Home Assistant dashboard card that shows every Todoist task due today or overdue, across all projects, laid out for a 1-bit e-ink display (TRMNL OG, 800×480).

![1-bit render at 800×480](https://raw.githubusercontent.com/twjdeboer/ha-trmnl-todoist/main/docs/preview-1bit.png)

- Tasks from all Todoist projects, each labelled with its project.
- A task's due day is the **earlier of its date and its deadline**; tasks with only a deadline are included.
- Sorted by **Todoist priority** first (p1 at the top), then by date.
- Overdue and today are distinguishable without colour or grey: inverted vs outlined section bars, filled vs hollow markers.
- Configurable number of rows (fixed, or from an `input_number`), `+N more` when truncated.
- Pure black and white, whole-pixel borders, emoji stripped, Todoist markdown flattened.
- A compact mini card for a quarter or a column of the screen, next to other information.
- No custom components or frontend dependencies: one template package, one card file (installable with HACS).

## How it works

```
Todoist integration (todo.* entities) ──todo.get_items──┐
                                                         ├─► sensor.todoist_due ─► custom:trmnl-todoist-card ─► TRMNL HA app ─► TRMNL
Todoist API v1 (deadlines, priorities) ───rest_command──┘     (trigger template,        (Lovelace, 1-bit layout)    (screenshot)
                                                                every 5 min)
```

- **Tasks, project names, dates** come from the core Todoist integration. `todo.get_items` reads the integration's cache, so it adds no Todoist API calls. New projects are picked up automatically (`integration_entities('todoist')`).
- **Deadlines and priorities** come from Todoist's API, one call every 5 minutes, because Home Assistant's to-do items have neither. They are matched to the integration's tasks by task ID. If that call fails, the sensor keeps working on dates only, without priority sorting, and sets `deadlines_ok: false`.
- **All date maths runs in Home Assistant's timezone**, not in the browser: the screenshot browser may run in UTC.

## Requirements

- Home Assistant with the [Todoist integration](https://www.home-assistant.io/integrations/todoist/) configured. Written against Home Assistant 2026.12; needs 2024.10 or later for the `triggers:`/`actions:` template syntax.
- A Todoist API token (Todoist → Settings → Integrations → Developer).
- For the e-ink display: the [TRMNL HA app](https://github.com/usetrmnl/trmnl-home-assistant), sending to TRMNL cloud or a self-hosted server.

## Install

The install has two parts: the **card** (via HACS or by hand) and the **sensor package** (always by hand, because HACS can't install Home Assistant packages). Paths are relative to the Home Assistant config folder (`/config`, shown as `homeassistant/` in File editor).

### 1. Card

**With HACS (recommended)**

[![Open your Home Assistant instance and open this repository inside HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=twjdeboer&repository=ha-trmnl-todoist&category=plugin)

Or by hand: HACS → ⋮ → Custom repositories → repository `https://github.com/twjdeboer/ha-trmnl-todoist`, type **Dashboard**. Then open *TRMNL Todoist Card* in HACS and download it. HACS adds the dashboard resource (`/hacsfiles/ha-trmnl-todoist/trmnl-todoist-card.js`) and updates it for you; reload the browser after downloading.

**Manually**

1. Copy `dist/trmnl-todoist-card.js` → `www/trmnl-todoist-card.js`.
2. Settings → Dashboards → ⋮ → Resources → Add resource
   - URL: `/local/trmnl-todoist-card.js?v=1.2.0` (change `?v=` on every update so browsers drop the cached copy)
   - Type: JavaScript module

   A full restart is needed the first time `www/` is created.

### 2. Sensor package

1. **Copy** `packages/todoist_due.yaml` → `packages/todoist_due.yaml`.

2. **`configuration.yaml`**: enable packages and keep the sensor's large attributes out of the recorder database. Merge into existing `homeassistant:` / `recorder:` blocks if you have them.
   ```yaml
   homeassistant:
     packages: !include_dir_named packages

   recorder:
     exclude:
       entities:
         - sensor.todoist_due
   ```

3. **`secrets.yaml`**: add the token, including the word `Bearer` (see `secrets.yaml.example`).
   ```yaml
   todoist_api_bearer: "Bearer <your Todoist API token>"
   ```

4. **Check and restart**: Developer tools → YAML → Check configuration, then restart. A full restart is needed when `rest_command` entries are added.

### 3. Dashboard and TRMNL

1. **Dashboard**: create a dashboard with URL `dashboard-trmnl`, hide it from the sidebar, and paste `dashboards/trmnl-dashboard.yaml` into its raw configuration editor.

2. **TRMNL HA app**: capture `/dashboard-trmnl/todo` with the TRMNL OG preset or viewport `800x480`, palette `bw`, dither method `none`, zoom `1`. The card is already pure black and white, so dithering only adds speckle around the text.

## Card options

```yaml
type: custom:trmnl-todoist-card
entity: sensor.todoist_due
max_items: 10
```

| Option | Default | Description |
| --- | --- | --- |
| `entity` | *required* | The sensor from `packages/todoist_due.yaml`. |
| `max_items` | `10` | Rows to show, 1–50. A number, or an entity ID (`input_number.*`, `number.*`, `sensor.*`) to change it from the UI. |
| `order` | `overdue_first` | `overdue_first` or `today_first`. |
| `overdue_sort` | `oldest` | `oldest` or `newest` first, within each priority. |
| `font_size` | `20` | Base size in px; everything scales from it. 20px fits about 11 rows on 800×480. |
| `title` | `Todo` | Header text. |
| `show_header` | `true` | Hide the header with `false`. |
| `strip_emoji` | `true` | Emoji dither to noise on 1-bit panels. |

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
| `entity` | *required* | The sensor from `packages/todoist_due.yaml`. |
| `title` | `Todo` | Header text. |
| `show_count` | `true` | Total due today plus overdue, right of the title. |
| `height` | `auto` | `auto` fills the slot (240px if the slot has no height), or a fixed height in px. |
| `font_size` | `16` | Base size in px. Rows follow from it: smaller text fits more rows. |
| `order` | `overdue_first` | `overdue_first` or `today_first`. |
| `overdue_sort` | `oldest` | `oldest` or `newest` first, within each priority. |
| `strip_emoji` | `true` | Emoji dither to noise on 1-bit panels. |

| Element | Meaning |
| --- | --- |
| Filled ■ / hollow □ | Overdue / due today |
| Small ◆ after the name | Deadline today or passed |
| `+5` and short names | Tasks that didn't fit, in the same order |

## Sensor

`sensor.todoist_due`: state is the total due today plus overdue; unavailable when no Todoist to-do lists respond.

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
- **The Todoist token has full account access**; personal tokens can't be scoped. A read-only token needs your own OAuth app with the `data:read` scope. Keep `secrets.yaml` out of version control (it's in `.gitignore` here) and keep Home Assistant backups encrypted.
- **`/local/` (the `www` folder) and `/hacsfiles/` are served without authentication.** The card holds no secrets; don't put anything sensitive in `www`.
- **Use a dedicated non-admin Home Assistant user** for the TRMNL HA app's access token.
- **Outbound access**: Home Assistant needs HTTPS to `api.todoist.com` (already required by the Todoist integration). Allow it if you block internet access from the Home Assistant network.

## Limitations

- Overdue means the due day is before today; a task due today at 09:00 stays under Today after 09:00.
- The Todoist API query returns at most 200 tasks that are due today, overdue or have a deadline of today or earlier (one API page). Beyond that, tasks lose their deadline and sort as p4.
- Updates every 5 minutes and at midnight rollover within 5 minutes.

## Development

```sh
pip install pyyaml jinja2              # template tests
python3 tests/test_sensor_template.py  # or: pytest tests/

pip install playwright pillow && playwright install chromium
python3 tests/render/render.py         # renders scenarios to tests/render/out/
python3 tests/render/render.py --docs  # also refreshes docs/preview-*.png
```

The template tests render the sensor template in a Jinja sandbox with stand-ins for Home Assistant's helpers (`now`, `as_datetime`, `as_local`, `strptime`, `state_attr`). They catch logic and syntax regressions but don't replace a check on a live Home Assistant.

### Releasing

HACS installs from GitHub releases. To release:

1. Bump the version in the header of `dist/trmnl-todoist-card.js`, the `?v=` in this README, and `CHANGELOG.md`.
2. Push to `main` and check that the *Validate* workflow (HACS validation and template tests) passes.
3. Publish a GitHub release (not just a tag) named after the version, e.g. `v1.2.0`.

## License

[MIT](LICENSE)
