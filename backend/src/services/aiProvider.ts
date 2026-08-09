import { config } from '../config';

export interface CompletionRequest {
  system: string;
  user: string;
  maxTokens?: number;
}

export interface CompletionResult {
  text: string;
  model: string;
}

export class AIUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIUnavailableError';
  }
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AIUnavailableError(`AI request timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(timer!);
  }
}

async function callOpenAICompatible(
  req: CompletionRequest,
  opts: { baseUrl: string; apiKey: string; model: string }
): Promise<CompletionResult> {
  const res = await withTimeout(
    fetch(`${opts.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify({
        model: opts.model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        temperature: 0.2,
        max_tokens: req.maxTokens ?? 2500,
        response_format: { type: 'json_object' },
      }),
    }),
    30_000
  );

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new AIUnavailableError(`Provider returned ${res.status}: ${body.substring(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new AIUnavailableError('Provider returned an empty completion');

  return { text, model: opts.model };
}

async function callAnthropic(req: CompletionRequest): Promise<CompletionResult> {
  const model = config.ai.anthropicModel;
  const res = await withTimeout(
    fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.ai.anthropicApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: req.maxTokens ?? 2500,
        temperature: 0.2,
        system: req.system,
        messages: [{ role: 'user', content: req.user }],
      }),
    }),
    30_000
  );

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new AIUnavailableError(`Anthropic returned ${res.status}: ${body.substring(0, 200)}`);
  }

  const data = (await res.json()) as { content?: Array<{ text?: string }> };
  const text = data.content?.[0]?.text;
  if (!text) throw new AIUnavailableError('Anthropic returned an empty completion');

  return { text, model };
}

interface Provider {
  name: string;
  available: () => boolean;
  run: (req: CompletionRequest) => Promise<CompletionResult>;
}

/**
 * Ordered provider chain. Each is tried in turn; the first configured provider
 * that succeeds wins. If all fail the caller falls back to deterministic analysis.
 */
const providers: Provider[] = [
  {
    name: 'gemini',
    available: () => Boolean(config.ai.geminiApiKey),
    run: (req) =>
      callOpenAICompatible(req, {
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        apiKey: config.ai.geminiApiKey,
        model: config.ai.geminiModel,
      }),
  },
  {
    name: 'openai',
    available: () => Boolean(config.ai.openaiApiKey),
    run: (req) =>
      callOpenAICompatible(req, {
        baseUrl: config.ai.openaiBaseUrl,
        apiKey: config.ai.openaiApiKey,
        model: config.ai.openaiModel,
      }),
  },
  {
    name: 'groq',
    available: () => Boolean(config.ai.groqApiKey),
    run: (req) =>
      callOpenAICompatible(req, {
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: config.ai.groqApiKey,
        model: config.ai.groqModel,
      }),
  },
  {
    name: 'anthropic',
    available: () => Boolean(config.ai.anthropicApiKey),
    run: callAnthropic,
  },
];

export function configuredProviders(): string[] {
  return providers.filter((p) => p.available()).map((p) => p.name);
}

export async function complete(req: CompletionRequest): Promise<CompletionResult> {
  const active = providers.filter((p) => p.available());
  if (active.length === 0) {
    throw new AIUnavailableError('No AI provider is configured');
  }

  const errors: string[] = [];
  for (const provider of active) {
    try {
      const result = await provider.run(req);
      return { ...result, model: `${provider.name}:${result.model}` };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`AI provider "${provider.name}" failed: ${message}`);
      errors.push(`${provider.name}: ${message}`);
    }
  }

  throw new AIUnavailableError(`All AI providers failed. ${errors.join(' | ')}`);
}