import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const MAX_BATCH_SIZE = 10;
const GEMINI_TIMEOUT_MS = 22_000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets and try again.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: GEMINI_TIMEOUT_MS,
    },
  });
}

function isRetryableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const status =
    (error as { statusCode?: number; status?: number }).statusCode ??
    (error as { status?: number }).status;
  const msg = error instanceof Error ? error.message : String(error);
  if (status === 429 || status === 502 || status === 503 || status === 504) return true;
  if (/timed? ?out|timeout|aborted|RESOURCE_EXHAUSTED|high demand|UNAVAILABLE|ECONNRESET|ETIMEDOUT/i.test(msg)) {
    return true;
  }
  return false;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  request: {
    model: string;
    system_instruction?: string;
    input: string;
    generation_config?: { thinking_level?: 'minimal' | 'low' | 'medium' | 'high' };
    store?: boolean;
    response_format?: {
      type: 'text';
      mime_type: 'application/json';
      schema: Record<string, unknown>;
    };
  },
  label: string
): Promise<{ output_text?: string }> {
  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const startedAt = Date.now();
    try {
      const response = await ai.interactions.create({ ...request, stream: false });
      const elapsed = Date.now() - startedAt;
      console.log(
        `[FeedbackIQ] ${label} model=${request.model} attempt=${attempt} status=ok durationMs=${elapsed}`
      );
      return response as { output_text?: string };
    } catch (error) {
      lastError = error;
      const elapsed = Date.now() - startedAt;
      const msg = error instanceof Error ? error.message : String(error);
      console.error(
        `[FeedbackIQ] ${label} model=${request.model} attempt=${attempt} status=error durationMs=${elapsed} message=${msg.slice(0, 220)}`
      );

      if (attempt < maxAttempts && isRetryableError(error) && elapsed < 12_000) {
        await sleep(600 * attempt);
        continue;
      }
      throw error;
    }
  }

  throw lastError;
}

function formatGeminiError(error: unknown): { status: number; message: string; retryable: boolean } {
  if (error && typeof error === 'object') {
    const statusCode =
      (error as { statusCode?: number; status?: number }).statusCode ??
      (error as { status?: number }).status;
    const rawMsg = error instanceof Error ? error.message : String(error);

    if (statusCode === 503 && rawMsg.includes('GEMINI_API_KEY')) {
      return { status: 503, message: rawMsg, retryable: false };
    }
    if (/timed? ?out|timeout|TimeoutError|aborted/i.test(rawMsg)) {
      return {
        status: 504,
        message: 'Gemini took too long to respond for this batch. Please retry.',
        retryable: true,
      };
    }
    if (/API_KEY_INVALID|invalid api key/i.test(rawMsg) || statusCode === 401) {
      return {
        status: 400,
        message: 'The Gemini API key appears invalid. Please check your key in Settings > Secrets.',
        retryable: false,
      };
    }
    if (/PERMISSION_DENIED/i.test(rawMsg) || statusCode === 403) {
      return {
        status: 403,
        message: 'Permission denied by the Gemini API. Verify your API key configuration in Settings > Secrets.',
        retryable: false,
      };
    }
    if (/RESOURCE_EXHAUSTED|quota|429/i.test(rawMsg) || statusCode === 429) {
      return {
        status: 429,
        message: 'Gemini API rate limit or quota reached. Please wait a moment and try again, or upgrade your API key tier in Settings > Secrets.',
        retryable: true,
      };
    }
    if (/UNAVAILABLE|high demand/i.test(rawMsg) || statusCode === 503) {
      return {
        status: 503,
        message: 'Gemini is temporarily experiencing high demand. Please retry in a few seconds.',
        retryable: true,
      };
    }
    if (/NOT_FOUND/i.test(rawMsg) || statusCode === 404) {
      return {
        status: 404,
        message: `Configured model (${PRIMARY_MODEL}) was not found or is temporarily unavailable.`,
        retryable: false,
      };
    }
    return {
      status: statusCode && statusCode >= 400 && statusCode < 600 ? statusCode : 500,
      message: `Gemini analysis failed: ${rawMsg.slice(0, 300)}`,
      retryable: isRetryableError(error),
    };
  }
  return {
    status: 500,
    message: 'Unexpected server error while calling Gemini.',
    retryable: true,
  };
}

function parseJsonResponse<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

const RecordInputSchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().min(1).max(4000),
  source: z.string().max(120).optional(),
  date: z.string().max(64).optional(),
  rating: z.number().min(0).max(10).nullable().optional(),
  customer: z.string().max(160).optional(),
});

const AnalyzeBatchSchema = z.object({
  records: z.array(RecordInputSchema).min(1).max(MAX_BATCH_SIZE),
});

const AnalyzedRecordSummarySchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().min(1).max(2000),
  source: z.string().max(120),
  date: z.string().max(64),
  rating: z.number().nullable().optional(),
  sentiment: z.enum(['positive', 'neutral', 'negative']).optional(),
  category: z.string().max(120).optional(),
  themes: z.array(z.string().max(120)).optional(),
  painPoints: z.array(z.string().max(240)).optional(),
  featureRequests: z.array(z.string().max(240)).optional(),
  urgency: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  summary: z.string().max(400).optional(),
});

const InsightsRequestSchema = z.object({
  records: z.array(AnalyzedRecordSummarySchema).min(1).max(250),
});

const CopilotRequestSchema = z.object({
  question: z.string().min(2).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(3000),
      })
    )
    .max(12)
    .optional(),
  records: z.array(AnalyzedRecordSummarySchema).max(250),
});

function sanitizeIds(ids: unknown, validIds: Set<string>): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

// Simple in-memory health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    model: PRIMARY_MODEL,
    maxBatchSize: MAX_BATCH_SIZE,
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() !== '' &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
  });
});

// 1. Structured batch analysis endpoint (max 10 records per batch)
app.post('/api/analyze/batch', async (req, res) => {
  const parsed = AnalyzeBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: `Invalid feedback batch payload. Send between 1 and ${MAX_BATCH_SIZE} records per batch.`,
      details: parsed.error.issues.slice(0, 5),
    });
    return;
  }

  try {
    const ai = getGeminiClient();
    const { records } = parsed.data;
    const validIds = new Set(records.map((r) => r.id));

    const compactRecords = records.map((r) => ({
      id: r.id,
      source: r.source ?? 'Unknown',
      date: r.date ?? '',
      rating: r.rating ?? null,
      text: r.text.slice(0, 1500),
    }));

    const prompt = [
      'Analyze each customer feedback record below and return structured JSON classifying every single record.',
      'Rules:',
      '- Preserve the exact `id` string for each record.',
      '- `sentiment`: strictly "positive", "neutral", or "negative" based on the actual text (consider rating as context, not override).',
      '- `category`: concise product topic (2-3 words max, e.g. "Billing & Pricing", "Mobile Performance", "Onboarding & UX", "Exports & Reporting", "Integrations & API", "Search & Filtering", "Notifications", "Authentication & Security", "Customer Support", "Collaboration", "Data Reliability", "Analytics"). Reuse consistent category names across similar records.',
      '- `themes`: 1 to 3 concise recurring theme phrases grounded in the text.',
      '- `painPoints`: 0 to 3 concrete problems explicitly mentioned (empty array if none).',
      '- `featureRequests`: 0 to 3 explicit feature or enhancement requests mentioned (empty array if none).',
      '- `urgency`: "critical" (data loss, outage, payment failure, security), "high" (blocking workflow or churn risk), "medium" (friction or recurring annoyance), or "low" (praise, minor polish, nice-to-have).',
      '- `summary`: 1 crisp sentence summarizing the customer feedback strictly from the text.',
      '',
      'Records JSON:',
      JSON.stringify(compactRecords),
    ].join('\n');

    const interaction = await callGeminiWithRetry(
      ai,
      {
        model: PRIMARY_MODEL,
        system_instruction:
          'You are FeedbackIQ, a precise Voice of Customer analyst. Classify feedback objectively from the provided text only. Never invent details not present in a record.',
        input: prompt,
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              analyses: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    sentiment: { type: 'string', enum: ['positive', 'neutral', 'negative'] },
                    category: { type: 'string' },
                    themes: { type: 'array', items: { type: 'string' } },
                    painPoints: { type: 'array', items: { type: 'string' } },
                    featureRequests: { type: 'array', items: { type: 'string' } },
                    urgency: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
                    summary: { type: 'string' },
                  },
                  required: [
                    'id',
                    'sentiment',
                    'category',
                    'themes',
                    'painPoints',
                    'featureRequests',
                    'urgency',
                    'summary',
                  ],
                },
              },
            },
            required: ['analyses'],
          },
        },
      },
      `analyze/batch count=${records.length}`
    );

    const data = parseJsonResponse<{
      analyses: Array<{
        id: string;
        sentiment: 'positive' | 'neutral' | 'negative';
        category: string;
        themes: string[];
        painPoints: string[];
        featureRequests: string[];
        urgency: 'low' | 'medium' | 'high' | 'critical';
        summary: string;
      }>;
    }>(interaction.output_text, { analyses: [] });

    const safeAnalyses = (data.analyses ?? [])
      .filter((item) => validIds.has(item.id))
      .map((item) => ({
        id: item.id,
        sentiment: item.sentiment,
        category: (item.category || 'General').trim(),
        themes: Array.isArray(item.themes)
          ? item.themes.slice(0, 4).map((t) => t.trim()).filter(Boolean)
          : [],
        painPoints: Array.isArray(item.painPoints)
          ? item.painPoints.slice(0, 4).map((p) => p.trim()).filter(Boolean)
          : [],
        featureRequests: Array.isArray(item.featureRequests)
          ? item.featureRequests.slice(0, 4).map((f) => f.trim()).filter(Boolean)
          : [],
        urgency: item.urgency,
        summary: (item.summary || '').trim(),
      }));

    if (safeAnalyses.length === 0) {
      res.status(502).json({
        error: 'Gemini returned an empty classification response. Please retry this batch.',
        retryable: true,
      });
      return;
    }

    res.json({ analyses: safeAnalyses });
  } catch (error) {
    const { status, message, retryable } = formatGeminiError(error);
    res.status(status).json({ error: message, retryable });
  }
});

