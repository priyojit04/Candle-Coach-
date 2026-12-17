import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import {
  ALLOWED_MIME_TYPES,
  analyzeChartBuffer,
  getMarketCandles,
  getMarketQuotes,
  MAX_FILE_BYTES,
  searchMarkets,
} from './server/marketService.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Only PNG, JPG or WEBP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post(
    '/api/analyze',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('chart')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(400).json({ error: 'Image is too big. Maximum size is 5 MB.' });
            return;
          }
          res.status(400).json({ error: 'Upload failed. Please try another chart image.' });
          return;
        }
        if (err instanceof Error) {
          res.status(400).json({ error: err.message });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: 'Please upload a chart image.' });
        return;
      }

      const result = await analyzeChartBuffer(req.file.buffer, req.file.mimetype);
      res.status(result.status).json(result.body);
    }
  );

  app.get('/api/market-search', async (req: Request, res: Response) => {
    try {
      const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
      const payload = await searchMarkets(rawQuery);
      res.json(payload);
    } catch (error) {
      console.error('Market search route error:', error);
      res.status(502).json({ error: 'Unable to search tickers right now.', results: [] });
    }
  });

  app.get('/api/market-candles', async (req: Request, res: Response) => {
    const result = await getMarketCandles({
      symbol: typeof req.query.symbol === 'string' ? req.query.symbol : undefined,
      timeframe: typeof req.query.timeframe === 'string' ? req.query.timeframe : undefined,
      refresh: req.query.refresh === '1',
      live: req.query.live === '1',
    });
    res.status(result.status).json(result.body);
  });

  app.get('/api/market-quotes', async (req: Request, res: Response) => {
    try {
      const result = await getMarketQuotes({
        symbols: typeof req.query.symbols === 'string' ? req.query.symbols : undefined,
        refresh: req.query.refresh === '1',
      });
      res.status(result.status).json(result.body);
    } catch (error) {
      console.error('Market quotes route error:', error);
      res.status(502).json({
        error: 'Unable to fetch live market quotes right now.',
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('Unhandled server error:', err);
    if (req.path.startsWith('/api')) {
      res.status(500).json({
        error: 'Something went wrong while processing your request. Please try again.',
      });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Candle Coach server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
