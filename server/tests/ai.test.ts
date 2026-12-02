import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApp } from '../src/app';
import { generateStructured } from '../src/ai/gemini.service';
import { Incident } from '../src/models/Incident';
import { FloodAlert } from '../src/models/FloodAlert';
import { ResponseTeam } from '../src/models/ResponseTeam';
import { createTestSession, createTestUser } from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app = createApp();
const validOutput = {
  guidance: 'Move away from floodwater and follow official local emergency directions.',
  immediateActions: ['Move to higher ground if safe.', 'Do not drive through floodwater.'],
  emergencyNotice: 'Contact local emergency services if anyone is in immediate danger.',
};
const apiResponse = (output: unknown) => new Response(JSON.stringify({
  status: 'completed',
  steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(output) }] }],
}), { status: 200, headers: { 'content-type': 'application/json' } });
const simpleSchema = z.object({ value: z.string() });
const fallbackCases: Array<[string, typeof fetch]> = [
  ['provider failure', async () => new Response('failure', { status: 503 })],
  ['invalid structured output', async () => apiResponse({ guidance: 'not enough', immediateActions: [], emergencyNotice: 'x' })],
  ['invalid provider response', async () => new Response('{bad json', { status: 200 })],
  ['connection failure', async () => { throw new TypeError('network error'); }],
];

async function auth(role: 'ADMINISTRATOR' | 'EMERGENCY_AUTHORITY' | 'FIELD_RESPONDER' | 'REGISTERED_CITIZEN') {
  const { user } = await createTestUser({ role });
  const session = await createTestSession(user);
  return { user, headers: session.headers };
}

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(() => { vi.restoreAllMocks(); return clearTestDatabase(); });

