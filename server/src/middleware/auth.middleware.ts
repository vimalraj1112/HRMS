import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { prisma } from '../config/prisma';
import { runAsSystem, runWithCompany } from '../config/tenancy';
import { ApiError } from '../utils/ApiError';
import { verifyAccessToken } from '../utils/jwt';

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (!token || scheme?.toLowerCase() !== 'bearer') return null;
  return token.trim() || null;
}

/** Why a company's people cannot sign in, in words they can act on. */
export function companyBlockedMessage(status: string): string | null {
  switch (status) {
    case 'ACTIVE':
      return null;
    case 'PENDING_VERIFICATION':
      return 'Your company has not confirmed its email address yet. Use the link in the registration email.';
    case 'PENDING_APPROVAL':
      return 'Your company registration is waiting for approval. You will be emailed once it is approved.';
    case 'SUSPENDED':
      return 'Your company account is suspended. Contact the platform administrator.';
    default:
      return 'Your company account is not active. Contact the platform administrator.';
  }
}

/**
 * Loads the account behind the access token. The company always comes from the
 * database row, never from the token or anything the client sends, so a
 * request cannot choose which company it acts for.
 */
async function resolveUser(req: Request): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) throw ApiError.unauthorized('Authentication required');

  const payload = verifyAccessToken(token);

  const user = await runAsSystem(() =>
    prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        employeeId: true,
        companyId: true,
        isPlatformAdmin: true,
        mustChangePassword: true,
        passwordChangedAt: true,
        tokenVersion: true,
        company: { select: { status: true } },
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            profilePhotoUrl: true,
            status: true,
            managerId: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
            designation: { select: { id: true, name: true } },
          },
        },
      },
    }),
  );

  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (user.status !== 'ACTIVE') throw ApiError.forbidden('Your account is not active. Contact your administrator.');
  if (user.employee && user.employee.status !== 'ACTIVE' && user.role === 'EMPLOYEE') {
    throw ApiError.forbidden('Your employee record is not active. Contact your administrator.');
  }
  if (payload.tokenVersion !== user.tokenVersion) {
    throw ApiError.unauthorized('Your session is no longer valid. Please sign in again.');
  }
  if (!user.isPlatformAdmin) {
    if (!user.companyId || !user.company) throw ApiError.forbidden('Your account is not linked to a company.');
    const blocked = companyBlockedMessage(user.company.status);
    if (blocked) throw ApiError.forbidden(blocked);
  }

  req.user = {
    id: user.id,
    email: user.email,
    role: user.role,
    employeeId: user.employeeId,
    companyId: user.isPlatformAdmin ? null : user.companyId,
    isPlatformAdmin: user.isPlatformAdmin,
  };
  req.authEmployee = user.employee;
}

/** Continues the request inside the signed-in user's company. */
function continueInCompany(req: Request, next: NextFunction): void {
  const companyId = req.user?.companyId;
  if (!req.user || req.user.isPlatformAdmin || !companyId) {
    next(ApiError.forbidden('Platform accounts cannot open a company workspace'));
    return;
  }
  runWithCompany(companyId, () => next());
}

/** Company routes: a signed-in company account; everything after runs scoped to that company. */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  resolveUser(req).then(() => continueInCompany(req, next), next);
}

export function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): void {
  if (!extractBearerToken(req)) {
    next();
    return;
  }

  resolveUser(req).then(
    () => (req.user?.companyId ? continueInCompany(req, next) : next()),
    () => next(),
  );
}

/** Platform console routes: platform operators only, never scoped to a company. */
export function authenticatePlatform(req: Request, _res: Response, next: NextFunction): void {
  resolveUser(req).then(() => {
    if (!req.user?.isPlatformAdmin) {
      next(ApiError.forbidden('Only platform administrators can do this'));
      return;
    }
    runAsSystem(() => next());
  }, next);
}

/**
 * Account routes any signed-in user needs (profile, sign-out, password):
 * company accounts run in their company, platform operators outside any.
 */
export function authenticateAccount(req: Request, _res: Response, next: NextFunction): void {
  resolveUser(req).then(() => {
    if (req.user?.isPlatformAdmin) runAsSystem(() => next());
    else continueInCompany(req, next);
  }, next);
}

/** For routes that need no account (sign-in, registration, public logos): run outside any company. */
export const systemContext: RequestHandler = (_req, _res, next) => {
  runAsSystem(() => next());
};
