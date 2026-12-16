"""The integration in Home Assistant: setup flow, sensor, cards, upgrade warning."""

from __future__ import annotations

import json
import re
from pathlib import Path
from unittest.mock import patch

import aiohttp
import pytest
from homeassistant import config_entries
from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.trmnl_todoist.const import CARD_FILE, DOMAIN, URL_BASE, VERSION

from .data import API_TASKS, LISTS, OVERDUE, PRIO_API_TASKS, TODAY, rows

API = re.compile(r"^https://api\.todoist\.com/api/v1/tasks/filter")
ROOT = Path(__file__).parents[1]


@pytest.fixture
async def todoist(hass: HomeAssistant, freezer):
    """A configured Todoist integration: its config entry and to-do lists."""
    await hass.config.async_set_time_zone("Europe/Amsterdam")
    freezer.move_to("2026-12-15 00:30:00+01:00")
    MockConfigEntry(domain="todoist", data={"token": "todoist-token"}).add_to_hass(hass)
    registry = er.async_get(hass)
    for entity_id, (name, items) in LISTS.items():
        registry.async_get_or_create(
            "todo", "todoist", entity_id, suggested_object_id=entity_id.split(".")[1]
        )
        hass.states.async_set(entity_id, str(len(items)), {"friendly_name": name})

    async def get_items(call: ServiceCall):
        entity_id = call.data["entity_id"]
        return {entity_id: {"items": LISTS[entity_id][1]}}

    hass.services.async_register(
        "todo", "get_items", get_items, supports_response=SupportsResponse.ONLY
    )


def _api(aioclient_mock, tasks=API_TASKS, **kwargs):
    aioclient_mock.clear_requests()
    if kwargs:
        aioclient_mock.get(API, **kwargs)
    else:
        aioclient_mock.get(API, json={"results": tasks, "next_cursor": None})


async def _setup(hass, data=None):
    entry = MockConfigEntry(domain=DOMAIN, data=data or {}, title="TRMNL Todoist")
    entry.add_to_hass(hass)
    with patch("custom_components.trmnl_todoist.add_extra_js_url") as add_js:
        hass.config.components.add("frontend")
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    return entry, add_js


# --- setup flow ---


async def test_flow_uses_todoist_token(hass, todoist, aioclient_mock):
    _api(aioclient_mock)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"] == {}
    assert aioclient_mock.mock_calls[-1][3]["Authorization"] == "Bearer todoist-token"


async def test_flow_with_own_token(hass, todoist, aioclient_mock):
    _api(aioclient_mock)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"token": " own-token "}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"] == {"token": "own-token"}
    assert aioclient_mock.mock_calls[-1][3]["Authorization"] == "Bearer own-token"


@pytest.mark.parametrize(
    ("mock", "error"),
    [({"status": 401}, "invalid_auth"), ({"exc": aiohttp.ClientError()}, "cannot_connect"),
     ({"status": 500}, "cannot_connect")],
)
async def test_flow_errors(hass, todoist, aioclient_mock, mock, error):
    _api(aioclient_mock, **mock)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"base": error}


async def test_flow_needs_todoist(hass):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "todoist_missing"


async def test_flow_single_instance(hass, todoist, aioclient_mock):
    _api(aioclient_mock)
    await _setup(hass)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "single_instance_allowed"


async def test_reconfigure_token(hass, todoist, aioclient_mock):
    _api(aioclient_mock)
    entry, _ = await _setup(hass)
    result = await entry.start_reconfigure_flow(hass)
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {"token": "new"})
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "reconfigure_successful"
    assert entry.data == {"token": "new"}


# --- sensor ---


async def test_sensor(hass, todoist, aioclient_mock):
    _api(aioclient_mock)
    await _setup(hass)
    state = hass.states.get("sensor.todoist_due")
    assert state is not None, hass.states.async_entity_ids("sensor")
    assert state.state == "9"
    a = state.attributes
    assert a["overdue_count"] == 4 and a["today_count"] == 5 and a["deadlines_ok"] is True
    assert rows(a["overdue"]) == OVERDUE
    assert rows(a["today"]) == TODAY
    assert a["overdue"][0] == {"summary": "A due 5d ago", "project": "🏠 Home", "time": "",
                               "days": 5, "dl_days": None, "priority": 4}


