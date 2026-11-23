"""Add integrity check constraints for operational data.

The checks are intentionally conservative and match the validation enforced by
the API schemas. They protect the database when records are written by scripts
or tools that bypass Pydantic.

Revision ID: 0003_integrity_constraints
Revises: 0002_optional_postgis
"""

from alembic import op

revision = "0003_integrity_constraints"
down_revision = "0002_optional_postgis"
branch_labels = None
depends_on = None

CONSTRAINTS = [
    ("shelters", "ck_shelter_occupied_capacity", "occupied <= capacity"),
    (
        "incidents",
        "ck_incident_severity",
        "severity IN ('MINOR','MODERATE','SEVERE','EXTREME')",
    ),
    (
        "incidents",
        "ck_incident_status",
        "status IN ('OPEN','IN_PROGRESS','RESOLVED')",
    ),
    ("response_units", "ck_unit_personnel", "personnel_count >= 0"),
    ("evacuation_routes", "ck_route_distance", "distance_km > 0"),
    (
        "monitoring_stations",
        "ck_station_alert_le_flood",
        "alert_stage_m <= flood_stage_m",
    ),
    (
        "monitoring_stations",
        "ck_station_flood_le_major",
        "flood_stage_m <= major_flood_stage_m",
    ),
    ("flood_zones", "ck_zone_population", "population >= 0"),
    ("flood_zones", "ck_zone_area", "area_km2 > 0"),
]


def upgrade() -> None:
    bind = op.get_bind()
    for table, name, condition in CONSTRAINTS:
        if bind.dialect.name == "sqlite":
            with op.batch_alter_table(table) as batch:
                batch.create_check_constraint(name, condition)
        else:
            op.create_check_constraint(name, table, condition)


def downgrade() -> None:
    bind = op.get_bind()
    for table, name, condition in reversed(CONSTRAINTS):
        if bind.dialect.name == "sqlite":
            with op.batch_alter_table(table) as batch:
                batch.drop_constraint(name, type_="check")
        else:
            op.drop_constraint(name, table, type_="check")
