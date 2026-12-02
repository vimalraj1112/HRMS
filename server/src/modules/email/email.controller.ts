import type { Request, Response } from 'express';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { getParams, getQuery } from '../../utils/request';
import * as emailService from './email.service';
import type { ListEmailLogsQuery, SendTestEmailBody, UpdateEmailConfigBody } from './email.validator';

function actorOf(req: Request): emailService.Actor {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, email: req.user.email };
}

export async function getEmailConfigController(_req: Request, res: Response): Promise<void> {
  sendSuccess(res, await emailService.getEmailConfig(), 'Email settings retrieved');
}

export async function updateEmailConfigController(req: Request, res: Response): Promise<void> {
  const config = await emailService.updateEmailConfig(
    req.validated?.body as UpdateEmailConfigBody,
    actorOf(req),
    getRequestMeta(req),
  );
  sendSuccess(res, config, 'Email settings saved');
}

export async function sendTestEmailController(req: Request, res: Response): Promise<void> {
  const { to } = req.validated?.body as SendTestEmailBody;
  sendSuccess(res, await emailService.sendTestEmail(to, actorOf(req), getRequestMeta(req)), 'Test email sent');
}

export async function listEmailLogsController(req: Request, res: Response): Promise<void> {
  const result = await emailService.listEmailLogs(getQuery<ListEmailLogsQuery>(req));
  sendPaginated(res, result.items, result.meta, 'Email log retrieved');
}

export async function retryEmailController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await emailService.retryEmail(id), 'Email retried');
}
