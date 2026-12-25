import type { FeedbackRecord, PrioritizedItem, PriorityWeights } from '../types/feedback';

export function normalizeWeights(weights: PriorityWeights): PriorityWeights {
  const total = weights.frequency + weights.severity + weights.impact + weights.trend;
  if (total <= 0) {
    return { frequency: 0.25, severity: 0.25, impact: 0.25, trend: 0.25 };
  }
  return {
    frequency: weights.frequency / total,
    severity: weights.severity / total,
    impact: weights.impact / total,
    trend: weights.trend / total,
  };
}

export function calculatePriorityScore(
  item: Pick<PrioritizedItem, 'frequency' | 'severity' | 'impact' | 'trend'>,
  weights: PriorityWeights
): number {
  const w = normalizeWeights(weights);
  return Math.round(
    item.frequency * w.frequency +
      item.severity * w.severity +
      item.impact * w.impact +
      item.trend * w.trend
  );
}

export interface DashboardMetrics {
  total: number;
  analyzedCount: number;
  unanalyzedCount: number;
  sampleCount: number;
  positive: number;
  neutral: number;
  negative: number;
  avgRating: number | null;
  sources: Array<{ name: string; count: number }>;
  categories: Array<{ name: string; total: number; negative: number; positive: number; neutral: number }>;
  topFeaturePhrases: Array<{ name: string; count: number }>;
  topIssueCategories: Array<{ name: string; count: number; urgentCount: number }>;
  timeline: Array<{ label: string; dateKey: string; total: number; negative: number; positive: number; neutral: number; avgRating: number | null }>;
  urgentCount: number;
}

export function computeDashboardMetrics(records: FeedbackRecord[]): DashboardMetrics {
  let analyzedCount = 0;
  let sampleCount = 0;
  let positive = 0;
  let neutral = 0;
  let negative = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  let urgentCount = 0;

  const sourceMap = new Map<string, number>();
  const categoryMap = new Map<
    string,
    { total: number; negative: number; positive: number; neutral: number; urgent: number }
  >();
  const featurePhraseMap = new Map<string, number>();
  const weekMap = new Map<
    string,
    { label: string; total: number; negative: number; positive: number; neutral: number; ratingSum: number; ratingCount: number }
  >();

  for (const r of records) {
    if (r.isSample) sampleCount += 1;
    sourceMap.set(r.source, (sourceMap.get(r.source) ?? 0) + 1);

    if (typeof r.rating === 'number' && !Number.isNaN(r.rating)) {
      ratingSum += r.rating;
      ratingCount += 1;
    }

    if (r.analysis) {
      analyzedCount += 1;
      if (r.analysis.sentiment === 'positive') positive += 1;
      if (r.analysis.sentiment === 'neutral') neutral += 1;
      if (r.analysis.sentiment === 'negative') negative += 1;
      if (r.analysis.urgency === 'high' || r.analysis.urgency === 'critical') urgentCount += 1;

      const cat = r.analysis.category || 'General';
      const entry = categoryMap.get(cat) ?? { total: 0, negative: 0, positive: 0, neutral: 0, urgent: 0 };
      entry.total += 1;
      if (r.analysis.sentiment === 'negative') entry.negative += 1;
      if (r.analysis.sentiment === 'positive') entry.positive += 1;
      if (r.analysis.sentiment === 'neutral') entry.neutral += 1;
      if (r.analysis.urgency === 'high' || r.analysis.urgency === 'critical') entry.urgent += 1;
      categoryMap.set(cat, entry);

      for (const req of r.analysis.featureRequests) {
        const clean = req.trim();
        if (!clean) continue;
        featurePhraseMap.set(clean, (featurePhraseMap.get(clean) ?? 0) + 1);
      }
    }

    // Group into weekly buckets using Monday start date
    const parsedDate = new Date(`${r.date}T00:00:00Z`);
    if (!Number.isNaN(parsedDate.getTime())) {
      const day = parsedDate.getUTCDay();
      const diff = (day === 0 ? -6 : 1) - day;
      const weekStart = new Date(parsedDate);
      weekStart.setUTCDate(parsedDate.getUTCDate() + diff);
      const key = weekStart.toISOString().slice(0, 10);
      const label = weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const bucket = weekMap.get(key) ?? {
        label,
        total: 0,
        negative: 0,
        positive: 0,
        neutral: 0,
        ratingSum: 0,
        ratingCount: 0,
      };
      bucket.total += 1;
      if (r.analysis?.sentiment === 'negative') bucket.negative += 1;
      if (r.analysis?.sentiment === 'positive') bucket.positive += 1;
      if (r.analysis?.sentiment === 'neutral') bucket.neutral += 1;
      if (typeof r.rating === 'number' && !Number.isNaN(r.rating)) {
        bucket.ratingSum += r.rating;
        bucket.ratingCount += 1;
      }
      weekMap.set(key, bucket);
    }
  }

  const sources = Array.from(sourceMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const categories = Array.from(categoryMap.entries())
    .map(([name, counts]) => ({
      name,
      total: counts.total,
      negative: counts.negative,
      positive: counts.positive,
      neutral: counts.neutral,
    }))
    .sort((a, b) => b.total - a.total);

  const topIssueCategories = Array.from(categoryMap.entries())
    .map(([name, counts]) => ({
      name,
      count: counts.negative,
      urgentCount: counts.urgent,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || b.urgentCount - a.urgentCount);

  const topFeaturePhrases = Array.from(featurePhraseMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const timeline = Array.from(weekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, b]) => ({
      dateKey,
      label: b.label,
      total: b.total,
      negative: b.negative,
      positive: b.positive,
      neutral: b.neutral,
      avgRating: b.ratingCount > 0 ? Number((b.ratingSum / b.ratingCount).toFixed(2)) : null,
    }));

  return {
    total: records.length,
    analyzedCount,
    unanalyzedCount: records.length - analyzedCount,
    sampleCount,
    positive,
    neutral,
    negative,
    avgRating: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null,
    sources,
    categories,
    topFeaturePhrases,
    topIssueCategories,
    timeline,
    urgentCount,
  };
}

export function formatShortDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function sentimentLabel(sentiment?: string): string {
  if (sentiment === 'positive') return 'Positive';
  if (sentiment === 'negative') return 'Negative';
  if (sentiment === 'neutral') return 'Neutral';
  return 'Unanalyzed';
}

export function sentimentTextColor(sentiment?: string): string {
  if (sentiment === 'positive') return 'text-emerald-700';
  if (sentiment === 'negative') return 'text-rose-700';
  if (sentiment === 'neutral') return 'text-slate-600';
  return 'text-slate-400';
}

export function urgencyLabel(urgency?: string): string {
  if (urgency === 'critical') return 'Critical';
  if (urgency === 'high') return 'High';
  if (urgency === 'medium') return 'Medium';
  if (urgency === 'low') return 'Low';
  return '—';
}

export function urgencyTextColor(urgency?: string): string {
  if (urgency === 'critical') return 'text-rose-700 font-medium';
  if (urgency === 'high') return 'text-amber-700 font-medium';
  if (urgency === 'medium') return 'text-slate-700';
  return 'text-slate-500';
}
