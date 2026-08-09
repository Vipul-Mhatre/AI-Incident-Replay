/**
 * AI Incident Replay — API entry point.
 *
 * Deployment topology on Zerops. Rendered diagram: docs/architecture.mmd
 *
 * ```mermaid
 * graph TB
 *     subgraph zerops["ZEROPS PROJECT"]
 *         subgraph api["api · nodejs@20"]
 *             ui["Incident Replay UI (SPA)"]
 *             rest["REST API"]
 *             corr["Correlation Engine"]
 *             ai["AI Root Cause"]
 *         end
 *         db[("db · postgresql@16")]
 *         cache[("cache · valkey@7.2")]
 *     end
 *     llm{{"gemini → openai → groq → anthropic"}}
 *
 *     ui --> rest
 *     rest --> db
 *     rest -.->|"optional"| cache
 *     rest --> corr
 *     corr -->|"ranked evidence"| ai
 *     ai --> llm
 *     ai --> db
 * ```
 *
 * This process serves BOTH the API and the built SPA, so production runs on a
 * single service and a single origin — no CORS, no separate static host.
 */
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import { config } from './config';
import { errorHandler, notFound } from './middleware';
import { incidentsRouter } from './routes/incidents';
import { demoRouter } from './routes/demo';
import { healthRouter } from './routes/health';
import { listServices } from './services/repository';
import { asyncHandler } from './middleware';
import { closePool } from './db/pool';
import { closeCache } from './services/cache';

const app = express();

app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(
  cors({
    origin: config.cors.origin === '*' ? true : config.cors.origin.split(','),
    credentials: true,
  })
);
app.use(express.json({ limit: '256kb' }));
app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'));

app.use('/api/health', healthRouter);
app.use('/api/incidents', incidentsRouter);
app.use('/api/demo', demoRouter);
app.get(
  '/api/services',
  asyncHandler(async (_req, res) => {
    res.json({ services: await listServices() });
  })
);

// Serve the built frontend from the same service in production.
const staticDir = path.resolve(__dirname, '../public');
if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api).*/, (_req, res) => {
    res.sendFile(path.join(staticDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({ name: 'AI Incident Replay API', docs: '/api/health' });
  });
}

app.use('/api', notFound);
app.use(errorHandler);

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`AI Incident Replay API listening on :${config.port} (${config.nodeEnv})`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await closeCache();
    await closePool();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

export { app };