// 2. Dataset insights & transparent prioritization synthesis
app.post('/api/analyze/insights', async (req, res) => {
  const parsed = InsightsRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid insights request payload.',
      details: parsed.error.issues.slice(0, 5),
    });
    return;
  }

  try {
    const ai = getGeminiClient();
    const { records } = parsed.data;
    const validIds = new Set(records.map((r) => r.id));

    const compactDataset = records.map((r) => ({
      id: r.id,
      date: r.date,
      source: r.source,
      rating: r.rating ?? null,
      sentiment: r.sentiment ?? 'unknown',
      category: r.category ?? 'Uncategorized',
      urgency: r.urgency ?? 'unknown',
      painPoints: r.painPoints ?? [],
      featureRequests: r.featureRequests ?? [],
      text: r.text.slice(0, 1200),
    }));

    const prompt = [
      `Synthesize Voice of Customer insights across these ${records.length} feedback records.`,
      'STRICT EVIDENCE RULES:',
      '- Every complaint, pattern, feature request, recommendation, and prioritized item MUST cite real `id` strings from the provided records in `evidenceIds`.',
      '- Never invent quotes, metrics, customer counts, or evidence that does not exist in the records.',
      '- If there are few records, produce fewer, more honest insights rather than stretching.',
      '- For `prioritizedItems`, score each recurring issue or feature request on 0-100 integer estimates:',
      '  - `frequency`: how often this appears relative to the rest of the dataset (0-100).',
      '  - `severity`: intensity of user pain, risk of churn, or blocker status (0-100).',
      '  - `impact`: estimated breadth/value of resolving or shipping it for customers (0-100).',
      '  - `trend`: recency momentum comparing newer vs older records in this dataset (0-100; ~50 = steady, >65 = rising in recent dates, <40 = declining or older).',
      '  - Provide a concise `rationale` referencing the actual pattern and record dates/sources.',
      '  - Explain that these scores are directional estimates derived from the uploaded sample.',
      '',
      'Dataset JSON:',
      JSON.stringify(compactDataset),
    ].join('\n');

    const interaction = await callGeminiWithRetry(
      ai,
      {
        model: PRIMARY_MODEL,
        system_instruction:
          'You are a Principal Product Analyst building an evidence-backed Voice of Customer report. Every claim must be traceable to exact record IDs from the user dataset. Do not fabricate data.',
        input: prompt,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            executiveSummary: { type: 'string' },
            keyInsights: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  summary: { type: 'string' },
                  category: { type: 'string' },
                  evidenceIds: { type: 'array', items: { type: 'string' } },
                },
                required: ['title', 'summary', 'category', 'evidenceIds'],
              },
            },
            recurringComplaints: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  description: { type: 'string' },
                  category: { type: 'string' },
                  severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
                  evidenceIds: { type: 'array', items: { type: 'string' } },
                },
                required: ['title', 'description', 'category', 'severity', 'evidenceIds'],
              },
            },
            emergingPatterns: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  description: { type: 'string' },
                  direction: { type: 'string', enum: ['rising', 'steady', 'improving'] },
                  evidenceIds: { type: 'array', items: { type: 'string' } },
                },
                required: ['title', 'description', 'direction', 'evidenceIds'],
              },
            },
            topFeatureRequests: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  description: { type: 'string' },
                  category: { type: 'string' },
                  evidenceIds: { type: 'array', items: { type: 'string' } },
                },
                required: ['title', 'description', 'category', 'evidenceIds'],
              },
            },
            recommendations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  action: { type: 'string' },
                  rationale: { type: 'string' },
                  horizon: { type: 'string', enum: ['Now', 'Next', 'Later'] },
                  expectedOutcome: { type: 'string' },
                  evidenceIds: { type: 'array', items: { type: 'string' } },
                },
                required: ['action', 'rationale', 'horizon', 'expectedOutcome', 'evidenceIds'],
              },
            },
            prioritizedItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  type: { type: 'string', enum: ['issue', 'feature_request'] },
                  category: { type: 'string' },
                  frequency: { type: 'integer' },
                  severity: { type: 'integer' },
                  impact: { type: 'integer' },
                  trend: { type: 'integer' },
                  rationale: { type: 'string' },
                  evidenceIds: { type: 'array', items: { type: 'string' } },
                },
                required: [
                  'title',
                  'type',
                  'category',
                  'frequency',
                  'severity',
                  'impact',
                  'trend',
                  'rationale',
                  'evidenceIds',
                ],
              },
            },
          },
          required: [
            'executiveSummary',
            'keyInsights',
            'recurringComplaints',
            'emergingPatterns',
            'topFeatureRequests',
            'recommendations',
            'prioritizedItems',
          ],
        },
      },
      },
      `analyze/insights count=${records.length}`
    );

    const clampScore = (v: number) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

    const raw = parseJsonResponse<Record<string, unknown>>(interaction.output_text, {});

    const cleanEvidenceList = <T extends { evidenceIds?: unknown }>(arr: unknown): Array<T & { evidenceIds: string[] }> => {
      if (!Array.isArray(arr)) return [];
      return arr
        .map((item) => {
          const obj = item as T;
          return {
            ...obj,
            evidenceIds: sanitizeIds(obj.evidenceIds, validIds),
          };
        })
        .filter((item) => item.evidenceIds.length > 0);
    };

    const insights = {
      generatedAt: new Date().toISOString(),
      recordCount: records.length,
      executiveSummary: typeof raw.executiveSummary === 'string' ? raw.executiveSummary : '',
      keyInsights: cleanEvidenceList<{ title: string; summary: string; category: string; evidenceIds: string[] }>(
        raw.keyInsights
      ).slice(0, 5),
      recurringComplaints: cleanEvidenceList<{
        title: string;
        description: string;
        category: string;
        severity: 'low' | 'medium' | 'high' | 'critical';
        evidenceIds: string[];
      }>(raw.recurringComplaints).slice(0, 8),
      emergingPatterns: cleanEvidenceList<{
        title: string;
        description: string;
        direction: 'rising' | 'steady' | 'improving';
        evidenceIds: string[];
      }>(raw.emergingPatterns).slice(0, 6),
      topFeatureRequests: cleanEvidenceList<{
        title: string;
        description: string;
        category: string;
        evidenceIds: string[];
      }>(raw.topFeatureRequests).slice(0, 8),
      recommendations: cleanEvidenceList<{
        action: string;
        rationale: string;
        horizon: 'Now' | 'Next' | 'Later';
        expectedOutcome: string;
        evidenceIds: string[];
      }>(raw.recommendations).slice(0, 6),
      prioritizedItems: cleanEvidenceList<{
        title: string;
        type: 'issue' | 'feature_request';
        category: string;
        frequency: number;
        severity: number;
        impact: number;
        trend: number;
        rationale: string;
        evidenceIds: string[];
      }>(raw.prioritizedItems)
        .slice(0, 12)
        .map((item, idx) => ({
          id: `prio-${idx + 1}`,
          title: item.title,
          type: item.type,
          category: item.category,
          frequency: clampScore(item.frequency),
          severity: clampScore(item.severity),
          impact: clampScore(item.impact),
          trend: clampScore(item.trend),
          rationale: item.rationale,
          evidenceIds: item.evidenceIds,
        })),
    };

    res.json({ insights });
  } catch (error) {
    const { status, message, retryable } = formatGeminiError(error);
    res.status(status).json({ error: message, retryable });
  }
});

