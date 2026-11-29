import { Router } from 'express';

import type { DatabaseStatus } from '../config/database';
import { createHealthRouter } from './health.routes';
import { createSystemRouter } from './system.routes';

export interface ApiRouterDependencies {
  databaseStatus: () => DatabaseStatus;
}

export function createApiRouter(dependencies: ApiRouterDependencies): Router {
  const router = Router();

  router.use('/health', createHealthRouter(dependencies.databaseStatus));
  router.use('/system', createSystemRouter(dependencies.databaseStatus));

  return router;
}
