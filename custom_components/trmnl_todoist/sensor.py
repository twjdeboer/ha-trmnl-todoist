"""sensor.todoist_due: tasks due today plus overdue."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .coordinator import TodoistDueCoordinator, TrmnlTodoistConfigEntry
from .logic import MAX_LISTED


async def async_setup_entry(
    hass: HomeAssistant,
    entry: TrmnlTodoistConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the sensor."""
    async_add_entities([TodoistDueSensor(entry.runtime_data)])


class TodoistDueSensor(CoordinatorEntity[TodoistDueCoordinator], SensorEntity):
    """State: number of tasks due today plus overdue. Attributes: the tasks."""

    _attr_has_entity_name = True
    _attr_translation_key = "todoist_due"
    # The task lists change often and can be large: keep them out of the database.
    _unrecorded_attributes = frozenset({"overdue", "today"})

    def __init__(self, coordinator: TodoistDueCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.config_entry.entry_id}_due"

    @property
    def available(self) -> bool:
        """Unavailable when no Todoist to-do list responds."""
        return super().available and bool(self.coordinator.data.get("ok"))

    @property
    def native_value(self) -> int:
        data = self.coordinator.data
        return len(data["overdue"]) + len(data["today"])

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        data = self.coordinator.data
        return {
            "overdue_count": len(data["overdue"]),
            "today_count": len(data["today"]),
            "deadlines_ok": data["dl_ok"],
            "overdue": data["overdue"][:MAX_LISTED],
            "today": data["today"][:MAX_LISTED],
        }