// 3. Grounded AI Copilot chat endpoint
app.post('/api/copilot/chat', async (req, res) => {
  const parsed = CopilotRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid copilot request payload.',
      details: parsed.error.issues.slice(0, 5),
    });
    return;
  }

  const { question, history = [], records } = parsed.data;
  if (records.length === 0) {
    res.json({
      answer:
        'There are currently no feedback records loaded in your workspace. Upload a CSV file or load the sample dataset first so I can answer questions grounded in actual customer evidence.',
      confidence: 'insufficient',
      citationIds: [],
      followUps: ['Load the sample dataset to explore FeedbackIQ'],
    });
    return;
  }

  try {
    const ai = getGeminiClient();
    const validIds = new Set(records.map((r) => r.id));

    const compactDataset = records.map((r) => ({
      id: r.id,
      date: r.date,
      source: r.source,
      rating: r.rating ?? null,
      sentiment: r.sentiment ?? 'unanalyzed',
      category: r.category ?? 'Uncategorized',
      urgency: r.urgency ?? 'unknown',
      text: r.text.slice(0, 1200),
    }));

    const conversationContext = history
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'User' : 'Copilot'}: ${m.content}`)
      .join('\n');

    const prompt = [
      conversationContext ? `Recent conversation:\n${conversationContext}\n` : '',
      `User question: ${question}`,
      '',
      `You have access to ${records.length} customer feedback records below. Answer strictly based on these records.`,
      'Dataset JSON:',
      JSON.stringify(compactDataset),
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await callGeminiWithRetry(
      ai,
      {
        model: PRIMARY_MODEL,
        system_instruction: [
          'You are FeedbackIQ Copilot, an evidence-grounded Voice of Customer assistant for Product Managers.',
          'STRICT RULES:',
          '1. Base every claim, count, trend, and recommendation exclusively on the provided feedback records.',
          '2. Never invent customer quotes, metrics, ARR numbers, or problems not present in the dataset.',
          '3. Return exact record IDs in `citationIds` for every record supporting your answer (0 to 8 IDs).',
          '4. Set `confidence`: "sufficient" if multiple records directly answer the question, "limited" if only 1-2 records or indirect clues exist, or "insufficient" if the dataset does not contain evidence to answer the question.',
          '5. If evidence is insufficient, say so clearly and explain what kind of feedback data would be needed.',
          '6. Write in clear, crisp executive prose (use plain short paragraphs and bullet lines with "- " when helpful; avoid excessive markdown formatting).',
          '7. Suggest 2-3 short, relevant follow-up questions that the loaded dataset can actually answer.',
        ].join('\n'),
        input: prompt,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              confidence: { type: 'string', enum: ['sufficient', 'limited', 'insufficient'] },
              citationIds: { type: 'array', items: { type: 'string' } },
              followUps: { type: 'array', items: { type: 'string' } },
            },
            required: ['answer', 'confidence', 'citationIds', 'followUps'],
          },
        },
      },
      `copilot/chat count=${records.length}`
    );

    const data = parseJsonResponse<{
      answer: string;
      confidence: 'sufficient' | 'limited' | 'insufficient';
      citationIds: string[];
      followUps: string[];
    }>(interaction.output_text, {
      answer: 'I could not generate a grounded answer from the response. Please try asking again.',
      confidence: 'insufficient',
      citationIds: [],
      followUps: [],
    });

    res.json({
      answer: data.answer || 'No grounded answer returned.',
      confidence: data.confidence || 'limited',
      citationIds: sanitizeIds(data.citationIds, validIds).slice(0, 8),
      followUps: Array.isArray(data.followUps)
        ? data.followUps.slice(0, 3).map((q) => String(q).trim()).filter(Boolean)
        : [],
    });
  } catch (error) {
    const { status, message, retryable } = formatGeminiError(error);
    res.status(status).json({ error: message, retryable });
  }
});

// Mount Vite in dev or serve built assets in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FeedbackIQ server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
