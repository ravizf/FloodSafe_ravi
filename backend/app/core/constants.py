"""Shared domain constants. Values are stored as strings for portability."""

RISK_LEVELS = ("LOW", "MODERATE", "HIGH", "CRITICAL")
SEVERITIES = ("MINOR", "MODERATE", "SEVERE", "EXTREME")
USER_ROLES = ("ADMIN", "RESPONDER", "VIEWER")
STATION_STATUS = ("ACTIVE", "MAINTENANCE", "OFFLINE")
SENSOR_SOURCES = ("SIMULATED", "MANUAL", "IMPORTED")
SHELTER_STATUS = ("OPEN", "FULL", "CLOSED")
UNIT_STATUS = ("AVAILABLE", "ASSIGNED", "EN_ROUTE", "OFFLINE")
ROUTE_STATUS = ("OPEN", "RESTRICTED", "BLOCKED")
INCIDENT_STATUS = ("OPEN", "IN_PROGRESS", "RESOLVED")
ADVISORY_STATUS = ("DRAFT", "ACTIVE", "ACKNOWLEDGED", "EXPIRED")
REPORT_STATUS = ("UNVERIFIED", "VERIFIED", "REJECTED")

DISCLAIMER = (
    "FloodSafe is an academic flood-risk management project. Demonstration data and "
    "simulations are used where live integrations are unavailable. It is not an "
    "operational emergency-warning system."
)
