import { Router } from 'express';
import { asyncHandler } from '../middleware';
import { query } from '../db/pool';
import { cacheHealthy } from '../services/cache';
import { configuredProviders } from '../services/aiProvider';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const checks: Record<string, { status: string; detail?: string }> = {};

    try {
      await query('SELECT 1');
      checks.postgres = { status: 'ok' };
    } catch (err) {
      checks.postgres = {
        status: 'error',
        detail: err instanceof Error ? err.message : 'unreachable',
      };
    }

    const redisOk = await cacheHealthy();
    checks.redis = { status: redisOk ? 'ok' : 'degraded', detail: redisOk ? undefined : 'cache bypassed' };

    const providers = configuredProviders();
    checks.ai = {
      status: providers.length > 0 ? 'ok' : 'degraded',
      detail: providers.length > 0 ? providers.join(',') : 'deterministic fallback only',
    };

    const healthy = checks.postgres.status === 'ok';

    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'healthy' : 'unhealthy',
      version: process.env.npm_package_version ?? '1.0.0',
      uptimeSeconds: Math.round(process.uptime()),
      checks,
    });
  })
);