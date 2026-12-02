import { createHash, timingSafeEqual } from 'node:crypto';

import type { CookieOptions, Request, Response } from 'express';

import { env } from '../config/env';
import { ForbiddenError } from '../utils/errors';

export const REFRESH_COOKIE = 'fs_refresh';
export const CSRF_COOKIE = 'fs_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const COOKIE_PATH = `${env.API_PREFIX}/auth`;

function baseCookieOptions(): Pick<CookieOptions, 'secure' | 'sameSite' | 'domain'> {
  return {
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    domain: env.COOKIE_DOMAIN,
  };
}

export function refreshCookieOptions(): CookieOptions {
  return {
    ...baseCookieOptions(),
    httpOnly: true,
    path: COOKIE_PATH,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400 * 1000,
  };
}

export function csrfCookieOptions(): CookieOptions {
  return {
    ...baseCookieOptions(),
    httpOnly: false,
    path: '/',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400 * 1000,
  };
}

export function setAuthCookies(response: Response, refreshToken: string, csrfToken: string): void {
  response.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
  response.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions());
}

export function clearAuthCookies(response: Response): void {
  const { maxAge: _refreshMaxAge, ...refreshOptions } = refreshCookieOptions();
  const { maxAge: _csrfMaxAge, ...csrfOptions } = csrfCookieOptions();
  response.clearCookie(REFRESH_COOKIE, refreshOptions);
  response.clearCookie(CSRF_COOKIE, csrfOptions);
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Double-submit CSRF check: the request must echo the CSRF cookie value in the
 * X-CSRF-Token header. Both values are hashed before comparison so the check is
 * constant-time regardless of input length.
 */
export function assertCsrf(request: Request): void {
  const cookies = request.cookies as Record<string, string | undefined> | undefined;
  const cookieToken = cookies?.[CSRF_COOKIE];
  const headerToken = request.header(CSRF_HEADER);

  if (!cookieToken || !headerToken) {
    throw new ForbiddenError('CSRF token is missing.', 'CSRF_INVALID');
  }

  if (!timingSafeEqual(digest(cookieToken), digest(headerToken))) {
    throw new ForbiddenError('CSRF token is invalid.', 'CSRF_INVALID');
  }
}

export function readRefreshCookie(request: Request): string | undefined {
  const cookies = request.cookies as Record<string, string | undefined> | undefined;
  return cookies?.[REFRESH_COOKIE];
}
