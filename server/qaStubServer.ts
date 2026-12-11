import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { addDaysToDateKey, formatLocalDateKey } from '../src/domain/dateUtils';
import { buildWeeklyDayOffsets } from '../src/domain/phase4Engine';
import type { SuggestionRequestContext } from '../src/domain/phase4Types';

export type QaStubMode =
  | 'success'
  | 'error_500'
  | 'error_429'
  | 'timeout'
  | 'empty'
  | 'invalid_json'
  | 'invalid_schema'
  | 'contract_mismatch'
  | 'bad_links';

export interface QaStubServerOptions {
  initialMode?: QaStubMode;
  timeoutDelayMs?: number;
}

export interface QaStubHandle {
  server: Server;
  setMode: (mode: QaStubMode) => void;
  getMode: () => QaStubMode;
  getLastReceivedBody: () => string | null;
  getLastAuthHeader: () => string | null;
}

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(''));
  });
}

function buildDeterministicAiPayload(context: Partial<SuggestionRequestContext>, includeBadLinks = false) {
  const startDate = context.startDate ?? formatLocalDateKey();
  const goal = context.goal ?? 'hybrid';
  const equipment = context.equipment ?? ['none'];
  const sessionsPerWeek =
    typeof context.sessionsPerWeek === 'number' && Number.isFinite(context.sessionsPerWeek)
      ? Math.min(7, Math.max(1, Math.round(context.sessionsPerWeek)))
      : 2;
  const usesWeights = equipment.some((e) => e === 'dumbbells' || e === 'barbell' || e === 'kettlebell');
  const dayOffsets = buildWeeklyDayOffsets(sessionsPerWeek);

  const sessions = dayOffsets.map((offset, idx) => {
    const scheduledDate = addDaysToDateKey(startDate, offset);
    if (goal === 'endurance' || goal === 'fat_loss') {
      return idx % 2 === 0
        ? {
            title: `AI Buổi ${idx + 1}: Cardio & Bền bỉ`,
            scheduledDate,
            exercises: [
              { name: 'Chạy bộ bền nhịp ổn định', targetValue: 3.5, unit: 'km' },
              { name: 'Plank giữ thẳng thân', targetValue: 75, unit: 'seconds' },
            ],
          }
        : {
            title: `AI Buổi ${idx + 1}: Toàn thân đốt năng lượng`,
            scheduledDate,
            exercises: [
              { name: 'Burpee nhịp đều', targetValue: 25, unit: 'reps' },
              { name: 'Squat trọng lượng cơ thể', targetValue: 45, unit: 'reps' },
            ],
          };
    }

    return {
      title: usesWeights
        ? `AI Buổi ${idx + 1}: Sức mạnh với tạ`
        : `AI Buổi ${idx + 1}: Sức mạnh Bodyweight`,
      scheduledDate,
      exercises: usesWeights
        ? [
            { name: 'Đẩy ngực với tạ đơn', targetValue: 36, unit: 'reps' },
            { name: 'Goblet Squat tạ đơn', targetValue: 30, unit: 'reps' },
          ]
        : [
            { name: 'Hít đất chuẩn kỹ thuật', targetValue: 30, unit: 'reps' },
            { name: 'Plank giữ thẳng thân', targetValue: 60, unit: 'seconds' },
          ],
    };
  });

  return {
    summary: `Gợi ý AI xác định cho mục tiêu ${goal} (${sessions.length} buổi).`,
    sessions,
    references: includeBadLinks
      ? [
          {
            title: 'Malicious JS Link',
            url: 'javascript:alert(1)',
            snippet: 'Should be blocked',
          },
          {
            title: 'Insecure HTTP Link',
            url: 'http://example.com/workout',
            snippet: 'Should be blocked',
          },
          {
            title: 'Strength training — Wikipedia',
            url: 'https://en.wikipedia.org/wiki/Strength_training',
            snippet: 'Verified HTTPS reference link.',
          },
        ]
      : [],
  };
}

/**
 * Deterministic local HTTP stub server for QA & integration tests.
 * Supports modes: success, error_500, error_429, timeout, empty, invalid_json, invalid_schema, bad_links.
 */
