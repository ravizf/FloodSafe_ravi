import { Router } from 'express';

import type { DatabaseStatus } from '../config/database';
import { createAdminRouter } from './admin.routes';
import { createAuthRouter } from './auth.routes';
import { createHealthRouter } from './health.routes';
import { createSystemRouter } from './system.routes';
import { createOperationsRouter } from './operations.routes';
import { createAiRouter } from './ai.routes';
import { createInternalAuthRouter } from './internal-auth.routes';

export interface ApiRouterDependencies {
  databaseStatus: () => DatabaseStatus;
}

export function createApiRouter(dependencies: ApiRouterDependencies): Router {
  const router = Router();

  router.use('/health', createHealthRouter(dependencies.databaseStatus));
  router.use('/system', createSystemRouter(dependencies.databaseStatus));
  router.use('/auth', createAuthRouter());
  router.use('/internal/auth', createInternalAuthRouter());
  router.use('/admin', createAdminRouter());
  router.use('/ai', createAiRouter());
  router.use('/', createOperationsRouter());

  return router;
}
