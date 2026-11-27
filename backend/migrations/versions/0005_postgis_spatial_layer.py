"""PostGIS spatial layer: citizen-report geometry, sync triggers, refreshed backfill.

Additive and defensive. On PostgreSQL with PostGIS available it creates the
extension if needed, adds a nullable ``citizen_reports.geom`` column, keeps
every geometry column in sync with the existing GeoJSON / latitude-longitude
columns through triggers, and backfills derived geometry. On a server without
PostGIS (or on SQLite) it records the fallback and changes nothing.

No business column is dropped or rewritten; geometry is derived data and can be
rebuilt at any time by re-running this migration or ``app.database.geo_setup``.

Revision ID: 0005_postgis_spatial_layer
Revises: 0004_platform_extensions
"""

import sqlalchemy as sa
from alembic import op

revision = "0005_postgis_spatial_layer"
down_revision = "0004_platform_extensions"
branch_labels = None
depends_on = None

SYNC_FUNCTIONS = {
    "flood_zones": (
        "floodsafe_sync_flood_zone_geom",
        "geometry_geojson",
        "ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(NEW.geometry_geojson::text), 4326))",
    ),
    "evacuation_routes": (
        "floodsafe_sync_route_geom",
        "geometry_geojson",
        "ST_SetSRID(ST_GeomFromGeoJSON(NEW.geometry_geojson::text), 4326)",
    ),
    "monitoring_stations": (
        "floodsafe_sync_station_geom",
        "latitude, longitude",
        "ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)",
    ),
    "shelters": (
        "floodsafe_sync_shelter_geom",
        "latitude, longitude",
        "ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)",
    ),
    "citizen_reports": (
        "floodsafe_sync_report_geom",
        "latitude, longitude",
        "ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)",
    ),
}


def _postgis_ready() -> bool:
    connection = op.get_bind()
    if connection.dialect.name != "postgresql":
        print("Not PostgreSQL; PostGIS layer skipped, GeoJSON fallback remains active.")
        return False
    try:
        available = bool(
            connection.execute(
                sa.text(
                    "SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'postgis')"
                )
            ).scalar()
        )
    except Exception:
        available = False
    if not available:
        print("PostGIS package not available; GeoJSON fallback remains active.")
        return False
    return True


def _trigger_sql(table: str, function: str, source: str, expression: str) -> list[str]:
    return [
        f"""
        CREATE OR REPLACE FUNCTION {function}() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            BEGIN
                NEW.geom := {expression};
            EXCEPTION WHEN OTHERS THEN
                -- Malformed source geometry must not break the API write path;
                -- the row keeps its GeoJSON and is reported by the fallback.
                NEW.geom := NULL;
            END;
            RETURN NEW;
        END;
        $$;
        """,
        f"DROP TRIGGER IF EXISTS trg_{table}_geom ON {table}",
        f"""
        CREATE TRIGGER trg_{table}_geom
        BEFORE INSERT OR UPDATE OF {source} ON {table}
        FOR EACH ROW EXECUTE FUNCTION {function}()
        """,
    ]


def upgrade() -> None:
    if not _postgis_ready():
        return

    connection = op.get_bind()
    statements = [
        "CREATE EXTENSION IF NOT EXISTS postgis",
        "ALTER TABLE flood_zones ADD COLUMN IF NOT EXISTS geom geometry(MultiPolygon, 4326)",
        "ALTER TABLE evacuation_routes ADD COLUMN IF NOT EXISTS geom geometry(LineString, 4326)",
        "ALTER TABLE monitoring_stations ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "ALTER TABLE shelters ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "ALTER TABLE citizen_reports ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "CREATE INDEX IF NOT EXISTS ix_flood_zones_geom ON flood_zones USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_evacuation_routes_geom ON evacuation_routes USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_monitoring_stations_geom ON monitoring_stations USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_shelters_geom ON shelters USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_citizen_reports_geom ON citizen_reports USING GIST (geom)",
        "UPDATE flood_zones SET geom = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326)) "
        "WHERE geom IS NULL AND geometry_geojson IS NOT NULL",
        "UPDATE evacuation_routes SET geom = ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326) "
        "WHERE geom IS NULL AND geometry_geojson IS NOT NULL",
        "UPDATE monitoring_stations SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) "
        "WHERE geom IS NULL",
        "UPDATE shelters SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) "
        "WHERE geom IS NULL",
        "UPDATE citizen_reports SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) "
        "WHERE geom IS NULL",
    ]
    for table, (function, source, expression) in SYNC_FUNCTIONS.items():
        statements.extend(_trigger_sql(table, function, source, expression))

    for statement in statements:
        try:
            connection.execute(sa.text(statement))
        except Exception as exc:  # pragma: no cover - server-state dependent
            print(
                f"Spatial statement skipped ({exc.__class__.__name__}): "
                f"{' '.join(statement.split())[:90]}"
            )


def downgrade() -> None:
    connection = op.get_bind()
    if connection.dialect.name != "postgresql":
        return
    for table, (function, _source, _expression) in SYNC_FUNCTIONS.items():
        for statement in (
            f"DROP TRIGGER IF EXISTS trg_{table}_geom ON {table}",
            f"DROP FUNCTION IF EXISTS {function}()",
        ):
            try:
                connection.execute(sa.text(statement))
            except Exception:
                pass
    for statement in (
        "DROP INDEX IF EXISTS ix_citizen_reports_geom",
        "ALTER TABLE citizen_reports DROP COLUMN IF EXISTS geom",
    ):
        try:
            connection.execute(sa.text(statement))
        except Exception:
            pass
