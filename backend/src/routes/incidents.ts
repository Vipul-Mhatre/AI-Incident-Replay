import { Router } from 'express';
import { z } from 'zod';
import { ApiError, asyncHandler, validateUuid, rateLimit } from '../middleware';
import * as repo from '../services/repository';
import { correlateIncident } from '../services/correlation';
import { analyzeIncident } from '../services/analysis';
import { cacheGet, cacheSet, cacheDel } from '../services/cache';

export const incidentsRouter = Router();

const listQuerySchema = z.object({
  status: z.enum(['active', 'investigating', 'resolved', 'closed']).optional(),
  severity: z.enum(['critical', 'high', 'medium', 'low']).optional(),
});

incidentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const filters = listQuerySchema.parse(req.query);
    const incidents = await repo.listIncidents(filters);
    res.json({ incidents });
  })
);

async function loadContext(incidentId: string) {
  const incident = await repo.getIncident(incidentId);
  if (!incident) throw new ApiError(404, 'Incident not found');

  const events = await repo.getEvents(incidentId);
  const metrics = await repo.getMetrics(incidentId);
  const serviceNames = await repo.serviceNameMap();

  const timestamps = events.map((e) => e.timestamp.getTime());
  const from = new Date(Math.min(incident.startedAt.getTime(), ...timestamps) - 600_000);
  const to = new Date(
    Math.max(incident.resolvedAt?.getTime() ?? incident.detectedAt.getTime(), ...timestamps) + 60_000
  );

  const serviceIds = [...new Set([incident.serviceId, ...events.map((e) => e.serviceId)])];
  const deployments = await repo.getDeploymentsInWindow(serviceIds, from, to);
  const configChanges = await repo.getConfigChangesInWindow(serviceIds, from, to);

  return { incident, events, metrics, deployments, configChanges, serviceNames };
}

incidentsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = validateUuid(req.params.id, 'incident id');

    const cacheKey = `incident:${id}:full`;
    const cached = await cacheGet(cacheKey);
    if (cached) {
      res.json({ ...cached, cached: true });
      return;
    }

    const ctx = await loadContext(id);
    const analysis = await repo.getAnalysis(id);
    const whatChanged = await repo.getWhatChanged(
      ctx.incident,
      ctx.events,
      ctx.deployments,
      ctx.configChanges
    );

    const payload = {
      incident: ctx.incident,
      events: ctx.events,
      metrics: ctx.metrics,
      deployments: ctx.deployments,
      configChanges: ctx.configChanges,
      services: ctx.serviceNames,
      whatChanged,
      analysis,
    };

    await cacheSet(cacheKey, payload, 60);
    res.json(payload);
  })
);

incidentsRouter.get(
  '/:id/events',
  asyncHandler(async (req, res) => {
    const id = validateUuid(req.params.id, 'incident id');
    const incident = await repo.getIncident(id);
    if (!incident) throw new ApiError(404, 'Incident not found');
    const events = await repo.getEvents(id);
    res.json({ events });
  })
);

incidentsRouter.get(
  '/:id/evidence',
  asyncHandler(async (req, res) => {
    const id = validateUuid(req.params.id, 'incident id');
    const ctx = await loadContext(id);

    const correlation = correlateIncident(ctx.events, ctx.metrics, ctx.serviceNames);
    if (!correlation) {
      res.json({ target: null, ranked: [], changesBeforeFailure: [] });
      return;
    }

    res.json({
      target: correlation.target,
      ranked: correlation.ranked.map((r) => ({
        eventId: r.event.id,
        score: r.score,
        factors: r.factors,
        event: r.event,
      })),
      changesBeforeFailure: correlation.changesBeforeFailure,
      strongestChange: correlation.strongestChange,
    });
  })
);

incidentsRouter.post(
  '/:id/analyze',
  rateLimit({ windowMs: 60_000, max: 10 }),
  asyncHandler(async (req, res) => {
    const id = validateUuid(req.params.id, 'incident id');
    const force = req.query.force === 'true';

    if (!force) {
      const existing = await repo.getAnalysis(id);
      if (existing) {
        res.json({ analysis: existing, cached: true });
        return;
      }
    }

    const ctx = await loadContext(id);
    if (ctx.events.length === 0) {
      throw new ApiError(422, 'Incident has no events to analyze');
    }

    const result = await analyzeIncident(ctx);
    const saved = await repo.saveAnalysis(id, {
      rootCause: result.rootCause,
      confidence: result.confidence,
      severity: result.severity,
      impact: result.impact,
      evidence: result.evidence,
      causalChain: result.causalChain,
      alternativeHypotheses: result.alternativeHypotheses,
      recommendedActions: result.recommendedActions,
      missingInformation: result.missingInformation,
      analyzedAt: result.analyzedAt,
      model: result.model,
    });

    await cacheDel(`incident:${id}:*`);

    res.json({
      analysis: saved,
      degraded: result.degraded,
      degradedReason: result.degradedReason,
      cached: false,
    });
  })
);

incidentsRouter.get(
  '/:id/replay',
  asyncHandler(async (req, res) => {
    const id = validateUuid(req.params.id, 'incident id');
    const ctx = await loadContext(id);

    const t0 = ctx.incident.startedAt.getTime();
    const frames = ctx.events.map((e) => ({
      offsetMs: e.timestamp.getTime() - t0,
      event: e,
      metrics: ctx.metrics
        .filter((m) => Math.abs(m.timestamp.getTime() - e.timestamp.getTime()) < 10_000)
        .map((m) => ({
          name: m.metricName,
          value: m.value,
          baseline: m.baseline,
          unit: m.unit,
          deviation: m.baseline === 0 ? 0 : Math.round(((m.value - m.baseline) / m.baseline) * 100),
        })),
    }));

    res.json({
      incidentId: id,
      startedAt: ctx.incident.startedAt,
      durationMs: frames.length > 0 ? frames[frames.length - 1].offsetMs : 0,
      frames,
    });
  })
);

incidentsRouter.get(
  '/:id/blast-radius',
  asyncHandler(async (req, res) => {
    const id = validateUuid(req.params.id, 'incident id');
    const incident = await repo.getIncident(id);
    if (!incident) throw new ApiError(404, 'Incident not found');

    res.json({
      blastRadius: incident.blastRadius ?? null,
      simulated: true,
      note: 'Impact figures are derived from seeded demo telemetry.',
    });
  })
);