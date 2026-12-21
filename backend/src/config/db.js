import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDb() {
  try {
    await mongoose.connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000
    });
    await assertReplicaSet();
    console.info(`MongoDB connected (${mongoose.connection.name})`);
  } catch (err) {
    console.error(`MongoDB connection failed: ${err.message}`);
    throw err;
  }
}

async function assertReplicaSet() {
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName) {
      throw new Error('MongoDB is not running as a replica set');
    }
  } catch (err) {
    if (err.message === 'MongoDB is not running as a replica set') {
      console.error(
        'Fatal: MongoDB transactions require a replica set. Run MongoDB locally as a single-node replica set (rs0). See the README "Local database" section for setup instructions.'
      );
      process.exit(1);
    }
    throw err;
  }
}

export async function disconnectDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDbState() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}
