import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validate.middleware';
import { commitController, listImportsController, previewController, templateController } from './imports.controller';
import { uploadSpreadsheet } from './imports.upload';

/** Bulk imports. Each import type checks its own permission in the service. */
export const importsRouter = Router();

const typeParam = validate({ params: z.object({ type: z.enum(['employees', 'leave-balances', 'attendance', 'salary-structures']) }) });

importsRouter.use(authenticate);
importsRouter.get('/', listImportsController);
importsRouter.get('/:type/template', typeParam, templateController);
importsRouter.post('/:type/preview', typeParam, uploadSpreadsheet, previewController);
importsRouter.post('/:type/commit', typeParam, uploadSpreadsheet, commitController);
