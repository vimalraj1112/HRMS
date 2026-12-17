import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request, RequestHandler } from 'express';
import { env } from '../config/env';
import { REFRESH_COOKIE_NAME } from '../modules/auth/auth.types';
import { verifyAccessToken, verifyRefreshToken } from '../utils/jwt';

function ipKey(req: Request): string {
  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

/** The account behind a genuine refresh cookie; a forged cookie does not get its own budget. */
function refreshSessionKey(req: Request): string | null {
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  const token = cookies?.[REFRESH_COOKIE_NAME];
  if (!token) return null;
  try {
    return `user:${verifyRefreshToken(token).sub}`;
  } catch {
    return null;
  }
}

/**
 * Signed-in requests are counted per account, so colleagues sharing one office
 * IP do not use up each other's budget. Anything without a valid token
 * (including forged ones) is counted against its IP.
 */
function userOrIpKey(req: Request): string {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      return `user:${verifyAccessToken(header.slice(7)).sub}`;
    } catch {
      // Expired or invalid: fall through to the IP.
    }
  }
  return refreshSessionKey(req) ?? ipKey(req);
}

function build(limit: number, message: string, keyGenerator?: (req: Request) => string): RequestHandler {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message, errors: [], meta: null },
    ...(keyGenerator ? { keyGenerator } : {}),
  });
}

export const apiRateLimiter: RequestHandler = build(
  env.RATE_LIMIT_MAX,
  'Too many requests. Please try again later.',
  userOrIpKey,
);

export const authRateLimiter: RequestHandler = build(
  env.AUTH_RATE_LIMIT_MAX,
  'Too many authentication attempts. Please try again later.',
);

/**
 * Token refresh is limited per account, not per IP: a whole office behind one
 * address refreshes many times an hour, and sharing the strict sign-in budget
 * logged people out. Requests without a cookie fall back to the IP.
 */
export const refreshRateLimiter: RequestHandler = build(
  env.REFRESH_RATE_LIMIT_MAX,
  'Too many session refreshes. Please try again later.',
  (req) => refreshSessionKey(req) ?? ipKey(req),
);
