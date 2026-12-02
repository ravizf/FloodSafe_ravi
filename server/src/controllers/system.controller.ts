import type { RequestHandler } from 'express';

import type { DatabaseStatus } from '../config/database';
import { env } from '../config/env';
import { SERVICE_PHASE } from '../config/service';

export interface SystemController {
  info: RequestHandler;
}

export function createSystemController(getDatabaseStatus: () => DatabaseStatus): SystemController {
  return {
    info: (_request, response) => {
      const database = getDatabaseStatus();

      response.status(200).json({
        service: env.SERVICE_NAME,
        version: env.SERVICE_VERSION,
        phase: SERVICE_PHASE,
        environment: env.NODE_ENV,
        apiPrefix: env.API_PREFIX,
        capabilities: {
          express: true,
          mongodb: true,
          authentication: true,
          rbac: true,
          auditLogs: true,
          fastapiBridge: true,
          legacyProxy: false,
          socketIO: true,
          eventEmitter: true,
          gemini: Boolean(env.GEMINI_API_KEY),
        },
        auth: {
          roles: ['ADMINISTRATOR', 'EMERGENCY_AUTHORITY', 'FIELD_RESPONDER', 'REGISTERED_CITIZEN'],
          accessTokenTtlSeconds: env.ACCESS_TOKEN_TTL_MINUTES * 60,
          refreshTokenTtlSeconds: env.REFRESH_TOKEN_TTL_DAYS * 86_400,
          refreshCookie: 'httpOnly, SameSite=' + env.COOKIE_SAME_SITE + ', Secure=' + env.COOKIE_SECURE,
          csrf: 'double-submit cookie (X-CSRF-Token)',
        },
        database,
        links: {
          health: `${env.API_PREFIX}/health`,
          live: `${env.API_PREFIX}/health/live`,
          ready: `${env.API_PREFIX}/health/ready`,
          register: `${env.API_PREFIX}/auth/register`,
          login: `${env.API_PREFIX}/auth/login`,
          refresh: `${env.API_PREFIX}/auth/refresh`,
          logout: `${env.API_PREFIX}/auth/logout`,
          me: `${env.API_PREFIX}/auth/me`,
          adminUsers: `${env.API_PREFIX}/admin/users`,
          auditLogs: `${env.API_PREFIX}/admin/audit-logs`,
          legacyApi: '/api',
        },
        notes: [
          'Express issues JWTs and enforces four-role RBAC; FastAPI keeps its PostgreSQL-owned domains and accepts the backward-compatible Express token bridge.',
          'Phase 3 operational APIs and Phase 4 JWT-authenticated Socket.IO updates are available. Backend Gemini assistance uses a deterministic fallback when no key is configured.',
          'Legacy /api endpoints remain served by FastAPI; FastAPI accepts Express access tokens that carry a linked legacySub claim.',
        ],
      });
    },
  };
}
