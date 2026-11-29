import { existsSync } from 'node:fs';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.RATE_LIMIT_ENABLED = 'false';
process.env.MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/floodsafe_v2_test';
process.env.CORS_ORIGINS = 'http://localhost:5173';

// mongodb-memory-server can use an installed MongoDB binary instead of
// downloading one. This keeps local test runs fast on the Windows development
// machine; CI can still let the package download its own binary.
if (!process.env.MONGOMS_SYSTEM_BINARY) {
  const candidates = [
    'C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    '/usr/bin/mongod',
    '/usr/local/bin/mongod',
  ];
  const systemBinary = candidates.find((candidate) => existsSync(candidate));
  if (systemBinary) {
    process.env.MONGOMS_SYSTEM_BINARY = systemBinary;
  }
}