describe('backend Gemini safety and structured output', () => {
  it('returns validated structured public safety guidance for all four roles', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => apiResponse(validOutput));
    for (const role of ['ADMINISTRATOR', 'EMERGENCY_AUTHORITY', 'FIELD_RESPONDER', 'REGISTERED_CITIZEN'] as const) {
      const actor = await auth(role);
      const result = await request(app).post('/api/v2/ai/safety-guidance').set(actor.headers).send({ question: 'What should I do when the river floods my neighborhood?' });
      expect(result.status).toBe(200);
      expect(result.body.item.provider, `mock calls: ${fetchMock.mock.calls.length}`).toBe('gemini');
      expect(result.body.item.output).toEqual(validOutput);
      expect(result.body.item.advisoryOnly).toBe(true);
      expect(result.body.item.humanReviewRequired).toBe(true);
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('keeps the Gemini key in the backend header and constrains the model request', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(apiResponse(validOutput));
    await generateStructured('Do a safe summary.', simpleSchema, { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] }, { value: 'fallback' }, { apiKey: 'server-only-test-key', model: 'gemini-test' });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('server-only-test-key');
    expect(JSON.stringify(init?.body)).not.toContain('server-only-test-key');
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'gemini-test', store: false, response_format: { type: 'text', mime_type: 'application/json' } });
  });

  it('returns structured flood and authorized incident summaries', async () => {
    const manager = await auth('EMERGENCY_AUTHORITY');
    const floodOutput = { summary: 'River levels have risen after sustained rain.', riskLevel: 'HIGH', keyPoints: ['Upstream sensors show a rise.'], dataLimitations: ['No additional forecast was provided.'] };
    const incidentOutput = { summary: 'A road is flooded and needs verification.', priority: 'HIGH', recommendedNextSteps: ['Confirm conditions with local staff.'], missingInformation: ['Road closure status.'] };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(apiResponse(floodOutput)).mockResolvedValueOnce(apiResponse(incidentOutput));
    const flood = await request(app).post('/api/v2/ai/flood-summary').set(manager.headers).send({ context: 'River level rose 0.4 meters after six hours of rainfall.' });
    expect(flood.status).toBe(200);
    expect(flood.body.item.output).toEqual(floodOutput);
    const incident = await Incident.create({
      incidentId: 'AI-SUMMARY', incidentType: 'FLOOD', location: 'West', coordinates: { latitude: 26, longitude: 84 },
      description: 'Road has standing floodwater', severity: 'SEVERE', reporterId: manager.user._id,
    });
    const summary = await request(app).post('/api/v2/ai/incident-summary').set(manager.headers).send({ incidentId: String(incident._id) });
    expect(summary.status).toBe(200);
    expect(summary.body.item.output).toEqual(incidentOutput);
    const incidentPrompt = String(fetchMock.mock.calls[1]?.[1]?.body);
    expect(incidentPrompt).not.toContain(String(manager.user._id));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back when no key is configured without making an outbound request', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const result = await generateStructured('prompt', simpleSchema, {}, { value: 'safe fallback' }, { apiKey: '' });
    expect(result.provider).toBe('fallback');
    expect(result.output).toEqual({ value: 'safe fallback' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(fallbackCases)('uses the safe fallback on %s', async (_label, fetcher) => {
    const result = await generateStructured('prompt', simpleSchema, {}, { value: 'safe fallback' }, { apiKey: 'test-key', fetcher });
    expect(result.provider).toBe('fallback');
    expect(result.output).toEqual({ value: 'safe fallback' });
    expect(result.humanReviewRequired).toBe(true);
  });

  it('aborts provider requests at the configured timeout and falls back', async () => {
    const fetcher: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Request timed out', 'AbortError')), { once: true });
    });
    const result = await generateStructured('prompt', simpleSchema, {}, { value: 'fallback' }, { apiKey: 'test-key', timeoutMs: 5, fetcher });
    expect(result.provider).toBe('fallback');
    expect(result.output).toEqual({ value: 'fallback' });
  });

  it('requires authentication and keeps incident summaries within existing incident ownership', async () => {
    expect((await request(app).post('/api/v2/ai/flood-summary').send({ context: 'High rainfall and rising river measurements.' })).status).toBe(401);
    const citizen = await auth('REGISTERED_CITIZEN');
    const other = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const incident = await Incident.create({
      incidentId: 'AI-PRIVATE', incidentType: 'FLOOD', location: 'East', coordinates: { latitude: 25, longitude: 85 },
      description: 'Private citizen report', severity: 'MODERATE', reporterId: other.user._id,
    });
    expect((await request(app).post('/api/v2/ai/incident-summary').set(citizen.headers).send({ incidentId: String(incident._id) })).status).toBe(404);
  });

  it('returns human-reviewed suggestions without dispatching or changing operational records', async () => {
    const manager = await auth('EMERGENCY_AUTHORITY');
    const incident = await Incident.create({
      incidentId: 'AI-SUGGEST', incidentType: 'FLOOD', location: 'East', coordinates: { latitude: 25, longitude: 85 },
      description: 'Flooded road', severity: 'SEVERE', reporterId: manager.user._id,
    });
    const resultSchemaOutput = { summary: 'Review the location and available field resources.', actions: ['Verify conditions with local staff.'], rationale: 'Recommendations require human review.' };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(apiResponse(resultSchemaOutput));
    const response = await request(app).post('/api/v2/ai/response-suggestions').set(manager.headers).send({ incidentId: String(incident._id) });
    expect(response.status).toBe(200);
    expect(response.body.item.humanReviewRequired).toBe(true);
    expect(await Incident.countDocuments()).toBe(1);
    expect(await ResponseTeam.countDocuments()).toBe(0);
    expect(await FloodAlert.countDocuments()).toBe(0);
  });

  it('limits AI requests to ten per minute per client', async () => {
    const actor = await auth('REGISTERED_CITIZEN');
    const rateLimitedApp = createApp();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => apiResponse(validOutput));
    const responses = [];
    for (let index = 0; index < 11; index += 1) {
      responses.push(await request(rateLimitedApp).post('/api/v2/ai/safety-guidance').set(actor.headers).send({ question: 'How do I stay safe in floodwater?' }));
    }
    expect(responses.map((response) => response.status)).toEqual([...Array(10).fill(200), 429]);
    expect(responses[10]?.status).toBe(429);
    expect(responses[10]?.body.error.code).toBe('RATE_LIMITED');
  });
});
