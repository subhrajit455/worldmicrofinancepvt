import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import { clientIpMiddleware } from './middleware/clientIp.js';
import { securityHeaders, adminNoIndexMiddleware } from './middleware/security.js';
import { errorHandler } from './middleware/errorHandler.js';
import apiRoutes from './routes/index.js';

morgan.token('client-ip', (req) => req.clientIp || 'unknown');
morgan.token('safe-url', (req) => (req.originalUrl || req.url || '').split('?')[0]);

const PROD_LOG_FORMAT =
  ':client-ip :method :safe-url :status :res[content-length] - :response-time ms';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(clientIpMiddleware);

  if (env.NODE_ENV === 'production') {
    app.use(
      morgan(PROD_LOG_FORMAT, {
        skip: (req) =>
          req.method === 'GET' &&
          (req.originalUrl || req.url || '').split('?')[0] === '/api/health'
      })
    );
  } else {
    app.use(morgan('dev'));
  }

  app.use(securityHeaders);
  app.use(adminNoIndexMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        message: 'API endpoint not found',
        code: 'NOT_FOUND'
      }
    });
  });

  if (env.NODE_ENV === 'production') {
    const frontendDistPath = path.resolve(import.meta.dirname, '../../frontend/dist');
    const indexHtmlPath = path.join(frontendDistPath, 'index.html');

    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(frontendDistPath));

      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) {
          next();
          return;
        }
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use(errorHandler);

  return app;
}
