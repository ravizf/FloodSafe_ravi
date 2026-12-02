import type { DatabaseStatus } from '../config/database';
import { env } from '../config/env';
import { SERVICE_PHASE } from '../config/service';

export interface HealthReport {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  phase: typeof SERVICE_PHASE;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    api: { status: 'up' };
    mongodb: {
      status: DatabaseStatus['state'];
      readyState: number;
      database: string | null;
      host: string | null;
    };
  };
}

export interface ReadinessReport {
  status: 'ready' | 'not_ready';
  service: string;
  version: string;
  timestamp: string;
  checks: HealthReport['checks'];
}

export function buildHealthReport(database: DatabaseStatus): HealthReport {
  const ready = database.state === 'up';

  return {
    status: ready ? 'ok' : 'degraded',
    service: env.SERVICE_NAME,
    version: env.SERVICE_VERSION,
    phase: SERVICE_PHASE,
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    checks: {
      api: { status: 'up' },
      mongodb: {
        status: database.state,
        readyState: database.readyState,
        database: database.name,
        host: database.host,
      },
    },
  };
}

export function buildReadinessReport(database: DatabaseStatus): ReadinessReport {
  return {
    status: database.state === 'up' ? 'ready' : 'not_ready',
    service: env.SERVICE_NAME,
    version: env.SERVICE_VERSION,
    timestamp: new Date().toISOString(),
    checks: buildHealthReport(database).checks,
  };
}
