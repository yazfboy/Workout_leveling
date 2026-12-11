import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createAiProxyServer } from '../../../server/aiProxy';
import { createQaStubServer, type QaStubHandle } from '../../../server/qaStubServer';
import { fetchAiProxyStatus, fetchAiSuggestions } from '../../services/aiSuggestionService';
import { fetchWebReferenceSuggestions } from '../../services/webSuggestionService';
import type { SuggestionRequestContext } from '../phase4Types';

function listenEphemeral(server: Server): Promise<string> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

const SAMPLE_CONTEXT: SuggestionRequestContext = {
  goal: 'strength',
  muscleGroups: ['chest', 'core'],
  equipment: ['dumbbells'],
  sessionDurationMinutes: 45,
  sessionsPerWeek: 2,
  startDate: '2026-12-11',
};

describe('Phase 4 — Real HTTP Integration (AI Proxy <-> QA Stub Server)', () => {
  const serversToClose: Server[] = [];

  afterEach(async () => {
    while (serversToClose.length > 0) {
      const srv = serversToClose.pop();
      if (srv) {
        await closeServer(srv);
      }
    }
  });

  async function startPair(apiKey: string, timeoutMs = 400): Promise<{
    proxyUrl: string;
    stub: QaStubHandle;
  }> {
    const stub = createQaStubServer({ initialMode: 'success', timeoutDelayMs: 1200 });
    serversToClose.push(stub.server);
    const stubUrl = await listenEphemeral(stub.server);

    const proxy = createAiProxyServer({
      apiKey,
      upstreamUrl: `${stubUrl}/v1/chat/completions`,
      webSourceUrl: `${stubUrl}/web`,
      model: 'qa-stub-model',
      timeoutMs,
    });
    serversToClose.push(proxy);
    const proxyUrl = await listenEphemeral(proxy);

    return { proxyUrl, stub };
  }

  it('AC4.2: returns not_configured (HTTP 503) and never fakes AI results when AI_API_KEY is missing', async () => {
    const { proxyUrl } = await startPair('');

    const status = await fetchAiProxyStatus({ apiBaseUrl: proxyUrl });
    expect(status.reachable).toBe(true);
    expect(status.configured).toBe(false);
    expect(status.status).toBe('not_configured');

    const outcome = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(outcome.status).toBe('error');
    if (outcome.status === 'error') {
      expect(outcome.error.code).toBe('not_configured');
      expect(outcome.error.httpStatus).toBe(503);
      expect(outcome.error.retryable).toBe(false);
    }
  });

  it('AC4.2: executes real HTTP AI flow with server-side Bearer key, strips PII on server, and validates Phase 2 schema', async () => {
    const { proxyUrl, stub } = await startPair('sk-server-only-test-key');

    const status = await fetchAiProxyStatus({ apiBaseUrl: proxyUrl });
    expect(status.configured).toBe(true);
    expect(status.status).toBe('ready');
    expect(status.model).toBe('qa-stub-model');

    // Also prove server strips PII even if a rogue caller sends displayName/assessment
    const rawRes = await fetch(`${proxyUrl}/api/ai-suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...SAMPLE_CONTEXT,
        displayName: 'TopSecretHunter',
        pushupsReps: 88,
      }),
    });
    expect(rawRes.status).toBe(200);
    expect(stub.getLastAuthHeader()).toBe('Bearer sk-server-only-test-key');
    expect(stub.getLastReceivedBody()).not.toContain('TopSecretHunter');
    expect(stub.getLastReceivedBody()).not.toContain('pushupsReps');

    // Client service call
    const outcome = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(outcome.status).toBe('ok');
    if (outcome.status === 'ok') {
      expect(outcome.draft.origin).toBe('ai_assistant');
      expect(outcome.draft.sessions.length).toBeGreaterThan(0);
      expect(outcome.draft.sessions[0].exercises.length).toBeGreaterThan(0);
    }
  });

  it('AC4.2 Security: rejects unknown Origin (403) and non-JSON Content-Type (415) BEFORE calling upstream', async () => {
    const { proxyUrl, stub } = await startPair('sk-server-only-test-key');

    const badOriginRes = await fetch(`${proxyUrl}/api/ai-suggestions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-site.example',
      },
      body: JSON.stringify(SAMPLE_CONTEXT),
    });
    expect(badOriginRes.status).toBe(403);
    expect(stub.getLastReceivedBody()).toBeNull();

    const textPlainRes = await fetch(`${proxyUrl}/api/ai-suggestions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
        Origin: 'http://127.0.0.1:4173',
      },
      body: JSON.stringify(SAMPLE_CONTEXT),
    });
    expect(textPlainRes.status).toBe(415);
    expect(stub.getLastReceivedBody()).toBeNull();

    // Verify Capacitor Android WebView origin (androidScheme: 'https' -> https://localhost) is allowed
    const androidOriginRes = await fetch(`${proxyUrl}/api/ai-suggestions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://localhost',
      },
      body: JSON.stringify(SAMPLE_CONTEXT),
    });
    expect(androidOriginRes.status).toBe(200);
    expect(androidOriginRes.headers.get('access-control-allow-origin')).toBe('https://localhost');
  });

  it('AC4.2: strips javascript: and http:// links while keeping verified https:// links', async () => {
    const { proxyUrl, stub } = await startPair('sk-server-only-test-key');
    stub.setMode('bad_links');

    const outcome = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(outcome.status).toBe('ok');
    if (outcome.status === 'ok') {
      expect(outcome.draft.references).toHaveLength(1);
      expect(outcome.draft.references[0].url).toBe('https://en.wikipedia.org/wiki/Strength_training');
    }
  });

  it('AC4.4: handles upstream 500, 429, timeout, empty, invalid JSON, and invalid schema deterministically', async () => {
    const { proxyUrl, stub } = await startPair('sk-server-only-test-key', 250);

    stub.setMode('error_500');
    const r500 = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(r500.status).toBe('error');
    if (r500.status === 'error') {
      expect(r500.error.code).toBe('upstream_error');
      expect(r500.error.retryable).toBe(true);
    }

    stub.setMode('error_429');
    const r429 = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(r429.status).toBe('error');
    if (r429.status === 'error') {
      expect(r429.error.code).toBe('rate_limited');
      expect(r429.error.httpStatus).toBe(429);
    }

    stub.setMode('timeout');
    const rTimeout = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl, timeoutMs: 3000 });
    expect(rTimeout.status).toBe('error');
    if (rTimeout.status === 'error') {
      expect(rTimeout.error.code).toBe('timeout');
    }

    stub.setMode('empty');
    const rEmpty = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(rEmpty.status).toBe('error');
    if (rEmpty.status === 'error') {
      expect(rEmpty.error.retryable).toBe(true);
    }

    stub.setMode('invalid_json');
    const rBadJson = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(rBadJson.status).toBe('error');
    if (rBadJson.status === 'error') {
      expect(rBadJson.error.code).toBe('invalid_schema');
    }

    stub.setMode('invalid_schema');
    const rBadSchema = await fetchAiSuggestions(SAMPLE_CONTEXT, { apiBaseUrl: proxyUrl });
    expect(rBadSchema.status).toBe('error');
    if (rBadSchema.status === 'error') {
      expect(rBadSchema.error.code).toBe('invalid_schema');
    }
  });

  it('AC4.1 & AC4.4: AI proxy enforces 5/7 sessions within 7-day month-boundary window and rejects contract_mismatch', async () => {
    const { proxyUrl, stub } = await startPair('sk-server-only-test-key');

    const ctx5: SuggestionRequestContext = {
      ...SAMPLE_CONTEXT,
      sessionsPerWeek: 5,
      startDate: '2026-01-29',
    };
    const res5 = await fetchAiSuggestions(ctx5, { apiBaseUrl: proxyUrl });
    expect(res5.status).toBe('ok');
    if (res5.status === 'ok') {
      const dates = res5.draft.sessions.map((s) => s.scheduledDate);
      expect(dates).toHaveLength(5);
      expect(new Set(dates).size).toBe(5);
      expect(dates.every((d) => d >= '2026-01-29' && d <= '2026-02-04')).toBe(true);
    }

    const ctx7: SuggestionRequestContext = {
      ...SAMPLE_CONTEXT,
      sessionsPerWeek: 7,
      startDate: '2026-12-28',
    };
    const res7 = await fetchAiSuggestions(ctx7, { apiBaseUrl: proxyUrl });
    expect(res7.status).toBe('ok');
    if (res7.status === 'ok') {
      const dates = res7.draft.sessions.map((s) => s.scheduledDate);
      expect(dates).toHaveLength(7);
      expect(new Set(dates).size).toBe(7);
      expect(dates[0]).toBe('2026-12-28');
      expect(dates[6]).toBe('2027-01-03');
    }

    // Contract violation (wrong session count or date overflowing 7-day window) -> invalid_schema (AC4.4)
    stub.setMode('contract_mismatch');
    const resMismatch = await fetchAiSuggestions(ctx5, { apiBaseUrl: proxyUrl });
    expect(resMismatch.status).toBe('error');
    if (resMismatch.status === 'error') {
      expect(resMismatch.error.code).toBe('invalid_schema');
      expect(resMismatch.error.retryable).toBe(true);
    }
  });

  it('AC4.1 & AC4.4: supports deterministic WEB_SOURCE_URL proxy stub for QA testing', async () => {
    const { proxyUrl, stub } = await startPair('');

    stub.setMode('success');
    const okRes = await fetchWebReferenceSuggestions(SAMPLE_CONTEXT, {
      useProxy: true,
      apiBaseUrl: proxyUrl,
    });
    expect(okRes.status).toBe('ok');
    if (okRes.status === 'ok') {
      expect(okRes.draft.origin).toBe('web_reference');
      expect(okRes.draft.references.length).toBeGreaterThan(0);
      expect(okRes.draft.references.every((r) => r.url.startsWith('https://'))).toBe(true);
    }

    stub.setMode('error_500');
    const errRes = await fetchWebReferenceSuggestions(SAMPLE_CONTEXT, {
      useProxy: true,
      apiBaseUrl: proxyUrl,
    });
    expect(errRes.status).toBe('error');
    if (errRes.status === 'error') {
      expect(errRes.error.code).toBe('upstream_error');
      expect(errRes.error.retryable).toBe(true);
    }
  });
});
