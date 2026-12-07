import type { Request, Response } from 'express';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { getParams, getQuery } from '../../utils/request';
import * as companiesService from './companies.service';
import type {
  ChangeCompanyStatusBody,
  ListCompaniesQuery,
  RegisterCompanyBody,
  UpdateCompanyBody,
  VerifyCompanyEmailBody,
} from './companies.validator';

function actorOf(req: Request): companiesService.Actor {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, email: req.user.email };
}

/* Public */

export async function registerCompanyController(req: Request, res: Response): Promise<void> {
  const result = await companiesService.registerCompany(req.validated?.body as RegisterCompanyBody, req.file, getRequestMeta(req));
  const message =
    result.status === 'PENDING_VERIFICATION'
      ? 'Registration received. Check your email to confirm the address.'
      : 'Registration received. A platform administrator will review it shortly.';
  sendCreated(res, result, message);
}

export async function verifyCompanyEmailController(req: Request, res: Response): Promise<void> {
  const result = await companiesService.verifyCompanyEmail(req.validated?.body as VerifyCompanyEmailBody, getRequestMeta(req));
  sendSuccess(res, result, 'Email confirmed. Your registration is now waiting for approval.');
}

/* Own company */

export async function getMyCompanyController(_req: Request, res: Response): Promise<void> {
  sendSuccess(res, await companiesService.getMyCompany(), 'Company retrieved');
}

export async function updateMyCompanyController(req: Request, res: Response): Promise<void> {
  const company = await companiesService.updateMyCompany(req.validated?.body as UpdateCompanyBody, actorOf(req), getRequestMeta(req));
  sendSuccess(res, company, 'Company profile saved');
}

export async function replaceMyLogoController(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await companiesService.replaceMyLogo(req.file, actorOf(req), getRequestMeta(req)), 'Logo updated');
}

export async function removeMyLogoController(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await companiesService.removeMyLogo(actorOf(req), getRequestMeta(req)), 'Logo removed');
}

/* Platform console */

export async function platformStatsController(_req: Request, res: Response): Promise<void> {
  sendSuccess(res, await companiesService.platformStats(), 'Platform statistics retrieved');
}

export async function listCompaniesController(req: Request, res: Response): Promise<void> {
  const result = await companiesService.listCompanies(getQuery<ListCompaniesQuery>(req));
  sendPaginated(res, result.items, result.meta, 'Companies retrieved');
}

export async function getCompanyController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await companiesService.getCompanyForPlatform(id), 'Company retrieved');
}

export async function changeCompanyStatusController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  const company = await companiesService.changeCompanyStatus(
    id,
    req.validated?.body as ChangeCompanyStatusBody,
    actorOf(req),
    getRequestMeta(req),
  );
  sendSuccess(res, company, 'Company status updated');
}
