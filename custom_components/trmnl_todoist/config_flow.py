"""Set up TRMNL Todoist from the UI."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_TOKEN
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)

from .api import TodoistApiError, TodoistAuthError, async_fetch_tasks
from .const import DOMAIN, TODOIST_DOMAIN
from .coordinator import todoist_integration_token

SCHEMA = vol.Schema(
    {vol.Optional(CONF_TOKEN): TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))}
)


class TrmnlTodoistConfigFlow(ConfigFlow, domain=DOMAIN):
    """One step: an optional token, else the Todoist integration's."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if not self.hass.config_entries.async_entries(TODOIST_DOMAIN):
            return self.async_abort(reason="todoist_missing")
        errors: dict[str, str] = {}
        if user_input is not None:
            data, errors = await self._async_validate(user_input)
            if not errors:
                return self.async_create_entry(title="TRMNL Todoist", data=data)
        return self.async_show_form(step_id="user", data_schema=SCHEMA, errors=errors)

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            data, errors = await self._async_validate(user_input)
            if not errors:
                return self.async_update_reload_and_abort(
                    self._get_reconfigure_entry(), data=data
                )
        return self.async_show_form(step_id="reconfigure", data_schema=SCHEMA, errors=errors)

    async def _async_validate(
        self, user_input: dict[str, Any]
    ) -> tuple[dict[str, Any], dict[str, str]]:
        """Check the token with one small API call. Empty token: the Todoist integration's."""
        entered = (user_input.get(CONF_TOKEN) or "").strip()
        token = entered or todoist_integration_token(self.hass)
        if not token:
            return {}, {"base": "no_token"}
        try:
            await async_fetch_tasks(
                async_get_clientsession(self.hass), token, page_size=1, max_pages=1
            )
        except TodoistAuthError:
            return {}, {"base": "invalid_auth"}
        except TodoistApiError:
            return {}, {"base": "cannot_connect"}
        return ({CONF_TOKEN: entered} if entered else {}), {}
