"""Tasks due today and overdue, from to-do items and Todoist API tasks.

Pure Python with no Home Assistant imports, so it can be tested on its own.
A task's due day is the earlier of its date and its deadline. Dates come from
the Todoist integration's to-do items; deadlines and priorities come from the
Todoist API and are matched to the items by task id.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Any

MAX_LISTED = 50  # tasks per section in the sensor attributes

Task = dict[str, Any]


def parse_due(
    value: Any, to_local: Callable[[dt.datetime], dt.datetime]
) -> tuple[dt.date | None, str]:
    """Return (due day, "HH:MM" or "") for a to-do item's due value."""
    if value is None or value == "":
        return None, ""
    if isinstance(value, dt.datetime):
        moment = value
    elif isinstance(value, dt.date):
        return value, ""
    else:
        text = str(value)
        if len(text) <= 10:
            return dt.date.fromisoformat(text[:10]), ""
        moment = dt.datetime.fromisoformat(text)
    if moment.tzinfo is not None:
        moment = to_local(moment)
    return moment.date(), moment.strftime("%H:%M")


def index_api_tasks(
    results: Iterable[Mapping[str, Any]],
) -> tuple[dict[str, dt.date], dict[str, int]]:
    """Deadlines and priorities by task id.

    The API counts priority up (4 = urgent); the app counts down (p1 = urgent),
    so priorities are returned as in the app: 1 = p1 ... 4 = p4 (none).
    """
    deadlines: dict[str, dt.date] = {}
    priorities: dict[str, int] = {}
    for task in results:
        task_id = task.get("id")
        if not task_id:
            continue
        deadline = task.get("deadline")
        if isinstance(deadline, Mapping) and deadline.get("date"):
            deadlines[task_id] = dt.date.fromisoformat(str(deadline["date"])[:10])
        priority = task.get("priority")
        if priority in (1, 2, 3, 4):
            priorities[task_id] = 5 - priority
    return deadlines, priorities


def compute(
    lists: Sequence[tuple[str, Sequence[Mapping[str, Any]]]],
    today: dt.date,
    api_tasks: Iterable[Mapping[str, Any]] | None,
    to_local: Callable[[dt.datetime], dt.datetime],
) -> dict[str, Any]:
    """Sort the open items of each to-do list into overdue and today.

    lists      (project name, open to-do items) per Todoist to-do list
    api_tasks  Todoist API tasks, or None if the API call failed
    Returns {ok, dl_ok, overdue, today}; ok is False when no list responded.
    """
    deadlines, priorities = index_api_tasks(api_tasks or [])
    overdue: list[Task] = []
    due_today: list[Task] = []
    for project, items in lists:
        for item in items:
            due_day, hm = parse_due(item.get("due"), to_local)
            uid = item.get("uid")
            dl_day = deadlines.get(uid)
            dates = [d for d in (due_day, dl_day) if d is not None]
            if not dates:
                continue
            eff = min(dates)
            age = (today - eff).days
            if age < 0:
                continue
            task = {
                "summary": item.get("summary", ""),
                "project": project,
                "time": hm if due_day == eff else "",
                "days": age,
                "dl_days": (today - dl_day).days
                if dl_day is not None and dl_day <= today
                else None,
                "priority": priorities.get(uid, 4),
            }
            (overdue if age > 0 else due_today).append(task)

    # Stable sorts, last key first: priority, then the date order.
    overdue.sort(key=lambda t: t["time"])
    overdue.sort(key=lambda t: t["days"], reverse=True)
    overdue.sort(key=lambda t: t["priority"])
    timed = sorted((t for t in due_today if t["time"]), key=lambda t: t["time"])
    untimed = [t for t in due_today if not t["time"]]
    today_sorted = (
        timed
        + [t for t in untimed if t["dl_days"] is not None]
        + [t for t in untimed if t["dl_days"] is None]
    )
    today_sorted.sort(key=lambda t: t["priority"])
    return {
        "ok": len(lists) > 0,
        "dl_ok": api_tasks is not None,
        "overdue": overdue,
        "today": today_sorted,
    }
