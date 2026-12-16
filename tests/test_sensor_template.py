"""Offline tests for the sensor.todoist_due template logic.

Renders the template from packages/todoist_due.yaml in a Jinja sandbox that
mimics Home Assistant's template helpers, against mock todo.get_items and
Todoist API responses. Not a substitute for a live Home Assistant check, but
catches logic and syntax regressions.

Run:  python3 tests/test_sensor_template.py      (needs: pyyaml, jinja2)
  or  pytest tests/
"""

import ast
import datetime as dt
from pathlib import Path
from zoneinfo import ZoneInfo

import yaml
from jinja2.sandbox import ImmutableSandboxedEnvironment

PACKAGE = Path(__file__).resolve().parent.parent / "packages" / "todoist_due.yaml"
TZ = ZoneInfo("Europe/Amsterdam")
# Just after local midnight: the time of day most likely to expose timezone bugs.
NOW = dt.datetime(2026, 12, 15, 0, 30, tzinfo=TZ)

yaml.SafeLoader.add_constructor("!secret", lambda loader, node: f"<secret:{node.value}>")


def _load():
    cfg = yaml.safe_load(PACKAGE.read_text(encoding="utf-8"))
    tpl = cfg["template"][0]
    variables = next(a for a in tpl["actions"] if "variables" in a)["variables"]["todoist_due"]
    return cfg, variables, tpl["sensor"][0]


def _as_local(value):
    return (value.replace(tzinfo=TZ) if value.tzinfo is None else value).astimezone(TZ)


FRIENDLY = {
    "todo.home": "🏠 Home",
    "todo.admin": "🧾 Admin",
    "todo.car": "🚗 Car",
    "todo.inbox": "Inbox",
}
GLOBALS = {
    "now": lambda: NOW,
    "as_datetime": dt.datetime.fromisoformat,
    "as_local": _as_local,
    "strptime": lambda s, f: dt.datetime.strptime(s, f),
    "state_attr": lambda entity_id, attr: {"friendly_name": FRIENDLY.get(entity_id)}.get(attr),
}
ENV = ImmutableSandboxedEnvironment()

N = "needs_action"
RESP = {
    "todo.home": {"items": [
        {"summary": "A due 5d ago", "uid": "a", "status": N, "due": "2026-12-10"},
        {"summary": "B no date, deadline 2d ago", "uid": "b", "status": N},
        {"summary": "C no date, no deadline", "uid": "c", "status": N},
        {"summary": "D due tomorrow, deadline today", "uid": "d", "status": N, "due": "2026-12-16"},
    ]},
    "todo.admin": {"items": [
        {"summary": "E due today 14:00, deadline today", "uid": "e", "status": N,
         "due": "2026-12-15T14:00:00+01:00"},
        {"summary": "F due 3d ago, deadline today", "uid": "f", "status": N, "due": "2026-12-12"},
        {"summary": "G due today 09:00", "uid": "g", "status": N, "due": "2026-12-15T09:00:00+01:00"},
        {"summary": "H due today all-day", "uid": "h", "status": N, "due": "2026-12-15"},
        {"summary": "J UTC yesterday 23:15 = today 00:15 local", "uid": "j", "status": N,
         "due": "2026-12-14T23:15:00+00:00"},
        {"summary": "K future", "uid": "k", "status": N, "due": "2026-12-20"},
    ]},
    "todo.car": {"items": [
        {"summary": "I due today, deadline 1d ago", "uid": "i", "status": N, "due": "2026-12-15"},
    ]},
    "todo.inbox": {"items": []},
}
def _api(results):
    return {"status": 200, "headers": {}, "content": {"next_cursor": None, "results": results}}


def _dl(day):
    return {"date": day, "lang": "en"}


