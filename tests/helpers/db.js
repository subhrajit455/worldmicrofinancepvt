import mongoose from '../../backend/node_modules/mongoose/index.js';
import { connectDb, disconnectDb } from '../../backend/src/config/db.js';
import { env } from '../../backend/src/config/env.js';
import { assertTestDatabaseUri } from './envSetup.js';

export async function connectTestDb() {
  assertTestDatabaseUri(env.MONGO_URI);
  if (mongoose.connection.readyState === 1) {
    if (!mongoose.connection.name.endsWith('_test')) {
      throw new Error(
        `Refusing to use non-test database: "${mongoose.connection.name}"`
      );
    }
    return mongoose.connection;
  }
  await connectDb();
  if (!mongoose.connection.name.endsWith('_test')) {
    await disconnectDb();
    throw new Error(
      `Refusing to continue on non-test database: "${mongoose.connection.name}"`
    );
  }
  return mongoose.connection;
}

export async function clearTestDb() {
  if (mongoose.connection.readyState !== 1) {
    return;
  }
  if (!mongoose.connection.name.endsWith('_test')) {
    throw new Error(
      `Refusing to clear non-test database: "${mongoose.connection.name}"`
    );
  }
  const collections = Object.values(mongoose.connection.collections);
  for (const col of collections) {
    await col.deleteMany({});
  }
}

export async function disconnectTestDb() {
  await disconnectDb();
}
