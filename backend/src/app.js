import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import { clientIpMiddleware } from './middleware/clientIp.js';
import {
  securityHeaders,
  permissionsPolicyMiddleware,
  adminNoIndexMiddleware
} from './middleware/security.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { noStore } from './middleware/noStore.js';
import { errorHandler } from './middleware/errorHandler.js';
import apiRoutes from './routes/index.js';
import webhookRoutes from './routes/webhook.js';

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
  app.use(permissionsPolicyMiddleware);
  app.use(adminNoIndexMiddleware);
  app.use(createCorsMiddleware(env.CORS_ORIGINS));
  app.use(cookieParser());
  app.use('/api', noStore);
  app.use(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '1mb' }),
    webhookRoutes
  );
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', apiRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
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
      app.use(
        express.static(frontendDistPath, {
          index: false,
          setHeaders(res, filePath) {
            const rel = path.relative(frontendDistPath, filePath).replace(/\\/g, '/');
            if (rel === 'index.html') {
              res.setHeader('Cache-Control', 'no-cache');
            } else if (rel.startsWith('assets/')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=86400');
            }
          }
        })
      );

      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) {
          next();
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use(errorHandler);

  return app;
}
