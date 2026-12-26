# Changelog

## 2.2.0 — Unreleased

- Climate card: temperature and humidity come from the sensors selected in each area's settings, as on Home Assistant's area cards (before: every sensor in the area, averaged, so an oven could count). Rooms without a selection work as before.
- Climate card: area icons before the room names (`show_icons`).
- Climate card: a flame marks rooms that are heating: below their setpoint (`input_number.temp_<room>_target`, `setpoint_entity`), or with a thermostat that is heating. More heaters with `heating_entities`.
- Climate card: `exclude_floors` leaves out every area on a floor, such as technical rooms.
- Agenda card: every day shows, also without events: *All done for today* under Today (`done_text`), *Nothing planned* under later days (`empty_text`).
- Columns card: 6px of white space above the columns (`padding_top`), so the headers sit clear of the screen's edge.
- Example overview: climate column a little wider, Todo column a little narrower.

## 2.1.0 — Unreleased

Cards for a three-column overview screen; see *Overview dashboard* in the README and `dashboards/trmnl-overview.yaml`.

- `custom:trmnl-columns-card`: cards side by side at an exact height (480px by default), with a rule between columns. In each column one card fills the spare height.
- `custom:trmnl-climate-card`: temperature, humidity and CO₂ per area, found from the sensors assigned to each area. CO₂ at or above 1000 ppm (`co2_threshold`) is white on black. Leave out technical rooms with `exclude_areas`.
- `custom:trmnl-agenda-card`: upcoming events for 3 days (`days`), grouped by day. Finished events drop off; events under way show `now`. Uses the calendars in `entities`, or every calendar except the Todoist integration's.
- `custom:trmnl-parcels-card`: active parcels from Parcel Tracker, with pickup and problems white on black. Hidden when there are none.
- Fix: cards could fail with "Custom element doesn't exist" after a page load. Home Assistant's frontend replaces its custom element registry when it starts, and the integration's script could run before that. The cards are now defined once the frontend has started.

## 2.0.0 — Unreleased

Now a Home Assistant integration, installed with HACS as type **Integration**. It replaces the 1.x YAML package and card; see *Upgrading from 1.x* in the README.

- Set up from the UI (Settings → Devices & services). No `configuration.yaml`, `secrets.yaml` or recorder edits: it reuses the Todoist integration's token (or one you enter), and keeps the task lists out of the history database itself.
- The integration serves both cards and loads them on every dashboard, with its version in the URL, so there is no resource to add and no stale cached card after updates.
- `sensor.todoist_due` keeps its state and attributes; both cards work unchanged.
- Tasks update every minute (was 5); deadlines and priorities every 5 minutes.
- Deadlines and priorities for up to 2,000 tasks (was 200): the API's pages are followed.
- A repair notice appears while the 1.x sensor is still registered.
- Tests run the integration in Home Assistant's test harness; CI adds hassfest.
- Cards: "All caught up" when nothing is due (was "Nothing due today"), configurable with `empty_text`.

## 1.2.0 — 2026-12-16

- Installable as a HACS custom repository (type Dashboard): `hacs.json`, card moved from `www/` to `dist/trmnl-todoist-card.js`.
- GitHub Actions workflow with HACS validation and the template tests.
- Tasks sorted by Todoist priority first (p1 at the top), then by date. The sensor's API call (renamed `rest_command.todoist_tasks_due`) now fetches priorities and deadlines for every task due today or overdue; each task gets a `priority` attribute (1–4, as in the app). Restart Home Assistant after updating the package.
- New `custom:trmnl-todoist-mini-card`: compact list for a quadrant or column of the screen. Task names only, fills the height of its slot, and ends with a summary row when there are more tasks than rows.

## 1.1.0 — 2026-12-15

- Due day is now the earlier of a task's date and its deadline; tasks with only a deadline are included.
- Deadlines fetched from the Todoist API v1 (`rest_command.todoist_deadlines_due`), matched to the integration's tasks by task ID. Falls back to dates only if the call fails (`deadlines_ok: false`).
- Card: white-on-black chip when a deadline is today (`DL`) or past (`2d`); `DL offline` in the header when deadlines are unavailable.
- Sensor updates every 5 minutes instead of every minute.

## 1.0.0 — 2026-12-15

- `sensor.todoist_due`: tasks due today or overdue across all Todoist projects, from the Todoist integration's to-do entities.
- `custom:trmnl-todoist-card`: 1-bit layout for TRMNL OG (800×480), configurable row count, section order and overdue sort.
