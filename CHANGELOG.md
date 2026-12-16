# Changelog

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
