import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { addDaysToDateKey } from '../src/domain/dateUtils';
import {
  buildSanitizedSuggestionContext,
  parseExternalSuggestionPayload,
} from '../src/domain/phase4Engine';
import type { SuggestionRequestContext } from '../src/domain/phase4Types';

export interface AiProxyConfig {
  port?: number;
  host?: string;
  apiKey?: string;
  baseUrl?: string;
  upstreamUrl?: string;
  model?: string;
  webSourceUrl?: string;
  timeoutMs?: number;
  allowedOrigins?: string[];
  fetchImpl?: typeof fetch;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'http://127.0.0.1:4173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://localhost:5173',
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
];

const MAX_BODY_BYTES = 32 * 1024;

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
  corsOrigin?: string,
): void {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (corsOrigin) {
    headers['Access-Control-Allow-Origin'] = corsOrigin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers.Vary = 'Origin';
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(body));
}

function resolveCorsOrigin(
  reqOrigin: string | undefined,
  allowedOrigins: string[],
): string | undefined {
  if (!reqOrigin) return undefined;
  if (allowedOrigins.includes(reqOrigin)) {
    return reqOrigin;
  }
  return undefined;
}

function isJsonContentType(contentType: string | undefined): boolean {
  if (!contentType) return false;
  return contentType.toLowerCase().split(';')[0].trim() === 'application/json';
}

function rejectUnsafePostIfNeeded(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigins: string[],
  corsOrigin?: string,
): boolean {
  const reqOrigin = req.headers.origin;
  if (reqOrigin && !allowedOrigins.includes(reqOrigin)) {
    sendJson(
      res,
      403,
      {
        code: 'forbidden_origin',
        message: 'Origin không nằm trong danh sách được phép gọi AI Proxy.',
      },
      undefined,
    );
    return true;
  }

  if (!isJsonContentType(req.headers['content-type'])) {
    sendJson(
      res,
      415,
      {
        code: 'unsupported_media_type',
        message: 'Yêu cầu POST bắt buộc dùng Content-Type: application/json.',
      },
      corsOrigin,
    );
    return true;
  }

  return false;
}

async function readJsonBody(req: IncomingMessage): Promise<
  { ok: true; data: Record<string, unknown> } | { ok: false; status: number; message: string }
> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        resolve({ ok: false, status: 413, message: 'Dữ liệu yêu cầu vượt quá giới hạn 32KB.' });
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({ ok: true, data: {} });
        return;
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          resolve({ ok: false, status: 400, message: 'Body phải là đối tượng JSON.' });
          return;
        }
        resolve({ ok: true, data: parsed as Record<string, unknown> });
      } catch {
        resolve({ ok: false, status: 400, message: 'Body JSON không hợp lệ.' });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, status: 400, message: 'Lỗi đọc dữ liệu yêu cầu.' });
    });
  });
}

function buildSystemPrompt(context: SuggestionRequestContext): string {
  const windowEnd = addDaysToDateKey(context.startDate, 6);
  return [
    'You are a workout planning assistant for Workout Leveling.',
    'Return ONLY a valid JSON object matching this exact schema:',
    '{',
    '  "summary": "short Vietnamese summary string",',
    '  "sessions": [',
    '    {',
    '      "title": "Vietnamese session title (2-60 chars)",',
    '      "scheduledDate": "YYYY-MM-DD",',
    '      "exercises": [',
    '        { "name": "Exercise name (2-60 chars)", "targetValue": 20, "unit": "reps" }',
    '      ]',
    '    }',
    '  ],',
    '  "references": []',
    '}',
    `STRICT SCHEDULE CONTRACT: Return EXACTLY ${context.sessionsPerWeek} sessions, each on a DISTINCT YYYY-MM-DD date within the 7-day window from ${context.startDate} to ${windowEnd} (inclusive).`,
    'Allowed unit values: "reps", "seconds", "minutes", "km", "meters", "sets".',
    'NEVER fabricate URLs. Keep "references" as an empty array [] unless citing verified https:// URLs.',
  ].join('\n');
}

function extractAiJsonContent(upstreamData: unknown): unknown {
  if (!upstreamData || typeof upstreamData !== 'object') {
    return null;
  }
  const obj = upstreamData as {
    choices?: { message?: { content?: unknown } }[];
    sessions?: unknown;
  };
  // Direct JSON response format
  if (Array.isArray(obj.sessions)) {
    return upstreamData;
  }
  // OpenAI-compatible chat/completions format
  const content = obj.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    return null;
  }
  // Strip optional markdown code fences if model wrapped JSON
  const cleaned = content
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

