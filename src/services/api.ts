import type {
  ConfidenceLevel,
  DatasetInsights,
  FeedbackAnalysis,
  FeedbackRecord,
  Sentiment,
  Urgency,
} from '../types/feedback';

export const MAX_RECORDS_PER_BATCH = 10;
const BATCH_TIMEOUT_MS = 35_000;
const SYNTHESIS_TIMEOUT_MS = 50_000;
const MAX_CLIENT_RETRIES = 2;

export interface BatchAnalysisResult {
  id: string;
  sentiment: Sentiment;
  category: string;
  themes: string[];
  painPoints: string[];
  featureRequests: string[];
  urgency: Urgency;
  summary: string;
}

export interface FailedBatch {
  batchIndex: number;
  totalBatches: number;
  recordIds: string[];
  error: string;
}

export interface BatchAnalysisSummary {
  results: Map<string, FeedbackAnalysis>;
  failedBatches: FailedBatch[];
  succeededBatches: number;
  totalBatches: number;
}

export interface CopilotChatResponse {
  answer: string;
  confidence: ConfidenceLevel;
  citationIds: string[];
  followUps: string[];
}

export interface HealthResponse {
  ok: boolean;
  model?: string;
  maxBatchSize?: number;
  geminiConfigured: boolean;
}

class ApiError extends Error {
  status: number;
  retryable: boolean;

  constructor(message: string, status: number, retryable: boolean) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryable = retryable;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function friendlyStatusMessage(status: number): string {
  if (status === 504) {
    return 'The analysis request timed out (504). Please retry—FeedbackIQ processes up to 10 records per batch and keeps completed results.';
  }
  if (status === 503) {
    return 'Gemini is temporarily busy (503). Please retry in a few seconds.';
  }
  if (status === 429) {
    return 'Rate limit or quota reached (429). Please wait a moment before retrying.';
  }
  return `Request failed with status ${status}.`;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  options: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timer);
      throw new ApiError('Request cancelled.', 499, false);
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const rawText = await response.text();
    let payload: ({ error?: string; retryable?: boolean } & Partial<T>) | null = null;
    try {
      payload = rawText
        ? (JSON.parse(rawText) as { error?: string; retryable?: boolean } & Partial<T>)
        : {};
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const serverMsg = payload?.error?.trim();
      const message = serverMsg || friendlyStatusMessage(response.status);
      const retryable =
        typeof payload?.retryable === 'boolean'
          ? payload.retryable
          : response.status === 429 ||
            response.status === 502 ||
            response.status === 503 ||
            response.status === 504;
      throw new ApiError(message, response.status, retryable);
    }

    if (!payload) {
      throw new ApiError('Server returned an unexpected non-JSON response.', 502, true);
    }

    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) {
      throw new ApiError(
        'The server took too long to respond for this batch. Please retry.',
        504,
        true
      );
    }
    if (externalSignal?.aborted) {
      throw new ApiError('Request cancelled.', 499, false);
    }
    throw new ApiError(
      error instanceof Error ? `Network error: ${error.message}` : 'Network error calling server.',
      0,
      true
    );
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function postWithRetry<T>(
  url: string,
  body: unknown,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_CLIENT_RETRIES; attempt += 1) {
    try {
      return await fetchJsonWithTimeout<T>(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        timeoutMs,
        externalSignal
      );
    } catch (error) {
      lastError = error;
      const shouldRetry =
        attempt < MAX_CLIENT_RETRIES &&
        error instanceof ApiError &&
        error.retryable &&
        !externalSignal?.aborted;

      if (!shouldRetry) throw error;
      await sleep(800 * attempt);
    }
  }

  throw lastError;
}

export async function checkServerHealth(): Promise<HealthResponse> {
  return fetchJsonWithTimeout<HealthResponse>('/api/health', { method: 'GET' }, 10_000);
}

/**
 * Analyzes feedback records sequentially in batches of at most 10 records.
 * Retries transient errors per batch and preserves partial results if any batch fails.
 */
