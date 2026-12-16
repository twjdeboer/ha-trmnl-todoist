"""The task logic on its own: dates, deadlines, priorities, order."""

import datetime as dt
import importlib.util
from pathlib import Path
from zoneinfo import ZoneInfo

from .data import API_TASKS, LISTS, OVERDUE, PRIO_API_TASKS, TODAY, rows

# Load logic.py by path: it has no Home Assistant imports, the package does.
_PATH = Path(__file__).parents[1] / "custom_components" / "trmnl_todoist" / "logic.py"
_spec = importlib.util.spec_from_file_location("trmnl_todoist_logic", _PATH)
logic = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(logic)

TZ = ZoneInfo("Europe/Amsterdam")
TODAY_DATE = dt.date(2026, 12, 15)


def _local(value):
    return value.astimezone(TZ)


def _compute(api):
    return logic.compute(list(LISTS.values()), TODAY_DATE, api, _local)


def test_dates_and_deadlines():
    data = _compute(API_TASKS)
    assert data["ok"] is True and data["dl_ok"] is True
    assert rows(data["overdue"]) == OVERDUE
    assert rows(data["today"]) == TODAY
    assert {t["project"] for t in data["overdue"]} == {"🏠 Home", "🧾 Admin", "🚗 Car"}
    assert all(t["priority"] == 4 for t in data["overdue"] + data["today"])


def test_priority_first_then_date_order():
    data = _compute(PRIO_API_TASKS)
    assert [(t["summary"][0], t["priority"]) for t in data["overdue"]] == [
        ("I", 1), ("F", 2), ("A", 4), ("B", 4)]
    assert [(t["summary"][0], t["priority"]) for t in data["today"]] == [
        ("H", 1), ("E", 3), ("J", 4), ("G", 4), ("D", 4)]


def test_api_failure_falls_back_to_dates():
    data = _compute(None)
    assert data["ok"] is True and data["dl_ok"] is False
    assert [r[0] for r in rows(data["overdue"])] == ["A", "F"]
    assert all(t["dl_days"] is None and t["priority"] == 4 for t in data["overdue"] + data["today"])


def test_no_lists_is_not_ok():
    data = logic.compute([], TODAY_DATE, API_TASKS, _local)
    assert data["ok"] is False and data["overdue"] == [] and data["today"] == []


def test_due_values_as_dates_and_datetimes():
    to_local = _local
    assert logic.parse_due(dt.date(2026, 12, 15), to_local) == (TODAY_DATE, "")
    aware = dt.datetime(2026, 12, 14, 23, 15, tzinfo=dt.UTC)
    assert logic.parse_due(aware, to_local) == (TODAY_DATE, "00:15")
    assert logic.parse_due("2026-12-15T08:05:00", to_local) == (TODAY_DATE, "08:05")
    assert logic.parse_due(None, to_local) == (None, "")
