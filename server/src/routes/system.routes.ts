import { Router } from 'express';

import type { DatabaseStatus } from '../config/database';
import { createSystemController } from '../controllers/system.controller';

export function createSystemRouter(getDatabaseStatus: () => DatabaseStatus): Router {
  const router = Router();
  const controller = createSystemController(getDatabaseStatus);

  router.get('/info', controller.info);

  return router;
}
