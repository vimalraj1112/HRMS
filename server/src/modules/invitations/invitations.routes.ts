import { Router, type Request, type Response } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate, systemContext } from '../../middleware/auth.middleware';
import { authRateLimiter } from '../../middleware/rateLimit.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { getParams, getQuery } from '../../utils/request';
import * as invitationsService from './invitations.service';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  invitationIdParamSchema,
  invitationTokenQuerySchema,
  listInvitationsQuerySchema,
  type AcceptInvitationBody,
  type CreateInvitationBody,
  type InvitationTokenQuery,
  type ListInvitationsQuery,
} from './invitations.validator';

function actorOf(req: Request): invitationsService.Actor {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, email: req.user.email, role: req.user.role };
}

/** For the invited person, who has no account yet: /invitations/preview and /invitations/accept. */
export const publicInvitationsRouter = Router();
publicInvitationsRouter.use(systemContext);

publicInvitationsRouter.get('/preview', authRateLimiter, validate({ query: invitationTokenQuerySchema }), async (req: Request, res: Response) => {
  const { token } = getQuery<InvitationTokenQuery>(req);
  sendSuccess(res, await invitationsService.previewInvitation(token), 'Invitation retrieved');
});

publicInvitationsRouter.post('/accept', authRateLimiter, validate({ body: acceptInvitationSchema }), async (req: Request, res: Response) => {
  const result = await invitationsService.acceptInvitation(req.validated?.body as AcceptInvitationBody, getRequestMeta(req));
  sendSuccess(res, result, 'Your account is ready. Sign in with your email and new password.');
});

/** Company admins manage their own company's invitations: /invitations. */
export const invitationsRouter = Router();
invitationsRouter.use(authenticate, requirePermission(PERMISSIONS.EMPLOYEE_CREATE));

invitationsRouter.get('/', validate({ query: listInvitationsQuerySchema }), async (req: Request, res: Response) => {
  const result = await invitationsService.listInvitations(getQuery<ListInvitationsQuery>(req));
  sendPaginated(res, result.items, result.meta, 'Invitations retrieved');
});

invitationsRouter.post('/', validate({ body: createInvitationSchema }), async (req: Request, res: Response) => {
  const result = await invitationsService.createInvitation(req.validated?.body as CreateInvitationBody, actorOf(req), getRequestMeta(req));
  sendCreated(res, result, result.emailSent ? 'Invitation sent' : 'Invitation created. Email is off, so share the link yourself.');
});

invitationsRouter.post('/:id/resend', validate({ params: invitationIdParamSchema }), async (req: Request, res: Response) => {
  const { id } = getParams<{ id: string }>(req);
  const result = await invitationsService.resendInvitation(id, actorOf(req), getRequestMeta(req));
  sendSuccess(res, result, result.emailSent ? 'Invitation sent again' : 'New invitation link created');
});

invitationsRouter.delete('/:id', validate({ params: invitationIdParamSchema }), async (req: Request, res: Response) => {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await invitationsService.revokeInvitation(id, actorOf(req), getRequestMeta(req)), 'Invitation revoked');
});
