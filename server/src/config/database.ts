import mongoose from 'mongoose';

import { logger } from '../utils/logger';

export type DatabaseState = 'up' | 'down' | 'connecting' | 'disconnecting';

export interface DatabaseStatus {
  state: DatabaseState;
  readyState: number;
  name: string | null;
  host: string | null;
}

export interface ConnectOptions {
  serverSelectionTimeoutMS?: number;
  autoIndex?: boolean;
}

const STATE_BY_READY_STATE: Record<number, DatabaseState> = {
  0: 'down',
  1: 'up',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

function registerConnectionListeners(): void {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    logger.info({ database: getDatabaseStatus() }, 'MongoDB connected');
  });
  mongoose.connection.on('disconnected', () => {
    logger.warn({ database: getDatabaseStatus() }, 'MongoDB disconnected');
  });
  mongoose.connection.on('error', (error: Error) => {
    logger.error({ err: error }, 'MongoDB connection error');
  });
}

export function getDatabaseStatus(): DatabaseStatus {
  const connection = mongoose.connection;
  return {
    state: STATE_BY_READY_STATE[connection.readyState] ?? 'down',
    readyState: connection.readyState,
    name: connection.name || null,
    host: connection.host || null,
  };
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function connectToDatabase(uri: string, options: ConnectOptions = {}): Promise<void> {
  registerConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return;
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 5000,
    autoIndex: options.autoIndex ?? true,
  });
}

export async function disconnectFromDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
