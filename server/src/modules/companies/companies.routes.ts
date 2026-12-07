import { Router } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate, authenticatePlatform, systemContext } from '../../middleware/auth.middleware';
import { authRateLimiter } from '../../middleware/rateLimit.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  getEmailConfigController,
  listEmailLogsController,
  retryEmailController,
  sendTestEmailController,
  updateEmailConfigController,
} from '../email/email.controller';
import { emailLogIdParamSchema, listEmailLogsQuerySchema, sendTestEmailSchema, updateEmailConfigSchema } from '../email/email.validator';
import {
  changeCompanyStatusController,
  getCompanyController,
  getMyCompanyController,
  listCompaniesController,
  platformStatsController,
  registerCompanyController,
  removeMyLogoController,
  replaceMyLogoController,
  updateMyCompanyController,
  verifyCompanyEmailController,
} from './companies.controller';
import {
  changeCompanyStatusSchema,
  companyIdParamSchema,
  listCompaniesQuerySchema,
  registerCompanySchema,
  updateCompanySchema,
  verifyCompanyEmailSchema,
} from './companies.validator';
import { uploadLogo } from './logo.upload';

/** Public sign-up: /companies/register and /companies/verify-email. */
export const companyRegistrationRouter = Router();
companyRegistrationRouter.use(systemContext);
companyRegistrationRouter.post('/register', authRateLimiter, uploadLogo, validate({ body: registerCompanySchema }), registerCompanyController);
companyRegistrationRouter.post('/verify-email', authRateLimiter, validate({ body: verifyCompanyEmailSchema }), verifyCompanyEmailController);

/** The signed-in user's own company: /company. */
export const myCompanyRouter = Router();
myCompanyRouter.use(authenticate);
myCompanyRouter.get('/', getMyCompanyController);
myCompanyRouter.patch('/', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate({ body: updateCompanySchema }), updateMyCompanyController);
myCompanyRouter.put('/logo', requirePermission(PERMISSIONS.SETTINGS_MANAGE), uploadLogo, replaceMyLogoController);
myCompanyRouter.delete('/logo', requirePermission(PERMISSIONS.SETTINGS_MANAGE), removeMyLogoController);

/** Platform console: /platform. Platform administrators only; never scoped to one company. */
export const platformRouter = Router();
platformRouter.use(authenticatePlatform);
platformRouter.get('/stats', platformStatsController);
platformRouter.get('/companies', validate({ query: listCompaniesQuerySchema }), listCompaniesController);
platformRouter.get('/companies/:id', validate({ params: companyIdParamSchema }), getCompanyController);
platformRouter.patch(
  '/companies/:id/status',
  validate({ params: companyIdParamSchema, body: changeCompanyStatusSchema }),
  changeCompanyStatusController,
);
// The platform sender: used for registration emails and by companies without their own email set up.
platformRouter.get('/email/config', getEmailConfigController);
platformRouter.put('/email/config', validate({ body: updateEmailConfigSchema }), updateEmailConfigController);
platformRouter.post('/email/test', validate({ body: sendTestEmailSchema }), sendTestEmailController);
platformRouter.get('/email/logs', validate({ query: listEmailLogsQuerySchema }), listEmailLogsController);
platformRouter.post('/email/logs/:id/retry', validate({ params: emailLogIdParamSchema }), retryEmailController);
