"""Sample to-do items and Todoist API answers, shared by the tests.

"Now" is 2026-12-15 00:30 in Europe/Amsterdam: just after local midnight, the
time of day most likely to expose timezone bugs.
"""

N = "needs_action"

LISTS = {
    "todo.home": ("🏠 Home", [
        {"summary": "A due 5d ago", "uid": "a", "status": N, "due": "2026-12-10"},
        {"summary": "B no date, deadline 2d ago", "uid": "b", "status": N},
        {"summary": "C no date, no deadline", "uid": "c", "status": N},
        {"summary": "D due tomorrow, deadline today", "uid": "d", "status": N,
         "due": "2026-12-16"},
    ]),
    "todo.admin": ("🧾 Admin", [
        {"summary": "E due today 14:00, deadline today", "uid": "e", "status": N,
         "due": "2026-12-15T14:00:00+01:00"},
        {"summary": "F due 3d ago, deadline today", "uid": "f", "status": N, "due": "2026-12-12"},
        {"summary": "G due today 09:00", "uid": "g", "status": N,
         "due": "2026-12-15T09:00:00+01:00"},
        {"summary": "H due today all-day", "uid": "h", "status": N, "due": "2026-12-15"},
        {"summary": "J UTC yesterday 23:15 = today 00:15 local", "uid": "j", "status": N,
         "due": "2026-12-14T23:15:00+00:00"},
        {"summary": "K future", "uid": "k", "status": N, "due": "2026-12-20"},
    ]),
    "todo.car": ("🚗 Car", [
        {"summary": "I due today, deadline 1d ago", "uid": "i", "status": N, "due": "2026-12-15"},
    ]),
    "todo.inbox": ("Inbox", []),
}


def _dl(day):
    return {"date": day, "lang": "en"}


# API priority counts up: 1 = no priority (p4 in the app), 4 = urgent (p1).
API_TASKS = [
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
]
PRIO_API_TASKS = [
    {**t, "priority": {"i": 4, "f": 3, "h": 4, "e": 2}.get(t["id"], t["priority"])}
    for t in API_TASKS
]

# Expected rows: (first letter of summary, days, time, dl_days)
OVERDUE = [("A", 5, "", None), ("F", 3, "", 0), ("B", 2, "", 2), ("I", 1, "", 1)]
TODAY = [("J", 0, "00:15", None), ("G", 0, "09:00", None), ("E", 0, "14:00", 0),
         ("D", 0, "", 0), ("H", 0, "", None)]


def rows(tasks):
    return [(t["summary"][0], t["days"], t["time"], t["dl_days"]) for t in tasks]
