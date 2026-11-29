import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import {
  connectToDatabase,
  disconnectFromDatabase,
  getDatabaseStatus,
  isDatabaseReady,
} from '../src/config/database';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
});

afterAll(async () => {
  await disconnectFromDatabase();
  if (mongo) {
    await mongo.stop();
  }
});

describe('MongoDB connection', () => {
  it('connects, reports ready, serves health and disconnects cleanly', async () => {
    expect(isDatabaseReady()).toBe(false);
    expect(getDatabaseStatus().state).toBe('down');

    await connectToDatabase(mongo.getUri(), {
      serverSelectionTimeoutMS: 10000,
      autoIndex: false,
    });

    expect(isDatabaseReady()).toBe(true);
    expect(getDatabaseStatus().state).toBe('up');
    expect(getDatabaseStatus().name).toBeTruthy();

    const response = await request(createApp()).get('/api/v2/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.checks.mongodb.status).toBe('up');

    await disconnectFromDatabase();
    expect(isDatabaseReady()).toBe(false);
    expect(getDatabaseStatus().state).toBe('down');
  });
});
