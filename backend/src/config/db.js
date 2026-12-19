import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDb() {
  try {
    await mongoose.connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000
    });
    console.info(`MongoDB connected (${mongoose.connection.name})`);
  } catch (err) {
    console.error(`MongoDB connection failed: ${err.message}`);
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
