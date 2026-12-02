import { Router } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  getEmailConfigController,
  listEmailLogsController,
  retryEmailController,
  sendTestEmailController,
  updateEmailConfigController,
} from './email.controller';
import {
  emailLogIdParamSchema,
  listEmailLogsQuerySchema,
  sendTestEmailSchema,
  updateEmailConfigSchema,
} from './email.validator';

/** Outgoing email administration. Everything here needs the settings permission. */
export const emailRouter = Router();

emailRouter.use(authenticate, requirePermission(PERMISSIONS.SETTINGS_MANAGE));

emailRouter.get('/config', getEmailConfigController);
emailRouter.put('/config', validate({ body: updateEmailConfigSchema }), updateEmailConfigController);
emailRouter.post('/test', validate({ body: sendTestEmailSchema }), sendTestEmailController);
emailRouter.get('/logs', validate({ query: listEmailLogsQuerySchema }), listEmailLogsController);
emailRouter.post('/logs/:id/retry', validate({ params: emailLogIdParamSchema }), retryEmailController);
