import { Router } from 'express';
import { systemContext } from '../../middleware/auth.middleware';
import { getCompanyLogoController } from './branding.controller';

export const brandingRouter = Router();

brandingRouter.use(systemContext);
brandingRouter.get('/companies/:companyId/logo', getCompanyLogoController);