export function createQaStubServer(options: QaStubServerOptions = {}): QaStubHandle {
  let currentMode: QaStubMode = options.initialMode ?? ((process.env.STUB_MODE as QaStubMode) || 'success');
  const timeoutDelayMs = options.timeoutDelayMs ?? Number(process.env.STUB_TIMEOUT_MS ?? 15000);
  let lastReceivedBody: string | null = null;
  let lastAuthHeader: string | null = null;

  const sendModeResponse = async (
    req: IncomingMessage,
    res: ServerResponse,
    isOpenAiFormat: boolean,
  ) => {
    const rawBody = await readRawBody(req);
    lastReceivedBody = rawBody;
    lastAuthHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : null;

    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const mode = (reqUrl.searchParams.get('mode') as QaStubMode | null) ?? currentMode;

    if (mode === 'error_500') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Simulated 500 Internal Server Error' }));
      return;
    }

    if (mode === 'error_429') {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Simulated 429 Rate Limit' }));
      return;
    }

    if (mode === 'timeout') {
      await new Promise((resolve) => setTimeout(resolve, timeoutDelayMs));
      if (!res.writableEnded) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ delayed: true }));
      }
      return;
    }

    if (mode === 'empty') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('');
      return;
    }

    if (mode === 'invalid_json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{broken-json');
      return;
    }

    let context: Partial<SuggestionRequestContext> = {};
    try {
      const parsed = JSON.parse(rawBody) as {
        messages?: { role?: string; content?: string }[];
      } & Partial<SuggestionRequestContext>;
      if (Array.isArray(parsed.messages)) {
        const userMsg = parsed.messages.find((m) => m.role === 'user');
        if (userMsg?.content) {
          context = JSON.parse(userMsg.content) as Partial<SuggestionRequestContext>;
        }
      } else {
        context = parsed;
      }
    } catch {
      context = {};
    }

    if (mode === 'invalid_schema') {
      const badPayload = {
        summary: 'Invalid schema test',
        sessions: [
          {
            title: 'X', // Too short (< 2 chars)
            scheduledDate: 'invalid-date',
            exercises: [{ name: 'Bad', targetValue: -10, unit: 'unknown_unit' }],
          },
        ],
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify(
          isOpenAiFormat
            ? { choices: [{ message: { content: JSON.stringify(badPayload) } }] }
            : badPayload,
        ),
      );
      return;
    }

    if (mode === 'contract_mismatch') {
      const startDate = context.startDate ?? formatLocalDateKey();
      const overflowPayload = {
        summary: 'Contract mismatch test (date overflows 7-day window)',
        sessions: [
          {
            title: 'AI Buổi tràn tuần',
            scheduledDate: addDaysToDateKey(startDate, 10),
            exercises: [{ name: 'Hít đất', targetValue: 20, unit: 'reps' }],
          },
        ],
        references: [],
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify(
          isOpenAiFormat
            ? { choices: [{ message: { content: JSON.stringify(overflowPayload) } }] }
            : overflowPayload,
        ),
      );
      return;
    }

    const payload = buildDeterministicAiPayload(context, mode === 'bad_links' || !isOpenAiFormat);
    if (!isOpenAiFormat && payload.references.length === 0) {
      payload.references = [
        {
          title: 'Hít đất — Wikipedia',
          url: 'https://vi.wikipedia.org/wiki/H%C3%ADt_%C4%91%E1%BA%A5t',
          snippet: 'Bài tập bodyweight phổ biến phát triển ngực, vai và tay sau.',
        },
      ];
    }

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify(
        isOpenAiFormat
          ? { choices: [{ message: { content: JSON.stringify(payload) } }] }
          : payload,
      ),
    );
  };

  const server = createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (req.method === 'POST' && reqUrl.pathname === '/__control') {
      const body = await readRawBody(req);
      try {
        const parsed = JSON.parse(body) as { mode?: QaStubMode };
        if (parsed.mode) {
          currentMode = parsed.mode;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ mode: currentMode }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid control JSON' }));
      }
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/__last-request') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ body: lastReceivedBody, hasAuth: Boolean(lastAuthHeader) }));
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/v1/chat/completions') {
      await sendModeResponse(req, res, true);
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/web') {
      await sendModeResponse(req, res, false);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Stub endpoint not found' }));
  });

  return {
    server,
    setMode: (mode: QaStubMode) => {
      currentMode = mode;
    },
    getMode: () => currentMode,
    getLastReceivedBody: () => lastReceivedBody,
    getLastAuthHeader: () => lastAuthHeader,
  };
}

const isDirectMain =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('qaStubServer.ts') || process.argv[1].endsWith('qaStubServer.js'));

if (isDirectMain) {
  const port = Number(process.env.STUB_PORT ?? 8799);
  const host = process.env.STUB_HOST ?? '127.0.0.1';
  const handle = createQaStubServer();
  handle.server.listen(port, host, () => {
    console.log(
      `[QA Stub Server] Listening on http://${host}:${port} | mode: ${handle.getMode()} | endpoints: POST /v1/chat/completions, POST /web, POST /__control, GET /__last-request`,
    );
  });
}
