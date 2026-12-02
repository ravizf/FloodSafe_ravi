import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { connectToDatabase, disconnectFromDatabase } from '../../src/config/database';
import { AuditLog } from '../../src/models/AuditLog';
import { RefreshToken } from '../../src/models/RefreshToken';
import { User } from '../../src/models/User';
import { FloodAlert } from '../../src/models/FloodAlert';
import { Incident } from '../../src/models/Incident';
import { ResponseTeam } from '../../src/models/ResponseTeam';

let mongo: MongoMemoryServer | null = null;

export async function startTestDatabase(): Promise<void> {
  if (mongo) return;
  mongo = await MongoMemoryServer.create();
  await connectToDatabase(mongo.getUri(), {
    serverSelectionTimeoutMS: 10_000,
    autoIndex: true,
  });
  await Promise.all([User.init(), RefreshToken.init(), AuditLog.init(), FloodAlert.init(), Incident.init(), ResponseTeam.init()]);
}

export async function stopTestDatabase(): Promise<void> {
  await disconnectFromDatabase();
  if (mongo) {
    await mongo.stop();
    mongo = null;
  }
}

export async function clearTestDatabase(): Promise<void> {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
}