# API priority counts up: 1 = no priority (p4 in the app), 4 = urgent (p1).
DL_RESP = _api([
    {"id": "a", "deadline": None, "priority": 1},
    {"id": "b", "deadline": _dl("2026-12-13"), "priority": 1},
    {"id": "d", "deadline": _dl("2026-12-15"), "priority": 1},
    {"id": "e", "deadline": _dl("2026-12-15"), "priority": 1},
    {"id": "f", "deadline": _dl("2026-12-15"), "priority": 1},
    {"id": "g", "deadline": None, "priority": 1},
    {"id": "h", "deadline": None, "priority": 1},
    {"id": "i", "deadline": _dl("2026-12-14"), "priority": 1},
    {"id": "j", "deadline": None, "priority": 1},
    {"id": "not-in-ha", "deadline": _dl("2026-12-01"), "priority": 4},
])
PRIO_RESP = _api([
    {**t, "priority": {"i": 4, "f": 3, "h": 4, "e": 2}.get(t["id"], t["priority"])}
    for t in DL_RESP["content"]["results"]
])


def _render(template, variables):
    out = ENV.from_string(template, globals=GLOBALS).render(**variables)
    try:
        return ast.literal_eval(out)  # Home Assistant parses results to native types the same way
    except (ValueError, SyntaxError):
        return out


def _sensor(variables):
    _, var_tpl, sensor = _load()
    data = _render(var_tpl, variables)
    assert isinstance(data, dict), f"variables template did not produce a dict: {data!r}"
    ctx = {"todoist_due": data}
    return {
        "available": _render(sensor["availability"], ctx),
        "state": _render(sensor["state"], ctx),
        **{k: _render(v, ctx) for k, v in sensor["attributes"].items()},
    }


def _rows(items):
    return [(x["summary"][0], x["days"], x["time"], x["dl_days"]) for x in items]


def test_rest_command_query():
    cfg, _, _ = _load()
    url = cfg["rest_command"]["todoist_tasks_due"]["url"]
    assert url.startswith("https://api.todoist.com/api/v1/tasks/filter?")
    assert "query=today | overdue | deadline before: tomorrow&" in url and "lang=en" in url


def test_dates_and_deadlines():
    s = _sensor({"resp": RESP, "dl_resp": DL_RESP})
    assert s["available"] is True and s["deadlines_ok"] is True
    assert _rows(s["overdue"]) == [
        ("A", 5, "", None),
        ("F", 3, "", 0),
        ("B", 2, "", 2),
        ("I", 1, "", 1),
    ]
    assert _rows(s["today"]) == [
        ("J", 0, "00:15", None),
        ("G", 0, "09:00", None),
        ("E", 0, "14:00", 0),
        ("D", 0, "", 0),
        ("H", 0, "", None),
    ]
    assert s["state"] == 9 and s["overdue_count"] == 4 and s["today_count"] == 5
    assert all(x["priority"] == 4 for x in s["overdue"] + s["today"])


def test_priority_first_then_date_order():
    s = _sensor({"resp": RESP, "dl_resp": PRIO_RESP})
    # I p1, F p2, then A and B (p4) in date order.
    assert [(x["summary"][0], x["priority"]) for x in s["overdue"]] == [
        ("I", 1), ("F", 2), ("A", 4), ("B", 4)]
    # H p1, E p3, then J, G (timed), D (deadline) as before.
    assert [(x["summary"][0], x["priority"]) for x in s["today"]] == [
        ("H", 1), ("E", 3), ("J", 4), ("G", 4), ("D", 4)]


def test_deadline_api_error_falls_back_to_dates():
    for dl in ({"status": 401, "headers": {}, "content": "Unauthorized"}, None):
        variables = {"resp": RESP} if dl is None else {"resp": RESP, "dl_resp": dl}
        s = _sensor(variables)
        assert s["available"] is True and s["deadlines_ok"] is False
        assert [r[0] for r in _rows(s["overdue"])] == ["A", "F"]
        assert all(x["dl_days"] is None for x in s["overdue"] + s["today"])
        assert all(x["priority"] == 4 for x in s["overdue"] + s["today"])


def test_no_todo_lists_is_unavailable():
    s = _sensor({})
    assert s["available"] is False and s["state"] == 0


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"ok  {name}")
