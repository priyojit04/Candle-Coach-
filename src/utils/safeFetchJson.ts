export class ApiResponseError extends Error {
  status: number;
  isHtml: boolean;

  constructor(message: string, status: number, isHtml = false) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = status;
    this.isHtml = isHtml;
  }
}

function isHtmlPayload(contentType: string | null, rawText: string): boolean {
  if (contentType && contentType.toLowerCase().includes('text/html')) {
    return true;
  }
  const trimmed = rawText.trimStart().toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<');
}

function buildRequestInit(
  createInit?: () => RequestInit,
  staticInit?: RequestInit
): RequestInit | undefined {
  return createInit ? createInit() : staticInit;
}

export async function safeFetchJson<T>(
  url: string,
  options?: {
    init?: RequestInit;
    createInit?: () => RequestInit;
    fallbackError?: string;
    retryOnHtml?: boolean;
  }
): Promise<T> {
  const maxAttempts = options?.retryOnHtml === false ? 1 : 2;
  const fallbackError = options?.fallbackError ?? 'Request failed. Please try again.';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const reqInit = buildRequestInit(options?.createInit, options?.init);
    const response = await fetch(url, reqInit);
    const contentType = response.headers.get('content-type');
    const rawText = await response.text();

    if (isHtmlPayload(contentType, rawText)) {
      if (attempt < maxAttempts && !reqInit?.signal?.aborted) {
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
        continue;
      }
      throw new ApiResponseError(
        'The app server just refreshed or your preview session timed out. Please reload the page and try again.',
        response.status || 503,
        true
      );
    }

    let parsed: unknown = null;
    if (rawText.trim()) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new ApiResponseError(
          response.ok ? 'Received an unreadable response from the server.' : fallbackError,
          response.status
        );
      }
    }

    if (!response.ok) {
      const serverMsg =
        typeof parsed === 'object' &&
        parsed !== null &&
        'error' in parsed &&
        typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : fallbackError;
      throw new ApiResponseError(serverMsg, response.status);
    }

    if (parsed === null) {
      throw new ApiResponseError('Received an empty response from the server.', response.status);
    }

    return parsed as T;
  }

  throw new ApiResponseError(fallbackError, 500);
}
