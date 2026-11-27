FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# System packages required by psycopg2, health checks and the ML runtime.
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential libpq-dev curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY . .

# Writable sandbox outbox for notifications, owned by the unprivileged runtime user.
RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p /app/var/outbox \
    && chown -R appuser:appuser /app/var

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
    CMD curl -fsS http://localhost:8000/api/health || exit 1

# Apply additive migrations, provision optional PostGIS (safe fallback), seed
# demonstration data idempotently, then serve the API.
CMD ["sh", "-c", "alembic upgrade head && python -m app.database.geo_setup && python -m app.database.seed && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
