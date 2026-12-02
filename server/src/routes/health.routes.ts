import { Router } from 'express';

import type { DatabaseStatus } from '../config/database';
import { createHealthController } from '../controllers/health.controller';

export function createHealthRouter(getDatabaseStatus: () => DatabaseStatus): Router {
  const router = Router();
  const controller = createHealthController(getDatabaseStatus);

  router.get('/', controller.health);
  router.get('/live', controller.live);
  router.get('/ready', controller.ready);

  return router;
}
