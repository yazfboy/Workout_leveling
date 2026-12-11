import {
  buildWebReferenceSuggestionDraft,
  deriveWebReferenceQueries,
  parseExternalSuggestionPayload,
  sanitizeSnippetText,
  sanitizeWebReferences,
} from '../domain/phase4Engine';
import type {
  SuggestionFetchOutcome,
  SuggestionRequestContext,
  SuggestionServiceError,
  WebReferenceCitation,
} from '../domain/phase4Types';

export interface WebSuggestionOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  viApiBaseUrl?: string;
  enApiBaseUrl?: string;
  useProxy?: boolean;
  apiBaseUrl?: string;
}

interface WikimediaSearchHit {
  title?: unknown;
  pageid?: unknown;
  snippet?: unknown;
}

interface WikimediaSearchResponse {
  query?: {
    search?: unknown;
  };
}

const DEFAULT_VI_WIKI_API = 'https://vi.wikipedia.org/w/api.php';
const DEFAULT_EN_WIKI_API = 'https://en.wikipedia.org/w/api.php';

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<
  | { ok: true; status: number; data: unknown }
  | { ok: false; error: SuggestionServiceError }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });

    if (response.status === 429) {
      return {
        ok: false,
        error: {
          code: 'rate_limited',
          httpStatus: 429,
          retryable: true,
          message: 'Nguồn tra cứu web đang giới hạn tần suất (HTTP 429). Vui lòng thử lại sau giây lát.',
        },
      };
    }

    if (response.status === 504) {
      return {
        ok: false,
        error: {
          code: 'timeout',
          httpStatus: 504,
          retryable: true,
          message: 'Nguồn tra cứu web phản hồi quá thời gian cho phép (HTTP 504). Vui lòng thử lại.',
        },
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: {
          code: 'upstream_error',
          httpStatus: response.status,
          retryable: true,
          message: `Nguồn tra cứu web gặp lỗi dịch vụ (HTTP ${response.status}). Bạn có thể thử lại hoặc chuyển sang lập lịch thủ công.`,
        },
      };
    }

    const text = await response.text();
    if (!text.trim()) {
      return {
        ok: false,
        error: {
          code: 'empty_response',
          httpStatus: response.status,
          retryable: true,
          message: 'Nguồn tra cứu web trả về phản hồi rỗng. Vui lòng thử lại hoặc lập lịch thủ công.',
        },
      };
    }

    try {
      const data: unknown = JSON.parse(text);
      return { ok: true, status: response.status, data };
    } catch {
      return {
        ok: false,
        error: {
          code: 'invalid_schema',
          httpStatus: response.status,
          retryable: true,
          message: 'Phản hồi từ nguồn web không đúng định dạng JSON hợp lệ. Vui lòng thử lại.',
        },
      };
    }
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    if (isAbort) {
      return {
        ok: false,
        error: {
          code: 'timeout',
          retryable: true,
          message: 'Tra cứu nguồn web quá thời gian chờ. Kiểm tra kết nối rồi bấm Thử lại.',
        },
      };
    }
    return {
      ok: false,
      error: {
        code: 'network_error',
        retryable: true,
        message:
          'Không thể kết nối tới nguồn web tham khảo (mất mạng hoặc bị chặn). Dữ liệu của bạn vẫn được giữ nguyên — hãy thử lại hoặc lập lịch thủ công.',
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseWikimediaHits(
  data: unknown,
  wikiOrigin: string,
  fetchedAt: string,
): { validSchema: boolean; citations: WebReferenceCitation[] } {
  if (!data || typeof data !== 'object') {
    return { validSchema: false, citations: [] };
  }
  const candidate = data as WikimediaSearchResponse;
  if (!candidate.query || !Array.isArray(candidate.query.search)) {
    return { validSchema: false, citations: [] };
  }

  const rawCitations = candidate.query.search
    .filter((hit): hit is WikimediaSearchHit => Boolean(hit && typeof hit === 'object'))
    .map((hit) => {
      const title = typeof hit.title === 'string' ? hit.title.trim() : '';
      const encodedTitle = encodeURIComponent(title.replace(/ /g, '_'));
      const url = title ? `${wikiOrigin}/wiki/${encodedTitle}` : '';
      return {
        title,
        url,
        snippet: sanitizeSnippetText(hit.snippet ?? ''),
        fetchedAt,
      };
    });

  return {
    validSchema: true,
    citations: sanitizeWebReferences(rawCitations, fetchedAt),
  };
}

async function queryWikimediaSingle(
  apiBaseUrl: string,
  wikiOrigin: string,
  query: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  fetchedAt: string,
): Promise<
  | { ok: true; citations: WebReferenceCitation[] }
  | { ok: false; error: SuggestionServiceError }
> {
  const url = `${apiBaseUrl}?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=2&utf8=1&format=json&origin=*`;
  const result = await fetchJsonWithTimeout(url, { method: 'GET' }, fetchImpl, timeoutMs);
  if (!result.ok) {
    return result;
  }

  const parsed = parseWikimediaHits(result.data, wikiOrigin, fetchedAt);
  if (!parsed.validSchema) {
    return {
      ok: false,
      error: {
        code: 'invalid_schema',
        retryable: true,
        message: 'Cấu trúc dữ liệu từ nguồn web không hợp lệ. Vui lòng thử lại.',
      },
    };
  }

  return { ok: true, citations: parsed.citations };
}

/**
 * Fetches real, verified web reference citations (NO API key required) using Wikimedia API
 * directly from browser/Capacitor WebView, or via local proxy when `useProxy` is enabled.
 * Strictly sends ZERO PII — only exercise/goal keywords or sanitized context.
 */
export async function fetchWebReferenceSuggestions(
  context: SuggestionRequestContext,
  options: WebSuggestionOptions = {},
): Promise<SuggestionFetchOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 9000;
  const nowIso = new Date().toISOString();

  // Optional proxy path (used when local server overrides WEB_SOURCE_URL for QA stub testing)
  if (options.useProxy) {
    const base = (options.apiBaseUrl ?? '').replace(/\/$/, '');
    const proxyRes = await fetchJsonWithTimeout(
      `${base}/api/web-suggestions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: context.goal,
          muscleGroups: context.muscleGroups,
          equipment: context.equipment,
          sessionDurationMinutes: context.sessionDurationMinutes,
          sessionsPerWeek: context.sessionsPerWeek,
          startDate: context.startDate,
        }),
      },
      fetchImpl,
      timeoutMs,
    );

    if (!proxyRes.ok) {
      return { status: 'error', error: proxyRes.error };
    }

    const parsed = parseExternalSuggestionPayload(
      proxyRes.data,
      'web_reference',
      'Nguồn web tham khảo (Proxy)',
      context.startDate,
      nowIso,
    );
    if (!parsed.ok) {
      return {
        status: 'error',
        error: {
          code: 'invalid_schema',
          retryable: true,
          message: `Nguồn web trả về dữ liệu không hợp lệ: ${parsed.reason}`,
        },
      };
    }

    if (parsed.draft.references.length === 0) {
      return {
        status: 'error',
        error: {
          code: 'empty_response',
          retryable: true,
          message: 'Nguồn web không trả về liên kết https:// hợp lệ nào. Vui lòng thử lại.',
        },
      };
    }

    return { status: 'ok', draft: parsed.draft };
  }

  // Direct browser / Capacitor WebView path: Wikimedia API with origin=* (CORS-enabled, no key)
  const viApi = options.viApiBaseUrl ?? DEFAULT_VI_WIKI_API;
  const enApi = options.enApiBaseUrl ?? DEFAULT_EN_WIKI_API;
  const { viQueries, enQueries } = deriveWebReferenceQueries(context);

  const collected: WebReferenceCitation[] = [];
  let lastError: SuggestionServiceError | null = null;
  let hadValidResponse = false;

  for (let i = 0; i < viQueries.length; i += 1) {
    const viResult = await queryWikimediaSingle(
      viApi,
      'https://vi.wikipedia.org',
      viQueries[i],
      fetchImpl,
      timeoutMs,
      nowIso,
    );

    if (viResult.ok) {
      hadValidResponse = true;
      collected.push(...viResult.citations);
    } else {
      lastError = viResult.error;
      // Fail fast on network/timeout/rate-limit so user isn't kept waiting across retries
      if (
        viResult.error.code === 'network_error' ||
        viResult.error.code === 'timeout' ||
        viResult.error.code === 'rate_limited'
      ) {
        return { status: 'error', error: viResult.error };
      }
    }

    // Fallback to en.wikipedia.org if vi query returned 0 citations
    if ((!viResult.ok || viResult.citations.length === 0) && enQueries[i]) {
      const enResult = await queryWikimediaSingle(
        enApi,
        'https://en.wikipedia.org',
        enQueries[i],
        fetchImpl,
        timeoutMs,
        nowIso,
      );
      if (enResult.ok) {
        hadValidResponse = true;
        collected.push(...enResult.citations);
      } else if (!lastError) {
        lastError = enResult.error;
      }
    }
  }

  const dedupedRefs = sanitizeWebReferences(collected, nowIso).slice(0, 5);
  if (dedupedRefs.length === 0) {
    if (!hadValidResponse && lastError) {
      return { status: 'error', error: lastError };
    }
    return {
      status: 'error',
      error: {
        code: 'empty_response',
        retryable: true,
        message:
          'Không tìm thấy bài viết tham khảo phù hợp từ nguồn web. Bạn có thể bấm Thử lại hoặc chuyển sang lập lịch thủ công.',
      },
    };
  }

  const draft = buildWebReferenceSuggestionDraft(
    context,
    dedupedRefs,
    'Wikimedia API (vi.wikipedia.org / en.wikipedia.org)',
    nowIso,
  );

  return { status: 'ok', draft };
}
