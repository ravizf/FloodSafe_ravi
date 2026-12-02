/**
 * Create or promote the bootstrap administrator.
 *
 * Usage:
 *   $env:ADMIN_EMAIL='admin@floodsafe.local'
 *   $env:ADMIN_PASSWORD='<strong password>'
 *   npm run seed:admin
 *
 * The script never resets an existing password. It only ensures the account
 * exists with the ADMINISTRATOR role and ACTIVE status.
 */
import { connectToDatabase, disconnectFromDatabase } from '../config/database';
import { env } from '../config/env';
import { hashPassword } from '../auth/password';
import { User } from '../models/User';
import { registerSchema } from '../schemas/auth.schema';
import { recordAudit } from '../services/audit.service';

async function seed(): Promise<void> {
  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  const name = (process.env.ADMIN_NAME ?? 'FloodSafe Administrator').trim();

  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set.');
  }

  const parsed = registerSchema.safeParse({ name, email, password });
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid administrator details: ${issues.join('; ')}`);
  }

  await connectToDatabase(env.MONGODB_URI, {
    serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
  });

  const existing = await User.findOne({ email });
  let user = existing;

  if (!user) {
    user = await User.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: 'ADMINISTRATOR',
      status: 'ACTIVE',
    });
    console.log(`Created administrator ${email}.`);
  } else {
    user.role = 'ADMINISTRATOR';
    user.status = 'ACTIVE';
    await user.save();
    console.log(`Promoted existing account ${email} to ADMINISTRATOR (password unchanged).`);
  }

  await recordAudit({
    action: 'ADMIN_SEEDED',
    outcome: 'SUCCESS',
    actorId: user._id,
    actorEmail: user.email,
    resourceType: 'user',
    resourceId: user._id.toString(),
    metadata: { created: !existing },
  });
}

seed()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Administrator seeding failed.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectFromDatabase().catch(() => undefined);
  });
