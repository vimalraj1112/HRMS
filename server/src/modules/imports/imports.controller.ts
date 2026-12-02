import type { Request, Response } from 'express';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { sendSuccess } from '../../utils/apiResponse';
import { getParams } from '../../utils/request';
import type { ImportActor, ImportOptions } from './imports.types';
import * as importsService from './imports.service';

function actorOf(req: Request): ImportActor {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, email: req.user.email, role: req.user.role, employeeId: req.user.employeeId };
}

/** Options arrive as multipart text fields ("true" / "false"). */
function optionsOf(req: Request): ImportOptions {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const flag = (value: unknown) => value === true || value === 'true' || value === '1' || value === 'on';
  return { createAccounts: flag(body.createAccounts), overwrite: flag(body.overwrite) };
}

export function listImportsController(req: Request, res: Response): void {
  sendSuccess(res, importsService.listImports(actorOf(req)), 'Imports retrieved');
}

export async function templateController(req: Request, res: Response): Promise<void> {
  const { type } = getParams<{ type: string }>(req);
  const { buffer, filename } = await importsService.template(type, actorOf(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

export async function previewController(req: Request, res: Response): Promise<void> {
  const { type } = getParams<{ type: string }>(req);
  sendSuccess(res, await importsService.preview(type, req.file, optionsOf(req), actorOf(req)), 'File checked');
}

export async function commitController(req: Request, res: Response): Promise<void> {
  const { type } = getParams<{ type: string }>(req);
  sendSuccess(res, await importsService.commit(type, req.file, optionsOf(req), actorOf(req), getRequestMeta(req)), 'Import finished');
}
