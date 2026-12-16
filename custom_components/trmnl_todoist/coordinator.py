"""Collects tasks due today and overdue from the Todoist integration and API."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_TOKEN
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .api import TodoistApiError, TodoistAuthError, async_fetch_tasks
from .const import API_INTERVAL, DOMAIN, LOGGER, TODOIST_DOMAIN, UPDATE_INTERVAL
from .logic import compute

type TrmnlTodoistConfigEntry = ConfigEntry[TodoistDueCoordinator]


def todoist_integration_token(hass: HomeAssistant) -> str | None:
    """The API token of the Todoist integration, if it is set up."""
    for entry in hass.config_entries.async_entries(TODOIST_DOMAIN):
        if token := entry.data.get(CONF_TOKEN):
            return token
    return None


def resolve_token(hass: HomeAssistant, entry: ConfigEntry) -> str | None:
    """The token entered during setup, else the Todoist integration's."""
    return entry.data.get(CONF_TOKEN) or todoist_integration_token(hass)


class TodoistDueCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Every minute: to-do items (from cache). Every 5 minutes: the Todoist API."""

    config_entry: TrmnlTodoistConfigEntry

    def __init__(self, hass: HomeAssistant, entry: TrmnlTodoistConfigEntry) -> None:
        super().__init__(
            hass,
            LOGGER,
            name=DOMAIN,
            update_interval=UPDATE_INTERVAL,
            config_entry=entry,
        )
        self._api_tasks: list[dict[str, Any]] | None = None
        self._api_checked: float | None = None
        self._api_error_logged = False

    async def _async_update_data(self) -> dict[str, Any]:
        lists = await self._async_todo_lists()
        await self._async_refresh_api()
        return compute(lists, dt_util.now().date(), self._api_tasks, dt_util.as_local)

    async def _async_todo_lists(self) -> list[tuple[str, list[dict[str, Any]]]]:
        """Open items of each Todoist to-do list, read from the integration's cache."""
        registry = er.async_get(self.hass)
        entity_ids = [
            e.entity_id
            for e in registry.entities.values()
            if e.platform == TODOIST_DOMAIN and e.domain == "todo" and not e.disabled
        ]
        lists = []
        for entity_id in entity_ids:
            try:
                resp = await self.hass.services.async_call(
                    "todo",
                    "get_items",
                    {"entity_id": entity_id, "status": ["needs_action"]},
                    blocking=True,
                    return_response=True,
                )
            except HomeAssistantError as err:
                LOGGER.debug("Skipping %s: %s", entity_id, err)
                continue
            items = (resp or {}).get(entity_id, {}).get("items", [])
            state = self.hass.states.get(entity_id)
            project = (state.attributes.get("friendly_name") if state else None) or entity_id
            lists.append((project, items))
        return lists

    async def _async_refresh_api(self) -> None:
        """Deadlines and priorities, at most every API_INTERVAL."""
        now = self.hass.loop.time()
        if self._api_checked is not None and now - self._api_checked < API_INTERVAL.total_seconds():
            return
        self._api_checked = now
        token = resolve_token(self.hass, self.config_entry)
        if not token:
            self._api_tasks = None
            self._log_api_error("No Todoist token: set up the Todoist integration or enter a token")
            return
        try:
            self._api_tasks = await async_fetch_tasks(async_get_clientsession(self.hass), token)
        except TodoistAuthError as err:
            self._api_tasks = None
            self._log_api_error(f"{err}; reconfigure TRMNL Todoist with a valid token")
        except TodoistApiError as err:
            self._api_tasks = None
            self._log_api_error(str(err))
        else:
            if self._api_error_logged:
                LOGGER.info("Todoist API reachable again; deadlines and priorities are back")
            self._api_error_logged = False

    def _log_api_error(self, message: str) -> None:
        """Log once per outage; the sensor shows deadlines_ok: false meanwhile."""
        if not self._api_error_logged:
            LOGGER.warning("Deadlines and priorities unavailable: %s", message)
            self._api_error_logged = True