export async function analyzeFeedbackRecords(
  records: FeedbackRecord[],
  onProgress?: (progress: {
    completed: number;
    total: number;
    batchIndex: number;
    totalBatches: number;
    batchResults: BatchAnalysisResult[];
  }) => void,
  signal?: AbortSignal
): Promise<BatchAnalysisSummary> {
  const results = new Map<string, FeedbackAnalysis>();
  const failedBatches: FailedBatch[] = [];
  const totalBatches = Math.max(1, Math.ceil(records.length / MAX_RECORDS_PER_BATCH));
  let succeededBatches = 0;
  const analyzedAt = new Date().toISOString();

  for (let i = 0; i < records.length; i += MAX_RECORDS_PER_BATCH) {
    if (signal?.aborted) break;

    const batchIndex = Math.floor(i / MAX_RECORDS_PER_BATCH) + 1;
    const chunk = records.slice(i, i + MAX_RECORDS_PER_BATCH);

    try {
      const data = await postWithRetry<{ analyses: BatchAnalysisResult[] }>(
        '/api/analyze/batch',
        {
          records: chunk.map((r) => ({
            id: r.id,
            text: r.text.slice(0, 1500),
            source: r.source,
            date: r.date,
            rating: r.rating,
            customer: r.customer,
          })),
        },
        BATCH_TIMEOUT_MS,
        signal
      );

      succeededBatches += 1;
      for (const item of data.analyses) {
        results.set(item.id, {
          sentiment: item.sentiment,
          category: item.category,
          themes: item.themes,
          painPoints: item.painPoints,
          featureRequests: item.featureRequests,
          urgency: item.urgency,
          summary: item.summary,
          analyzedAt,
        });
      }

      onProgress?.({
        completed: results.size,
        total: records.length,
        batchIndex,
        totalBatches,
        batchResults: data.analyses,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to analyze this batch.';
      failedBatches.push({
        batchIndex,
        totalBatches,
        recordIds: chunk.map((r) => r.id),
        error: message,
      });

      // Immediately stop on non-retryable auth/config errors (e.g. missing/invalid API key)
      if (error instanceof ApiError && !error.retryable && error.status !== 0) {
        const remainingIds = records.slice(i + MAX_RECORDS_PER_BATCH).map((r) => r.id);
        if (remainingIds.length > 0) {
          failedBatches.push({
            batchIndex: batchIndex + 1,
            totalBatches,
            recordIds: remainingIds,
            error: message,
          });
        }
        break;
      }

      onProgress?.({
        completed: results.size,
        total: records.length,
        batchIndex,
        totalBatches,
        batchResults: [],
      });
    }
  }

  return { results, failedBatches, succeededBatches, totalBatches };
}

export async function generateDatasetInsights(
  records: FeedbackRecord[],
  signal?: AbortSignal
): Promise<DatasetInsights> {
  const payloadRecords = records.slice(0, 250).map((r) => ({
    id: r.id,
    text: r.text.slice(0, 1200),
    source: r.source,
    date: r.date,
    rating: r.rating,
    sentiment: r.analysis?.sentiment,
    category: r.analysis?.category,
    themes: r.analysis?.themes,
    painPoints: r.analysis?.painPoints,
    featureRequests: r.analysis?.featureRequests,
    urgency: r.analysis?.urgency,
    summary: r.analysis?.summary,
  }));

  const data = await postWithRetry<{ insights: DatasetInsights }>(
    '/api/analyze/insights',
    { records: payloadRecords },
    SYNTHESIS_TIMEOUT_MS,
    signal
  );

  return data.insights;
}

export async function askCopilot(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  records: FeedbackRecord[];
  signal?: AbortSignal;
}): Promise<CopilotChatResponse> {
  const payloadRecords = params.records.slice(0, 250).map((r) => ({
    id: r.id,
    text: r.text.slice(0, 1200),
    source: r.source,
    date: r.date,
    rating: r.rating,
    sentiment: r.analysis?.sentiment,
    category: r.analysis?.category,
    urgency: r.analysis?.urgency,
  }));

  return postWithRetry<CopilotChatResponse>(
    '/api/copilot/chat',
    {
      question: params.question,
      history: params.history.slice(-10),
      records: payloadRecords,
    },
    SYNTHESIS_TIMEOUT_MS,
    params.signal
  );
}
