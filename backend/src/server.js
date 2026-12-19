import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createApp } from './app.js';

async function startServer() {
  try {
    await connectDb();
  } catch (err) {
    console.error(`Fatal: unable to connect to MongoDB (${err.message})`);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.info(`Server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  async function shutdown(signal) {
    console.info(`Shutting down server (${signal})`);
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
    server.closeAllConnections?.();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
