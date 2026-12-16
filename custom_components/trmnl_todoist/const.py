"""Constants for TRMNL Todoist."""

from __future__ import annotations

import logging
from datetime import timedelta

DOMAIN = "trmnl_todoist"
VERSION = "2.0.0"
LOGGER = logging.getLogger(__package__)

TODOIST_DOMAIN = "todoist"

# To-do items come from the Todoist integration's cache: cheap, so every minute.
UPDATE_INTERVAL = timedelta(minutes=1)
# Deadlines and priorities come from the Todoist API: one call every 5 minutes.
API_INTERVAL = timedelta(minutes=5)

# The cards, served by the integration and loaded on every dashboard.
URL_BASE = f"/{DOMAIN}"
CARD_FILE = "trmnl-todoist-card.js"

# unique_id of the sensor from the YAML package of version 1.x.
LEGACY_TEMPLATE_UNIQUE_ID = "todoist_due_today_overdue"
