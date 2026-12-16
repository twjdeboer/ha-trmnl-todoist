"""TRMNL Todoist: Todoist tasks due today and overdue, with cards for 1-bit e-ink."""

from __future__ import annotations

from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.typing import ConfigType

from .const import CARD_FILE, DOMAIN, LEGACY_TEMPLATE_UNIQUE_ID, LOGGER, URL_BASE, VERSION
from .coordinator import TodoistDueCoordinator, TrmnlTodoistConfigEntry

PLATFORMS = [Platform.SENSOR]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the cards and load them on every dashboard."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(URL_BASE, str(Path(__file__).parent / "frontend"), cache_headers=False)]
    )
    if "frontend" in hass.config.components:
        # The version in the URL makes browsers fetch the new file after an update.
        add_extra_js_url(hass, f"{URL_BASE}/{CARD_FILE}?v={VERSION}")
    else:
        LOGGER.warning("Frontend not loaded; the TRMNL Todoist cards are not available")
    return True


async def async_setup_entry(hass: HomeAssistant, entry: TrmnlTodoistConfigEntry) -> bool:
    """Set up the sensor."""
    _check_legacy_package(hass)
    coordinator = TodoistDueCoordinator(hass, entry)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: TrmnlTodoistConfigEntry) -> bool:
    """Unload the sensor."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


def _check_legacy_package(hass: HomeAssistant) -> None:
    """Ask to remove the 1.x YAML package, whose sensor holds sensor.todoist_due."""
    legacy = er.async_get(hass).async_get_entity_id(
        "sensor", "template", LEGACY_TEMPLATE_UNIQUE_ID
    )
    if legacy:
        ir.async_create_issue(
            hass,
            DOMAIN,
            "legacy_package",
            is_fixable=False,
            severity=ir.IssueSeverity.WARNING,
            translation_key="legacy_package",
            translation_placeholders={"entity_id": legacy},
            learn_more_url="https://github.com/twjdeboer/ha-trmnl-todoist#upgrading-from-1x",
        )
    else:
        ir.async_delete_issue(hass, DOMAIN, "legacy_package")
