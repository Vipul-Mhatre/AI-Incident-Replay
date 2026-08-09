import type {
  Incident,
  IncidentDetail,
  EvidenceResponse,
  Analysis,
  Scenario,
} from '../types';

const BASE = import.meta.env.VITE_API_URL ?? '';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the API. Check that the backend is running.');
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* keep default */
    }
    throw new ApiError(res.status, message);
  }

  return (await res.json()) as T;
}

export const api = {
  listIncidents: (params: { status?: string; severity?: string } = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => Boolean(v)) as [string, string][]
    ).toString();
    return request<{ incidents: Incident[] }>(`/incidents${qs ? `?${qs}` : ''}`);
  },

  getIncident: (id: string) => request<IncidentDetail>(`/incidents/${id}`),

  getEvidence: (id: string) => request<EvidenceResponse>(`/incidents/${id}/evidence`),

  analyze: (id: string, force = false) =>
    request<{ analysis: Analysis; degraded?: boolean; degradedReason?: string; cached: boolean }>(
      `/incidents/${id}/analyze${force ? '?force=true' : ''}`,
      { method: 'POST' }
    ),

  listScenarios: () => request<{ scenarios: Scenario[] }>('/demo/scenarios'),

  simulate: (scenario: string) =>
    request<{ incidentId: string; steps: string[]; scenario: string }>(
      '/demo/simulate-incident',
      { method: 'POST', body: JSON.stringify({ scenario }) }
    ),

  health: () =>
    request<{ status: string; checks: Record<string, { status: string; detail?: string }> }>(
      '/health'
    ),
};