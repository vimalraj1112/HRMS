import { Router } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  assignShiftController,
  createShiftController,
  deleteShiftController,
  listAssignmentsController,
  listShiftsController,
  myShiftController,
  rosterController,
  updateShiftController,
} from './shifts.controller';
import {
  assignmentsQuerySchema,
  assignShiftSchema,
  createShiftSchema,
  listShiftsQuerySchema,
  rosterQuerySchema,
  shiftIdParamSchema,
  updateShiftSchema,
} from './shifts.validator';

export const shiftsRouter = Router();

shiftsRouter.use(authenticate);

// Shift definitions are not sensitive: everyone can see the working patterns.
shiftsRouter.get('/', validate({ query: listShiftsQuerySchema }), listShiftsController);
shiftsRouter.get('/my', requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN), myShiftController);

const canSeeRoster = requirePermission(PERMISSIONS.SHIFT_MANAGE, PERMISSIONS.ATTENDANCE_READ_TEAM, PERMISSIONS.ATTENDANCE_READ_ANY);
shiftsRouter.get('/roster', canSeeRoster, validate({ query: rosterQuerySchema }), rosterController);
shiftsRouter.get('/assignments', canSeeRoster, validate({ query: assignmentsQuerySchema }), listAssignmentsController);

shiftsRouter.post('/', requirePermission(PERMISSIONS.SHIFT_MANAGE), validate({ body: createShiftSchema }), createShiftController);
shiftsRouter.post('/assign', requirePermission(PERMISSIONS.SHIFT_MANAGE), validate({ body: assignShiftSchema }), assignShiftController);
shiftsRouter.patch(
  '/:id',
  requirePermission(PERMISSIONS.SHIFT_MANAGE),
  validate({ params: shiftIdParamSchema, body: updateShiftSchema }),
  updateShiftController,
);
shiftsRouter.delete('/:id', requirePermission(PERMISSIONS.SHIFT_MANAGE), validate({ params: shiftIdParamSchema }), deleteShiftController);
