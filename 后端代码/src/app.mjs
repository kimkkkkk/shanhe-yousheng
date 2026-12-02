import express from 'express';
import { extname, resolve } from 'node:path';
import { ApiError, errorHandler } from './http/errors.mjs';
import {
  noStoreForApi,
  originGuard,
  requestId,
  requestLogger,
  securityHeaders
} from './http/security.mjs';
import { createAuthRouter } from './routes/auth.mjs';
import { createAiRouter } from './routes/ai.mjs';
import { createMemoriesRouter } from './routes/memories.mjs';
import { createSettingsRouter } from './routes/settings.mjs';

export function createApp({ db, config, limiter, aiClient } = {}) {
  if (!db) throw new Error('createApp 需要数据库连接');
  if (!config) throw new Error('createApp 需要配置');

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ? 1 : false);

  app.use(requestId);
  app.use(securityHeaders);
  app.use(noStoreForApi);
  app.use(requestLogger);
  app.use(originGuard(config));
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (req, res) => {
    try {
      db.prepare('SELECT 1 AS ok').get();
      res.json({
        ok: true,
        app: 'shanhe-yousheng',
        version: config.version,
        db: 'up',
        uptime: Math.round(process.uptime())
      });
    } catch {
      res.status(503).json({
        ok: false,
        app: 'shanhe-yousheng',
        version: config.version,
        db: 'down'
      });
    }
  });

  app.use('/api/v1/auth', createAuthRouter({ db, config, limiter }));
  app.use('/api/v1/ai', createAiRouter({ db, config, aiClient }));
  app.use('/api/v1/memories', createMemoriesRouter({ db, config }));
  app.use('/api/v1/settings', createSettingsRouter({ db, config }));

  app.use('/api', (req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: '接口不存在', requestId: req.id }
    });
  });

  app.use(
    express.static(config.frontendRoot, {
      index: 'index.html',
      setHeaders(res, filePath) {
        const ext = extname(filePath).toLowerCase();
        if (['.html', '.js', '.mjs', '.css', '.webmanifest'].includes(ext)) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (ext === '.svg' || ext === '.png' || ext === '.jpg' || ext === '.webp') {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      }
    })
  );

  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || extname(req.path)) {
      return next(new ApiError(404, 'NOT_FOUND', '页面不存在'));
    }
    res.sendFile(resolve(config.frontendRoot, 'index.html'));
  });

  app.use(errorHandler);
  return app;
}
