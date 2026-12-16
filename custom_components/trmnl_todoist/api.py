"""Todoist API v1: the open tasks that matter for today, with deadlines and priorities."""

from __future__ import annotations

from typing import Any

import aiohttp

API_URL = "https://api.todoist.com/api/v1/tasks/filter"
# Due today, overdue, or a deadline of today or earlier. lang=en pins the filter
# keywords to English whatever the Todoist app language is.
QUERY = "today | overdue | deadline before: tomorrow"
PAGE_SIZE = 200
MAX_PAGES = 10
TIMEOUT = aiohttp.ClientTimeout(total=15)


class TodoistApiError(Exception):
    """The Todoist API could not be reached or answered with an error."""


class TodoistAuthError(TodoistApiError):
    """The Todoist API refused the token."""


async def async_fetch_tasks(
    session: aiohttp.ClientSession,
    token: str,
    *,
    page_size: int = PAGE_SIZE,
    max_pages: int = MAX_PAGES,
) -> list[dict[str, Any]]:
    """Return the tasks matching QUERY, following the API's pages."""
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    tasks: list[dict[str, Any]] = []
    cursor: str | None = None
    for _ in range(max_pages):
        params = {"query": QUERY, "lang": "en", "limit": str(page_size)}
        if cursor:
            params["cursor"] = cursor
        try:
            async with session.get(
                API_URL, params=params, headers=headers, timeout=TIMEOUT
            ) as resp:
                if resp.status in (401, 403):
                    raise TodoistAuthError(f"Todoist refused the token (HTTP {resp.status})")
                if resp.status != 200:
                    raise TodoistApiError(f"Todoist answered HTTP {resp.status}")
                body = await resp.json()
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            raise TodoistApiError(f"Todoist API request failed: {err}") from err
        if not isinstance(body, dict):
            raise TodoistApiError("Unexpected answer from the Todoist API")
        tasks.extend(t for t in body.get("results", []) if isinstance(t, dict))
        cursor = body.get("next_cursor")
        if not cursor:
            break
    return tasks
