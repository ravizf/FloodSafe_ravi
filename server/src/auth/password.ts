import bcrypt from 'bcrypt';

import { env } from '../config/env';

const TIMING_EQUALISER_PASSWORD = 'floodsafe-timing-equaliser-not-a-real-password';

let timingEqualiserHash: Promise<string> | null = null;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(password, passwordHash);
  } catch {
    return false;
  }
}

/**
 * A real bcrypt hash used when an email is unknown so that login timing does
 * not trivially reveal whether an account exists.
 */
export function getTimingEqualiserHash(): Promise<string> {
  timingEqualiserHash ??= bcrypt.hash(TIMING_EQUALISER_PASSWORD, env.BCRYPT_ROUNDS);
  return timingEqualiserHash;
}
