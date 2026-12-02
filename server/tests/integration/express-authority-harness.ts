/**
 * Cross-service integration harness.
 *
 * Starts the real Express authentication authority (real Express app, real
 * MongoDB via mongodb-memory-server, real RS256 service-assertion verification)
 * and prints a JSON description of one HTTP port and several access tokens that
 * exercise different session states.
 *
 * `backend/tests/test_express_integration.py` launches this script and points
 * FastAPI at the printed port, so the FastAPI -> Express introspection boundary
 * is exercised over real HTTP rather than a mock.
 *
 * This file lives under `tests/`, never under `src/`, so it cannot be shipped in
 * the production build.
 */
import { existsSync } from 'node:fs';

interface HarnessCase {
  token: string;
}

interface HarnessOutput {
  port: number;
  cases: Record<string, HarnessCase>;
}

const SYSTEM_BINARY_CANDIDATES = [
  'C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe',
  'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
  'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
  '/usr/bin/mongod',
  '/usr/local/bin/mongod',
];

function ensureMongoBinary(): void {
  if (process.env.MONGOMS_SYSTEM_BINARY) return;
  const found = SYSTEM_BINARY_CANDIDATES.find((candidate) => existsSync(candidate));
  if (found) process.env.MONGOMS_SYSTEM_BINARY = found;
}

function assertEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main(): Promise<void> {
  ensureMongoBinary();

  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const { connectToDatabase, disconnectFromDatabase } = await import('../../src/config/database.js');
  const { User } = await import('../../src/models/User.js');
  const { RefreshToken } = await import('../../src/models/RefreshToken.js');
  const { AuditLog } = await import('../../src/models/AuditLog.js');
  const { issueRefreshToken, revokeFamily } = await import('../../src/services/session.service.js');
  const { signAccessToken } = await import('../../src/auth/tokens.js');
  const { hashPassword } = await import('../../src/auth/password.js');
  const { createApp } = await import('../../src/app.js');

  const legacyUserId = assertEnv('TEST_LEGACY_USER_ID');
  const passwordHash = await hashPassword('Password12345');
  const mongo = await MongoMemoryServer.create();

  await connectToDatabase(mongo.getUri(), { serverSelectionTimeoutMS: 10_000, autoIndex: true });
  await Promise.all([User.init(), RefreshToken.init(), AuditLog.init()]);

  const context = { requestId: 'integration', ip: '127.0.0.1', userAgent: 'integration-harness' };

  async function createSession(
    email: string,
    role: 'ADMINISTRATOR' | 'EMERGENCY_AUTHORITY' | 'FIELD_RESPONDER' | 'REGISTERED_CITIZEN',
    options: { legacyUserId?: string | null } = {},
  ) {
    const user = await User.create({
      name: `Integration ${email}`,
      email,
      passwordHash,
      role,
      status: 'ACTIVE',
      legacyUserId: options.legacyUserId === undefined ? legacyUserId : options.legacyUserId,
    });

    const refresh = await issueRefreshToken(user._id, undefined, context);
    const token = signAccessToken({
      userId: user._id.toString(),
      email: user.email,
      appRole: user.role,
      sessionId: refresh.familyId,
      legacyUserId: user.legacyUserId,
    });

    return { user, token, familyId: refresh.familyId };
  }

  const cases: Record<string, HarnessCase> = {};

  // Active linked account. The linked PostgreSQL user will deliberately be
  // ADMIN in the Python test; the bridge must still cap it to RESPONDER.
  const active = await createSession('active@integration.test', 'EMERGENCY_AUTHORITY');
  cases.active = { token: active.token };

  // Linked account whose Express role changed after the token was issued.
  const roleChanged = await createSession('role-changed@integration.test', 'FIELD_RESPONDER', {
    legacyUserId: '1001',
  });
  roleChanged.user.role = 'ADMINISTRATOR';
  await roleChanged.user.save();
  cases.roleChanged = { token: roleChanged.token };

  // Account suspended after the token was issued.
  const suspended = await createSession('suspended@integration.test', 'FIELD_RESPONDER', {
    legacyUserId: '1002',
  });
  suspended.user.status = 'SUSPENDED';
  await suspended.user.save();
  cases.suspended = { token: suspended.token };

  // Session family revoked (the logout path).
  const revoked = await createSession('revoked@integration.test', 'FIELD_RESPONDER', {
    legacyUserId: '1003',
  });
  await revokeFamily(revoked.familyId);
  cases.revoked = { token: revoked.token };

  // Legacy link removed after the token was issued.
  const unlinkedAfter = await createSession('unlinked-after@integration.test', 'FIELD_RESPONDER', {
    legacyUserId: '1004',
  });
  unlinkedAfter.user.legacyUserId = null;
  await unlinkedAfter.user.save();
  cases.legacyLinkChanged = { token: unlinkedAfter.token };

  // Account that was never linked to a legacy PostgreSQL user.
  const unlinked = await createSession('unlinked@integration.test', 'REGISTERED_CITIZEN', {
    legacyUserId: null,
  });
  cases.unlinked = { token: unlinked.token };

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');

  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine harness port');

  const output: HarnessOutput = { port: address.port, cases };
  process.stdout.write(`${JSON.stringify(output)}\n`);

  const shutdown = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectFromDatabase().catch(() => undefined);
    await mongo.stop().catch(() => undefined);
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Harness failed');
  process.exit(1);
});
