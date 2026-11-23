"""Optional PostGIS enhancement.

This migration is safe on a PostgreSQL server without PostGIS and on SQLite.
When PostGIS is available it enables the extension and mirrors the portable
GeoJSON columns into native geometry columns. The application continues to use
GeoJSON JSON/JSONB in both modes, so no code path depends on PostGIS being
installed.

Revision ID: 0002_optional_postgis
Revises: 700ac9147f46
"""

from alembic import op
from sqlalchemy import text

revision = "0002_optional_postgis"
down_revision = "700ac9147f46"
branch_labels = None
depends_on = None


def _postgis_available(connection) -> bool:
    if connection.dialect.name != "postgresql":
        return False
    try:
        available = connection.execute(
            text("SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'postgis')")
        ).scalar()
        return bool(available)
    except Exception:
        return False


def upgrade() -> None:
    connection = op.get_bind()
    if not _postgis_available(connection):
        print("PostGIS extension is not available; native geometry columns were not created.")
        return

    connection.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
    connection.execute(
        text("ALTER TABLE flood_zones ADD COLUMN IF NOT EXISTS geom geometry(MultiPolygon, 4326)")
    )
    connection.execute(
        text(
            "ALTER TABLE evacuation_routes ADD COLUMN IF NOT EXISTS geom geometry(LineString, 4326)"
        )
    )
    connection.execute(
        text("CREATE INDEX IF NOT EXISTS ix_flood_zones_geom ON flood_zones USING GIST (geom)")
    )
    connection.execute(
        text("CREATE INDEX IF NOT EXISTS ix_evacuation_routes_geom ON evacuation_routes USING GIST (geom)")
    )
    connection.execute(
        text(
            "UPDATE flood_zones SET geom = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326)) "
            "WHERE geom IS NULL"
        )
    )
    connection.execute(
        text(
            "UPDATE evacuation_routes SET geom = ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326) "
            "WHERE geom IS NULL"
        )
    )
    print("PostGIS enabled and geometry columns populated.")


def downgrade() -> None:
    connection = op.get_bind()
    if connection.dialect.name != "postgresql":
        return
    try:
        connection.execute(text("DROP INDEX IF EXISTS ix_flood_zones_geom"))
        connection.execute(text("DROP INDEX IF EXISTS ix_evacuation_routes_geom"))
        connection.execute(text("ALTER TABLE flood_zones DROP COLUMN IF EXISTS geom"))
        connection.execute(text("ALTER TABLE evacuation_routes DROP COLUMN IF EXISTS geom"))
    except Exception:
        pass
