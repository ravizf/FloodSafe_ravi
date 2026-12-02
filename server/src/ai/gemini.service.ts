import { z } from 'zod';

import { env } from '../config/env';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const interactionResponseSchema = z.object({
  status: z.string().optional(),
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() }).passthrough()).optional(),
  }).passthrough()).optional(),
}).passthrough();

async function readBoundedResponse(response: Response, maximumBytes = 96_000): Promise<string | null> {
  if (Number(response.headers.get('content-length')) > maximumBytes) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximumBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

export interface GeminiResult<T> {
  provider: 'gemini' | 'fallback';
  output: T;
  advisoryOnly: true;
  humanReviewRequired: true;
}

export interface GeminiOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}

export async function generateStructured<T>(
  prompt: string,
  outputSchema: z.ZodType<T>,
  responseJsonSchema: Record<string, unknown>,
  fallback: T,
  options: GeminiOptions = {},
): Promise<GeminiResult<T>> {
  const apiKey = options.apiKey ?? env.GEMINI_API_KEY;
  if (!apiKey) return { provider: 'fallback', output: fallback, advisoryOnly: true, humanReviewRequired: true };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? env.GEMINI_REQUEST_TIMEOUT_MS);
  try {
    const response = await (options.fetcher ?? globalThis.fetch)(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        model: options.model ?? env.GEMINI_MODEL,
        input: prompt,
        store: false,
        response_format: { type: 'text', mime_type: 'application/json', schema: responseJsonSchema },
      }),
      signal: controller.signal,
    });
    if (!response.ok) return { provider: 'fallback', output: fallback, advisoryOnly: true, humanReviewRequired: true };
    const rawResponse = await readBoundedResponse(response);
    if (!rawResponse) return { provider: 'fallback', output: fallback, advisoryOnly: true, humanReviewRequired: true };
    const parsedResponse = interactionResponseSchema.safeParse(JSON.parse(rawResponse));
    if (!parsedResponse.success || parsedResponse.data.status !== 'completed') {
      return { provider: 'fallback', output: fallback, advisoryOnly: true, humanReviewRequired: true };
    }
    const outputText = parsedResponse.data.steps
      ?.filter((step) => step.type === 'model_output')
      .flatMap((step) => step.content ?? [])
      .find((part) => part.type === 'text')?.text;
    if (!outputText) return { provider: 'fallback', output: fallback, advisoryOnly: true, humanReviewRequired: true };
    const structured = outputSchema.safeParse(JSON.parse(outputText));
    if (!structured.success) return { provider: 'fallback', output: fallback, advisoryOnly: true, humanReviewRequired: true };
    return { provider: 'gemini', output: structured.data, advisoryOnly: true, humanReviewRequired: true };
  } catch {
    return { provider: 'fallback', output: fallback, advisoryOnly: true, humanReviewRequired: true };
  } finally {
    clearTimeout(timeout);
  }
}
