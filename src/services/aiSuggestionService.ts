import { parseExternalSuggestionPayload } from '../domain/phase4Engine';
import type {
  AiProxyStatus,
  SuggestionFetchOutcome,
  SuggestionRequestContext,
  SuggestionServiceError,
} from '../domain/phase4Types';

export interface AiSuggestionOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  apiBaseUrl?: string;
}

/**
 * Resolves optional PUBLIC proxy base URL (never an API key).
 * Defaults to '' (same-origin `/api/*`, proxied by Vite dev/preview to local server).
 */
export function resolveAiProxyBaseUrl(): string {
  const metaEnv = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env;
  const raw =
    typeof metaEnv?.VITE_AI_PROXY_BASE_URL === 'string'
      ? metaEnv.VITE_AI_PROXY_BASE_URL.trim()
      : '';
  return raw.replace(/\/$/, '');
}

/**
 * Checks whether the server-side AI proxy is reachable and configured with AI_API_KEY.
 * Never exposes or touches any API key on the client.
 */
export async function fetchAiProxyStatus(
  options: AiSuggestionOptions = {},
): Promise<AiProxyStatus> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 4000;
  const base = (options.apiBaseUrl ?? resolveAiProxyBaseUrl()).replace(/\/$/, '');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(`${base}/api/ai-status`, {
      method: 'GET',
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        reachable: false,
        configured: false,
        status: 'unreachable',
        webSourceProxy: false,
        message:
          'Chưa kết nối máy chủ AI Proxy (chế độ bundle tĩnh / chưa bật server). Bạn vẫn dùng bình thường Nguồn web tham khảo hoặc Lập lịch thủ công.',
      };
    }

    const data = (await response.json()) as {
      configured?: boolean;
      status?: string;
      model?: string;
      webSourceProxy?: boolean;
      message?: string;
    };

    if (data.configured === true) {
      return {
        reachable: true,
        configured: true,
        status: 'ready',
        model: typeof data.model === 'string' ? data.model : undefined,
        webSourceProxy: Boolean(data.webSourceProxy),
        message:
          data.message ??
          `AI Proxy đã sẵn sàng${data.model ? ` (${data.model})` : ''}. Khóa API được giữ an toàn phía máy chủ.`,
      };
    }

    return {
      reachable: true,
      configured: false,
      status: 'not_configured',
      webSourceProxy: Boolean(data.webSourceProxy),
      message:
        data.message ??
        'Máy chủ AI Proxy đang chạy nhưng chưa cấu hình khóa API phía máy chủ. Hệ thống không giả kết quả AI — hãy dùng Nguồn web tham khảo hoặc Lập lịch thủ công.',
    };
  } catch {
    return {
      reachable: false,
      configured: false,
      status: 'unreachable',
      webSourceProxy: false,
      message:
        'Chưa bật máy chủ AI Proxy cục bộ (hoặc chưa cấu hình backend cho bản tĩnh/APK). Luồng Nguồn web tham khảo và Lập lịch thủ công vẫn hoạt động bình thường.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls server-side AI proxy (`POST /api/ai-suggestions`) with strictly sanitized context (NO PII).
 * Never fabricates AI responses when unconfigured; validates every session through Phase 2 schema.
 */
export async function fetchAiSuggestions(
  context: SuggestionRequestContext,
  options: AiSuggestionOptions = {},
): Promise<SuggestionFetchOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 12000;
  const base = (options.apiBaseUrl ?? resolveAiProxyBaseUrl()).replace(/\/$/, '');
  const nowIso = new Date().toISOString();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // Strictly whitelisted zero-PII payload
  const sanitizedPayload: SuggestionRequestContext = {
    goal: context.goal,
    muscleGroups: [...context.muscleGroups],
    equipment: [...context.equipment],
    sessionDurationMinutes: context.sessionDurationMinutes,
    sessionsPerWeek: context.sessionsPerWeek,
    startDate: context.startDate,
  };

  try {
    const response = await fetchImpl(`${base}/api/ai-suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizedPayload),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsedJson: unknown = null;
    if (rawText.trim()) {
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        if (response.ok) {
          return {
            status: 'error',
            error: {
              code: 'invalid_schema',
              httpStatus: response.status,
              retryable: true,
              message: 'Phản hồi AI không phải JSON hợp lệ. Vui lòng thử lại hoặc dùng Nguồn web tham khảo.',
            },
          };
        }
      }
    }

    const errObj =
      parsedJson && typeof parsedJson === 'object'
        ? (parsedJson as { status?: string; code?: string; message?: string; model?: string })
        : {};

    if (response.status === 503 || errObj.status === 'not_configured' || errObj.code === 'not_configured') {
      return {
        status: 'error',
        error: {
          code: 'not_configured',
          httpStatus: response.status,
          retryable: false,
          message:
            errObj.message ??
            'Dịch vụ AI chưa được cấu hình khóa API phía máy chủ (not_configured). Hệ thống không giả kết quả AI — hãy dùng Nguồn web tham khảo hoặc Lập lịch thủ công.',
        },
      };
    }

    if (response.status === 429) {
      return {
        status: 'error',
        error: {
          code: 'rate_limited',
          httpStatus: 429,
          retryable: true,
          message:
            errObj.message ??
            'Dịch vụ AI đang quá tải hoặc giới hạn tần suất (HTTP 429). Vui lòng thử lại sau hoặc dùng Nguồn web tham khảo.',
        },
      };
    }

    if (response.status === 504) {
      return {
        status: 'error',
        error: {
          code: 'timeout',
          httpStatus: 504,
          retryable: true,
          message:
            errObj.message ??
            'Dịch vụ AI phản hồi quá thời gian (HTTP 504). Vui lòng bấm Thử lại hoặc dùng Nguồn web tham khảo.',
        },
      };
    }

    if (!response.ok) {
      const error: SuggestionServiceError = {
        code: response.status === 422 ? 'invalid_schema' : 'upstream_error',
        httpStatus: response.status,
        retryable: true,
        message:
          errObj.message ??
          `Dịch vụ AI gặp lỗi (HTTP ${response.status}). Bạn có thể thử lại, chuyển sang Nguồn web tham khảo hoặc Lập lịch thủ công.`,
      };
      return { status: 'error', error };
    }

    if (!parsedJson) {
      return {
        status: 'error',
        error: {
          code: 'empty_response',
          httpStatus: response.status,
          retryable: true,
          message: 'Dịch vụ AI trả về phản hồi rỗng. Vui lòng thử lại hoặc dùng Nguồn web tham khảo.',
        },
      };
    }

    const providerLabel =
      typeof errObj.model === 'string' && errObj.model.trim()
        ? `AI Proxy (${errObj.model.trim()})`
        : 'AI Proxy (Server-side)';

    const validated = parseExternalSuggestionPayload(
      parsedJson,
      'ai_assistant',
      providerLabel,
      context.startDate,
      nowIso,
      {
        sessionsPerWeek: sanitizedPayload.sessionsPerWeek,
        startDate: sanitizedPayload.startDate,
      },
    );

    if (!validated.ok) {
      return {
        status: 'error',
        error: {
          code: 'invalid_schema',
          httpStatus: response.status,
          retryable: true,
          message: `Phản hồi AI không đạt kiểm tra hợp lệ: ${validated.reason}`,
        },
      };
    }

    return { status: 'ok', draft: validated.draft };
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    if (isAbort) {
      return {
        status: 'error',
        error: {
          code: 'timeout',
          retryable: true,
          message: 'Yêu cầu gợi ý AI quá thời gian chờ. Bạn có thể bấm Thử lại hoặc dùng Nguồn web tham khảo.',
        },
      };
    }
    return {
      status: 'error',
      error: {
        code: 'network_error',
        retryable: true,
        message:
          'Không thể kết nối máy chủ AI Proxy (mất mạng hoặc proxy chưa chạy). Dữ liệu của bạn vẫn được giữ nguyên — hãy dùng Nguồn web tham khảo hoặc Lập lịch thủ công.',
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
