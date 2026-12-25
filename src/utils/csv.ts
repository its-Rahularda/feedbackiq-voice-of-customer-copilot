import Papa from 'papaparse';
import type { CsvColumnMapping, FeedbackRecord, ParsedCsvPreview } from '../types/feedback';

const TEXT_CANDIDATES = [
  'feedback',
  'review',
  'comment',
  'comments',
  'message',
  'body',
  'description',
  'text',
  'content',
  'verbatim',
  'note',
  'notes',
];

const SOURCE_CANDIDATES = ['source', 'channel', 'platform', 'origin', 'medium'];
const DATE_CANDIDATES = ['date', 'created_at', 'created', 'timestamp', 'submitted_at', 'day'];
const RATING_CANDIDATES = ['rating', 'score', 'stars', 'star', 'nps', 'csat'];
const CUSTOMER_CANDIDATES = ['customer', 'user', 'author', 'account', 'company', 'name', 'email'];

function findMatchingHeader(headers: string[], candidates: string[]): string {
  const normalized = headers.map((h) => ({ raw: h, lower: h.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') }));
  for (const cand of candidates) {
    const exact = normalized.find((h) => h.lower === cand);
    if (exact) return exact.raw;
  }
  for (const cand of candidates) {
    const partial = normalized.find((h) => h.lower.includes(cand));
    if (partial) return partial.raw;
  }
  return '';
}

export function autoDetectMapping(headers: string[]): CsvColumnMapping {
  return {
    text: findMatchingHeader(headers, TEXT_CANDIDATES),
    source: findMatchingHeader(headers, SOURCE_CANDIDATES),
    date: findMatchingHeader(headers, DATE_CANDIDATES),
    rating: findMatchingHeader(headers, RATING_CANDIDATES),
    customer: findMatchingHeader(headers, CUSTOMER_CANDIDATES),
  };
}

export function parseCsvFile(file: File): Promise<ParsedCsvPreview> {
  return new Promise((resolve, reject) => {
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      reject(new Error('Please upload a valid .csv file.'));
      return;
    }
    if (file.size === 0) {
      reject(new Error('The uploaded CSV file is empty.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('File size exceeds the 5 MB limit. Split large exports into smaller batches.'));
      return;
    }

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (header) => header.trim(),
      complete: (results) => {
        if (results.errors.length > 0 && results.data.length === 0) {
          reject(new Error(`Could not parse CSV: ${results.errors[0].message}`));
          return;
        }
        const headers = (results.meta.fields ?? []).filter((h) => h.trim().length > 0);
        if (headers.length === 0) {
          reject(new Error('No column headers were found in this CSV file.'));
          return;
        }
        if (results.data.length === 0) {
          reject(new Error('This CSV file contains headers but no feedback rows.'));
          return;
        }
        resolve({
          headers,
          rows: results.data,
          fileName: file.name,
        });
      },
      error: (err) => reject(new Error(`CSV read error: ${err.message}`)),
    });
  });
}

function normalizeDate(raw: string | undefined): string {
  if (!raw || !raw.trim()) {
    return new Date().toISOString().slice(0, 10);
  }
  const trimmed = raw.trim();
  // Match YYYY-MM-DD directly
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function normalizeRating(raw: string | undefined): { value: number | null; warning?: string } {
  if (!raw || !raw.trim()) return { value: null };
  const num = Number(raw.trim());
  if (Number.isNaN(num)) {
    return { value: null, warning: `Ignored non-numeric rating "${raw.trim()}"` };
  }
  if (num < 0 || num > 10) {
    return { value: null, warning: `Ignored out-of-range rating "${raw.trim()}" (expected 0–10)` };
  }
  return { value: Number(num.toFixed(1)) };
}

export interface ValidationOutcome {
  records: FeedbackRecord[];
  errors: string[];
  warnings: string[];
  skippedRows: number;
}

export function buildRecordsFromCsv(
  preview: ParsedCsvPreview,
  mapping: CsvColumnMapping,
  startingIndex = 1
): ValidationOutcome {
  const errors: string[] = [];
  const warnings: string[] = [];
  const records: FeedbackRecord[] = [];
  let skippedRows = 0;

  if (!mapping.text) {
    return {
      records: [],
      errors: ['Please select which column contains the customer feedback text before importing.'],
      warnings: [],
      skippedRows: preview.rows.length,
    };
  }

  const MAX_ROWS = 250;
  const rowsToProcess = preview.rows.slice(0, MAX_ROWS);
  if (preview.rows.length > MAX_ROWS) {
    warnings.push(
      `Imported the first ${MAX_ROWS} of ${preview.rows.length} rows to keep analysis responsive.`
    );
  }

  rowsToProcess.forEach((row, idx) => {
    const rowNumber = idx + 2; // 1-indexed including header
    const text = (row[mapping.text] ?? '').trim();

    if (!text) {
      skippedRows += 1;
      if (errors.length < 6) {
        errors.push(`Row ${rowNumber}: skipped because feedback text is empty.`);
      }
      return;
    }

    if (text.length < 5) {
      skippedRows += 1;
      if (errors.length < 6) {
        errors.push(`Row ${rowNumber}: skipped because feedback text is too short ("${text}").`);
      }
      return;
    }

    const sourceRaw = mapping.source ? (row[mapping.source] ?? '').trim() : '';
    const dateRaw = mapping.date ? (row[mapping.date] ?? '').trim() : '';
    const ratingRaw = mapping.rating ? (row[mapping.rating] ?? '').trim() : '';
    const customerRaw = mapping.customer ? (row[mapping.customer] ?? '').trim() : '';

    const ratingResult = normalizeRating(ratingRaw);
    if (ratingResult.warning && warnings.length < 6) {
      warnings.push(`Row ${rowNumber}: ${ratingResult.warning}`);
    }

    const idSuffix = String(startingIndex + records.length).padStart(3, '0');
    records.push({
      id: `FB-${Date.now().toString(36).slice(-4).toUpperCase()}-${idSuffix}`,
      text: text.slice(0, 4000),
      source: sourceRaw || 'CSV Import',
      date: normalizeDate(dateRaw),
      rating: ratingResult.value,
      customer: customerRaw || undefined,
      isSample: false,
    });
  });

  if (records.length === 0 && errors.length === 0) {
    errors.push('No valid feedback rows were found using the current column mapping.');
  }

  return { records, errors, warnings, skippedRows };
}

export function downloadSampleCsv(): void {
  const sampleRows = [
    {
      feedback: 'The mobile app crashes whenever I export a quarterly report PDF from my tablet.',
      source: 'App Store',
      date: '2026-12-20',
      rating: '1',
      customer: 'Taylor Reed',
    },
    {
      feedback: 'Please add two-way Slack thread syncing so support updates appear directly on tasks.',
      source: 'Zendesk',
      date: '2026-12-18',
      rating: '3',
      customer: 'Acme Design',
    },
    {
      feedback: 'Super clean dashboard and fast filters. Our weekly product review takes half the time now.',
      source: 'G2',
      date: '2026-12-15',
      rating: '5',
      customer: 'Jordan Patel',
    },
    {
      feedback: 'Billing page charged us for read-only guests without warning before checkout.',
      source: 'Intercom',
      date: '2026-12-14',
      rating: '1',
      customer: 'Summit Labs',
    },
    {
      feedback: 'Search misses older comments and attachments. Would love full-text indexing.',
      source: 'In-App Survey',
      date: '2026-12-11',
      rating: '3',
      customer: 'Morgan Chen',
    },
    {
      feedback: 'Onboarding was smooth and support replied to our SSO question in 15 minutes.',
      source: 'Email',
      date: '2026-12-09',
      rating: '5',
      customer: 'Brightpath Co',
    },
  ];

  const csv = Papa.unparse(sampleRows);
  triggerDownload(csv, 'feedbackiq_sample_feedback.csv', 'text/csv;charset=utf-8;');
}

export function exportAnalyzedCsv(records: FeedbackRecord[]): void {
  const rows = records.map((r) => ({
    id: r.id,
    date: r.date,
    source: r.source,
    customer: r.customer ?? '',
    rating: r.rating ?? '',
    feedback: r.text,
    sentiment: r.analysis?.sentiment ?? '',
    category: r.analysis?.category ?? '',
    urgency: r.analysis?.urgency ?? '',
    themes: r.analysis?.themes.join('; ') ?? '',
    pain_points: r.analysis?.painPoints.join('; ') ?? '',
    feature_requests: r.analysis?.featureRequests.join('; ') ?? '',
    summary: r.analysis?.summary ?? '',
    is_sample: r.isSample ? 'yes' : 'no',
  }));

  const csv = Papa.unparse(rows);
  triggerDownload(
    csv,
    `feedbackiq_export_${new Date().toISOString().slice(0, 10)}.csv`,
    'text/csv;charset=utf-8;'
  );
}

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
