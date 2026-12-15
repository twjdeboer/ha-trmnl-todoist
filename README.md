# ha-trmnl-todoist

Home Assistant dashboard card that shows every Todoist task due today or overdue, across all projects, laid out for a 1-bit e-ink display (TRMNL OG, 800×480).

![1-bit render at 800×480](docs/preview-1bit.png)

- Tasks from all Todoist projects, each labelled with its project.
- A task's due day is the **earlier of its date and its deadline**; tasks with only a deadline are included.
- Overdue and today are distinguishable without colour or grey: inverted vs outlined section bars, filled vs hollow markers.
- Configurable number of rows (fixed, or from an `input_number`), `+N more` when truncated.
- Pure black and white, whole-pixel borders, emoji stripped, Todoist markdown flattened.
- No custom components or frontend dependencies: one template package, one card file.

## How it works

```
Todoist integration (todo.* entities) ──todo.get_items──┐
                                                         ├─► sensor.todoist_due ─► custom:trmnl-todoist-card ─► TRMNL HA app ─► TRMNL
Todoist API v1 /tasks/filter (deadlines) ─rest_command──┘     (trigger template,        (Lovelace, 1-bit layout)    (screenshot)
                                                                every 5 min)
```

- **Tasks, project names, dates** come from the core Todoist integration. `todo.get_items` reads the integration's cache, so it adds no Todoist API calls. New projects are picked up automatically (`integration_entities('todoist')`).
- **Deadlines** come from Todoist's API, one call every 5 minutes, because Home Assistant's to-do items have no deadline field. They are matched to the integration's tasks by task ID. If that call fails, the sensor keeps working on dates only and sets `deadlines_ok: false`.
- **All date maths runs in Home Assistant's timezone**, not in the browser: the screenshot browser may run in UTC.

## Requirements

- Home Assistant with the [Todoist integration](https://www.home-assistant.io/integrations/todoist/) configured. Written against Home Assistant 2026.12; needs 2024.10 or later for the `triggers:`/`actions:` template syntax.
- A Todoist API token (Todoist → Settings → Integrations → Developer).
- For the e-ink display: the [TRMNL HA app](https://github.com/usetrmnl/trmnl-home-assistant), sending to TRMNL cloud or a self-hosted server.

## Install

Paths are relative to the Home Assistant config folder (`/config`, shown as `homeassistant/` in File editor).

1. **Copy files**
   - `packages/todoist_due.yaml` → `packages/todoist_due.yaml`
   - `www/trmnl-todoist-card.js` → `www/trmnl-todoist-card.js`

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

4. **Check and restart**: Developer tools → YAML → Check configuration, then restart. A full restart is needed the first time `www/` is created and when `rest_command` entries are added.

5. **Dashboard resource**: Settings → Dashboards → ⋮ → Resources → Add resource
   - URL: `/local/trmnl-todoist-card.js?v=1.1.0` (change `?v=` on every update so browsers drop the cached copy)
   - Type: JavaScript module

6. **Dashboard**: create a dashboard with URL `dashboard-trmnl`, hide it from the sidebar, and paste `dashboards/trmnl-dashboard.yaml` into its raw configuration editor.

7. **TRMNL HA app**: capture `/dashboard-trmnl/todo` with the TRMNL OG preset or viewport `800x480`, palette `bw`, dither method `none`, zoom `1`. The card is already pure black and white, so dithering only adds speckle around the text.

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
| `overdue_sort` | `oldest` | `oldest` (Todoist's order) or `newest`. |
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
| `DL offline` in header | Deadlines could not be fetched; dates only |
| `+3 more` | Tasks beyond `max_items` |

## Sensor

`sensor.todoist_due`: state is the total due today plus overdue; unavailable when no Todoist to-do lists respond.

| Attribute | Content |
| --- | --- |
| `overdue_count`, `today_count` | Totals |
| `deadlines_ok` | `false` if the deadline API call failed |
| `overdue`, `today` | Up to 50 each: `{summary, project, time, days, dl_days}` |

- `days`: days since the effective due day (earlier of date and deadline).
- `time`: due time, only when the date (not the deadline) is that day.
- `dl_days`: days since the deadline if it is today or past, otherwise `null`.
- Order: overdue oldest first; today timed tasks by time, then deadlines, then the rest.

## Security

- **Task text is never inserted as HTML** (`textContent` only), so content from shared projects or email-forwarded tasks can't inject markup into the dashboard.
- **The Todoist token has full account access**; personal tokens can't be scoped. A read-only token needs your own OAuth app with the `data:read` scope. Keep `secrets.yaml` out of version control (it's in `.gitignore` here) and keep Home Assistant backups encrypted.
- **`/local/` (the `www` folder) is served without authentication.** The card holds no secrets; don't put anything sensitive in `www`.
- **Use a dedicated non-admin Home Assistant user** for the TRMNL HA app's access token.
- **Outbound access**: Home Assistant needs HTTPS to `api.todoist.com` (already required by the Todoist integration). Allow it if you block internet access from the Home Assistant network.

## Limitations

- Task priority isn't exposed by Home Assistant's Todoist to-do items, so there is no priority sorting.
- Overdue means the due day is before today; a task due today at 09:00 stays under Today after 09:00.
- The deadline query returns at most 200 tasks with a deadline of today or earlier (one API page).
- Updates every 5 minutes and at midnight rollover within 5 minutes.

## Development

```sh
pip install pyyaml jinja2              # template tests
python3 tests/test_sensor_template.py  # or: pytest tests/

pip install playwright pillow && playwright install chromium
python3 tests/render/render.py         # renders scenarios to tests/render/out/
python3 tests/render/render.py --docs  # also refreshes docs/preview-1bit.png
```

The template tests render the sensor template in a Jinja sandbox with stand-ins for Home Assistant's helpers (`now`, `as_datetime`, `as_local`, `strptime`, `state_attr`). They catch logic and syntax regressions but don't replace a check on a live Home Assistant.

## License

[MIT](LICENSE)
