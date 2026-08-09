import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, rateLimit, ApiError } from '../middleware';
import { listScenarios, simulateIncident, ScenarioKey } from '../services/simulator';
import { cacheDel } from '../services/cache';

export const demoRouter = Router();

demoRouter.get(
  '/scenarios',
  asyncHandler(async (_req, res) => {
    res.json({ scenarios: listScenarios() });
  })
);

const simulateSchema = z.object({
  scenario: z.enum(['database_config', 'memory_leak', 'db_saturation']).default('database_config'),
});

demoRouter.post(
  '/simulate-incident',
  rateLimit({ windowMs: 60_000, max: 12 }),
  asyncHandler(async (req, res) => {
    const { scenario } = simulateSchema.parse(req.body ?? {});

    try {
      const { incidentId, steps } = await simulateIncident(scenario as ScenarioKey);
      await cacheDel('incident:*');
      res.status(201).json({ incidentId, steps, scenario });
    } catch (err) {
      throw new ApiError(
        500,
        `Simulation failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  })
);