async def test_sensor_priority_order(hass, todoist, aioclient_mock):
    _api(aioclient_mock, PRIO_API_TASKS)
    await _setup(hass)
    a = hass.states.get("sensor.todoist_due").attributes
    assert [t["summary"][0] for t in a["overdue"]] == ["I", "F", "A", "B"]
    assert [t["summary"][0] for t in a["today"]] == ["H", "E", "J", "G", "D"]


async def test_api_failure_keeps_dates(hass, todoist, aioclient_mock, caplog):
    _api(aioclient_mock, status=401)
    await _setup(hass)
    state = hass.states.get("sensor.todoist_due")
    assert state.attributes["deadlines_ok"] is False
    assert [t["summary"][0] for t in state.attributes["overdue"]] == ["A", "F"]
    assert "Todoist refused the token" in caplog.text


async def test_api_pages_followed(hass, todoist, aioclient_mock):
    url = "https://api.todoist.com/api/v1/tasks/filter"
    query = {"query": "today | overdue | deadline before: tomorrow", "lang": "en", "limit": "200"}
    # The mocker matches the first mock whose parameters the request contains:
    # register the page with the cursor first.
    aioclient_mock.get(url, json={"results": API_TASKS[4:], "next_cursor": None},
                       params={**query, "cursor": "c2"})
    aioclient_mock.get(url, json={"results": API_TASKS[:4], "next_cursor": "c2"}, params=query)
    await _setup(hass)
    assert len(aioclient_mock.mock_calls) == 2
    assert rows(hass.states.get("sensor.todoist_due").attributes["overdue"]) == OVERDUE


async def test_unavailable_without_todo_lists(hass, aioclient_mock):
    MockConfigEntry(domain="todoist", data={"token": "t"}).add_to_hass(hass)
    _api(aioclient_mock)
    await _setup(hass)
    assert hass.states.get("sensor.todoist_due").state == "unavailable"


async def test_unload(hass, todoist, aioclient_mock):
    _api(aioclient_mock)
    entry, _ = await _setup(hass)
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert entry.state is config_entries.ConfigEntryState.NOT_LOADED


# --- cards ---


async def test_cards_served_and_loaded(hass, todoist, aioclient_mock, hass_client_no_auth):
    _api(aioclient_mock)
    _, add_js = await _setup(hass)
    url = f"{URL_BASE}/{CARD_FILE}?v={VERSION}"
    add_js.assert_called_once_with(hass, url)
    client = await hass_client_no_auth()
    resp = await client.get(url)
    assert resp.status == 200
    assert "customElements.define" in await resp.text()


# --- upgrade from 1.x ---


async def test_legacy_package_raises_issue(hass, todoist, aioclient_mock):
    er.async_get(hass).async_get_or_create(
        "sensor", "template", "todoist_due_today_overdue", suggested_object_id="todoist_due"
    )
    _api(aioclient_mock)
    await _setup(hass)
    issue = ir.async_get(hass).async_get_issue(DOMAIN, "legacy_package")
    assert issue is not None
    assert issue.translation_placeholders == {"entity_id": "sensor.todoist_due"}
    # The old sensor holds the name; ours gets the next one until it is removed.
    assert hass.states.get("sensor.todoist_due_2") is not None


# --- versions agree ---


def test_versions_agree():
    manifest = json.loads((ROOT / "custom_components" / DOMAIN / "manifest.json").read_text())
    card = (ROOT / "custom_components" / DOMAIN / "frontend" / CARD_FILE).read_text()
    assert manifest["version"] == VERSION
    assert f"trmnl-todoist-card  v{VERSION}" in card
    strings = (ROOT / "custom_components" / DOMAIN / "strings.json").read_text()
    assert strings == (ROOT / "custom_components" / DOMAIN / "translations" / "en.json").read_text()
