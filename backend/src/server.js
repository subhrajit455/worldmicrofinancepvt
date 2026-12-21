import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createApp } from './app.js';
import { startDailyEmiJob } from './services/emiScheduleService.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

process.on('uncaughtException', (err) => {
  console.error(`Fatal uncaughtException: ${err?.name || 'Error'}: ${err?.message || err}`);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  const errName = reason instanceof Error ? reason.name : 'UnhandledRejection';
  const errMsg = reason instanceof Error ? reason.message : String(reason);
  console.error(`Fatal unhandledRejection: ${errName}: ${errMsg}`);
  process.exit(1);
});

async function startServer() {
  try {
    await connectDb();
  } catch (err) {
    console.error(`Fatal: unable to connect to MongoDB (${err.message})`);
    process.exit(1);
  }

  const app = createApp();
  let dailyJobTask = null;
  let shuttingDown = false;

  const server = app.listen(env.PORT, () => {
    console.info(`Server listening on port ${env.PORT} (${env.NODE_ENV})`);
    dailyJobTask = startDailyEmiJob();
  });

  function shutdown(signal) {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.info(`Shutting down server (${signal})`);

    let pendingStep = 'stopping daily EMI cron job';
    const forceTimer = setTimeout(() => {
      console.error(`Forced shutdown: timed out while ${pendingStep}`);
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref();

    try {
      dailyJobTask?.stop?.();
      pendingStep = 'draining in-flight HTTP requests';
      server.close(async (closeErr) => {
        if (closeErr) {
          console.error(`Error closing HTTP server: ${closeErr.message}`);
        }
        try {
          pendingStep = 'closing MongoDB connection';
          await disconnectDb();
          clearTimeout(forceTimer);
          process.exit(0);
        } catch (dbErr) {
          console.error(`Error disconnecting MongoDB: ${dbErr.message}`);
          clearTimeout(forceTimer);
          process.exit(1);
        }
      });
      server.closeIdleConnections?.();
    } catch (err) {
      console.error(`Shutdown failure during ${pendingStep}: ${err.message}`);
      clearTimeout(forceTimer);
      process.exit(1);
    }
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