export function createAiProxyServer(config: AiProxyConfig = {}): Server {
  const apiKey = (config.apiKey ?? process.env.AI_API_KEY ?? '').trim();
  const baseUrl = (config.baseUrl ?? process.env.AI_BASE_URL ?? 'https://api.openai.com/v1')
    .trim()
    .replace(/\/$/, '');
  const upstreamUrl = (config.upstreamUrl ?? process.env.AI_UPSTREAM_URL ?? '').trim();
  const model = (config.model ?? process.env.AI_MODEL ?? 'gpt-4o-mini').trim();
  const webSourceUrl = (config.webSourceUrl ?? process.env.WEB_SOURCE_URL ?? '').trim();
  const timeoutMs = config.timeoutMs ?? Number(process.env.AI_TIMEOUT_MS ?? 10000);
  const fetchImpl = config.fetchImpl ?? fetch;

  const envOrigins = process.env.AI_PROXY_CORS_ORIGIN
    ? process.env.AI_PROXY_CORS_ORIGIN.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const allowedOrigins = config.allowedOrigins ?? [...DEFAULT_ALLOWED_ORIGINS, ...envOrigins];

  return createServer(async (req, res) => {
    const corsOrigin = resolveCorsOrigin(req.headers.origin, allowedOrigins);
    const urlPath = (req.url ?? '/').split('?')[0];

    if (req.method === 'OPTIONS') {
      if (corsOrigin) {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': corsOrigin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          Vary: 'Origin',
        });
      } else {
        res.writeHead(204);
      }
      res.end();
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/ai-status') {
      const configured = apiKey.length > 0;
      sendJson(
        res,
        200,
        {
          configured,
          status: configured ? 'ready' : 'not_configured',
          ...(configured ? { model } : {}),
          webSourceProxy: webSourceUrl.length > 0,
          message: configured
            ? `AI Proxy đã cấu hình (${model}). Khóa API chỉ lưu phía máy chủ.`
            : 'Chưa cấu hình AI_API_KEY trên máy chủ proxy. Hệ thống không giả kết quả AI — hãy dùng Nguồn web tham khảo hoặc Lập lịch thủ công.',
        },
        corsOrigin,
      );
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/ai-suggestions') {
      if (rejectUnsafePostIfNeeded(req, res, allowedOrigins, corsOrigin)) {
        return;
      }

      if (!apiKey) {
        sendJson(
          res,
          503,
          {
            status: 'not_configured',
            code: 'not_configured',
            message:
              'Chưa cấu hình AI_API_KEY trên máy chủ proxy (not_configured). Hệ thống không giả kết quả AI — vui lòng dùng Nguồn web tham khảo hoặc Lập lịch thủ công.',
          },
          corsOrigin,
        );
        return;
      }

      const bodyResult = await readJsonBody(req);
      if (!bodyResult.ok) {
        sendJson(res, bodyResult.status, { code: 'invalid_request', message: bodyResult.message }, corsOrigin);
        return;
      }

      // Strictly whitelist sanitized workout parameters ONLY — strips any PII
      const sanitizedContext: SuggestionRequestContext = buildSanitizedSuggestionContext(
        null,
        bodyResult.data as Partial<SuggestionRequestContext>,
      );

      const targetEndpoint = upstreamUrl || `${baseUrl}/chat/completions`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const upstreamRes = await fetchImpl(targetEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.3,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: buildSystemPrompt(sanitizedContext) },
              {
                role: 'user',
                content: JSON.stringify(sanitizedContext),
              },
            ],
          }),
          signal: controller.signal,
        });

        if (upstreamRes.status === 429) {
          sendJson(
            res,
            429,
            {
              code: 'rate_limited',
              message: 'Nhà cung cấp AI đang giới hạn tần suất (HTTP 429). Vui lòng thử lại sau.',
            },
            corsOrigin,
          );
          return;
        }

        if (!upstreamRes.ok) {
          sendJson(
            res,
            502,
            {
              code: 'upstream_error',
              message: `Nhà cung cấp AI trả lỗi dịch vụ (HTTP ${upstreamRes.status}).`,
            },
            corsOrigin,
          );
          return;
        }

        const rawText = await upstreamRes.text();
        if (!rawText.trim()) {
          sendJson(
            res,
            502,
            {
              code: 'empty_response',
              message: 'Nhà cung cấp AI trả về phản hồi rỗng.',
            },
            corsOrigin,
          );
          return;
        }

        let extracted: unknown;
        try {
          const parsedUpstream: unknown = JSON.parse(rawText);
          extracted = extractAiJsonContent(parsedUpstream);
        } catch {
          sendJson(
            res,
            422,
            {
              code: 'invalid_schema',
              message: 'Phản hồi từ AI không phải JSON hợp lệ.',
            },
            corsOrigin,
          );
          return;
        }

        const validated = parseExternalSuggestionPayload(
          extracted,
          'ai_assistant',
          `AI Proxy (${model})`,
          sanitizedContext.startDate,
          undefined,
          {
            sessionsPerWeek: sanitizedContext.sessionsPerWeek,
            startDate: sanitizedContext.startDate,
          },
        );

        if (!validated.ok) {
          sendJson(
            res,
            422,
            {
              code: 'invalid_schema',
              message: `Phản hồi AI không đạt kiểm tra schema Phase 2: ${validated.reason}`,
            },
            corsOrigin,
          );
          return;
        }

        sendJson(
          res,
          200,
          {
            model,
            summary: validated.draft.summary,
            sessions: validated.draft.sessions.map((s) => ({
              title: s.title,
              scheduledDate: s.scheduledDate,
              exercises: s.exercises.map((ex) => ({
                name: ex.name,
                targetValue: Number(ex.targetValue),
                unit: ex.unit,
              })),
            })),
            references: validated.draft.references,
          },
          corsOrigin,
        );
      } catch (err) {
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
        if (isAbort) {
          sendJson(
            res,
            504,
            {
              code: 'timeout',
              message: 'Yêu cầu tới dịch vụ AI quá thời gian chờ (timeout).',
            },
            corsOrigin,
          );
          return;
        }
        sendJson(
          res,
          502,
          {
            code: 'network_error',
            message: 'Không thể kết nối tới dịch vụ AI upstream.',
          },
          corsOrigin,
        );
      } finally {
        clearTimeout(timer);
      }
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/web-suggestions') {
      if (rejectUnsafePostIfNeeded(req, res, allowedOrigins, corsOrigin)) {
        return;
      }

      if (!webSourceUrl) {
        sendJson(
          res,
          404,
          {
            code: 'not_configured',
            message: 'WEB_SOURCE_URL chưa được cấu hình trên proxy; client hãy gọi trực tiếp Wikimedia API.',
          },
          corsOrigin,
        );
        return;
      }

      const bodyResult = await readJsonBody(req);
      if (!bodyResult.ok) {
        sendJson(res, bodyResult.status, { code: 'invalid_request', message: bodyResult.message }, corsOrigin);
        return;
      }

      const sanitizedContext = buildSanitizedSuggestionContext(
        null,
        bodyResult.data as Partial<SuggestionRequestContext>,
      );

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const upstreamRes = await fetchImpl(webSourceUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sanitizedContext),
          signal: controller.signal,
        });

        if (upstreamRes.status === 429) {
          sendJson(res, 429, { code: 'rate_limited', message: 'Nguồn web bị giới hạn (HTTP 429).' }, corsOrigin);
          return;
        }

        if (!upstreamRes.ok) {
          sendJson(
            res,
            502,
            { code: 'upstream_error', message: `Nguồn web trả lỗi HTTP ${upstreamRes.status}.` },
            corsOrigin,
          );
          return;
        }

        const rawText = await upstreamRes.text();
        if (!rawText.trim()) {
          sendJson(res, 502, { code: 'empty_response', message: 'Nguồn web trả phản hồi rỗng.' }, corsOrigin);
          return;
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          sendJson(res, 422, { code: 'invalid_schema', message: 'Nguồn web trả JSON không hợp lệ.' }, corsOrigin);
          return;
        }

        const validated = parseExternalSuggestionPayload(
          parsed,
          'web_reference',
          'Nguồn web tham khảo (Proxy)',
          sanitizedContext.startDate,
        );
        if (!validated.ok) {
          sendJson(res, 422, { code: 'invalid_schema', message: validated.reason }, corsOrigin);
          return;
        }

        sendJson(
          res,
          200,
          {
            summary: validated.draft.summary,
            sessions: validated.draft.sessions.map((s) => ({
              title: s.title,
              scheduledDate: s.scheduledDate,
              exercises: s.exercises.map((ex) => ({
                name: ex.name,
                targetValue: Number(ex.targetValue),
                unit: ex.unit,
              })),
            })),
            references: validated.draft.references,
          },
          corsOrigin,
        );
      } catch (err) {
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
        sendJson(
          res,
          isAbort ? 504 : 502,
          {
            code: isAbort ? 'timeout' : 'network_error',
            message: isAbort
              ? 'Nguồn web phản hồi quá thời gian chờ.'
              : 'Không thể kết nối tới nguồn web upstream.',
          },
          corsOrigin,
        );
      } finally {
        clearTimeout(timer);
      }
      return;
    }

    sendJson(res, 404, { code: 'not_found', message: 'Không tìm thấy endpoint.' }, corsOrigin);
  });
}

// Run standalone when invoked directly (`bun run server/aiProxy.ts`)
const isDirectMain =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('aiProxy.ts') || process.argv[1].endsWith('aiProxy.js'));

if (isDirectMain) {
  const port = Number(process.env.AI_PROXY_PORT ?? 8787);
  const host = process.env.AI_PROXY_HOST ?? '127.0.0.1';
  const server = createAiProxyServer({ port, host });
  server.listen(port, host, () => {
    const hasKey = Boolean((process.env.AI_API_KEY ?? '').trim());
    console.log(
      `[AI Proxy] Listening on http://${host}:${port} | AI configured: ${hasKey ? 'YES' : 'NO (not_configured)'} | WEB_SOURCE_URL: ${process.env.WEB_SOURCE_URL ? 'SET' : 'DIRECT_CLIENT'}`,
    );
  });
}
