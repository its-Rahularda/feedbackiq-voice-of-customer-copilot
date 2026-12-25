import { useMemo } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import {
  RefreshCw,
  Loader2,
  ArrowUpRight,
  Minus,
  TrendingUp,
  ArrowRight,
  Play,
} from 'lucide-react';
import type { DatasetInsights, FeedbackRecord, NavView } from '../types/feedback';
import { EvidenceQuoteList } from './EvidenceQuoteList';
import {
  computeDashboardMetrics,
  urgencyLabel,
  urgencyTextColor,
} from '../utils/metrics';

interface InsightsViewProps {
  records: FeedbackRecord[];
  insights: DatasetInsights | null;
  isGenerating: boolean;
  isAnalyzing: boolean;
  onRunFullAnalysis: () => void;
  onGenerateInsights: () => void;
  onInspectRecord: (record: FeedbackRecord) => void;
  onNavigateUpload: () => void;
  onNavigate: (view: NavView) => void;
}

const SENTIMENT_COLORS = {
  Positive: '#16a34a',
  Neutral: '#64748b',
  Negative: '#dc2626',
  Unanalyzed: '#cbd5e1',
};

export function InsightsView({
  records,
  insights,
  isGenerating,
  isAnalyzing,
  onRunFullAnalysis,
  onGenerateInsights,
  onInspectRecord,
  onNavigateUpload,
  onNavigate,
}: InsightsViewProps) {
  const recordMap = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);
  const metrics = useMemo(() => computeDashboardMetrics(records), [records]);
  const isStale = Boolean(insights && insights.recordCount !== metrics.analyzedCount);

  // Derive recurring themes deterministically from real analyzed records
  const recurringThemes = useMemo(() => {
    const map = new Map<string, { name: string; count: number; negative: number; ids: string[] }>();
    for (const rec of records) {
      if (!rec.analysis) continue;
      for (const theme of rec.analysis.themes) {
        const clean = theme.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        const current = map.get(key) ?? { name: clean, count: 0, negative: 0, ids: [] };
        current.count += 1;
        if (rec.analysis.sentiment === 'negative') current.negative += 1;
        current.ids.push(rec.id);
        map.set(key, current);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count || b.negative - a.negative)
      .slice(0, 8);
  }, [records]);

  const maxThemeCount = recurringThemes.length > 0 ? recurringThemes[0].count : 1;

  if (records.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">No feedback to analyse yet</h2>
        <p className="mt-2 text-sm text-slate-600">
          Upload a customer feedback CSV file or load the sample dataset to see sentiment
          distribution, recurring themes, top complaints, feature requests, and recommendations.
        </p>
        <button
          type="button"
          onClick={onNavigateUpload}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
        >
          Go to Upload
        </button>
      </div>
    );
  }

  if (!insights && metrics.analyzedCount === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-xl font-semibold text-slate-900">
          Ready to analyse {records.length} feedback{' '}
          {records.length === 1 ? 'record' : 'records'}
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Run Gemini analysis to classify every record and populate sentiment distribution,
          recurring themes, top customer complaints, feature requests, and actionable
          recommendations grounded in your real data.
        </p>
        <button
          type="button"
          disabled={isAnalyzing}
          onClick={onRunFullAnalysis}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors cursor-pointer"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Analysing feedback...
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              Analyze {records.length} records with Gemini
            </>
          )}
        </button>
      </div>
    );
  }

  const formatTimestamp = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const hasAnalyzed = metrics.analyzedCount > 0;
  const posPct = hasAnalyzed ? Math.round((metrics.positive / metrics.analyzedCount) * 100) : 0;
  const neuPct = hasAnalyzed ? Math.round((metrics.neutral / metrics.analyzedCount) * 100) : 0;
  const negPct = hasAnalyzed ? Math.round((metrics.negative / metrics.analyzedCount) * 100) : 0;

  const sentimentChartData = [
    { name: 'Positive', value: metrics.positive },
    { name: 'Neutral', value: metrics.neutral },
    { name: 'Negative', value: metrics.negative },
    ...(metrics.unanalyzedCount > 0
      ? [{ name: 'Unanalyzed', value: metrics.unanalyzedCount }]
      : []),
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      {/* Executive summary header */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <p className="text-xs text-slate-500 tabular-nums">
              Based on {metrics.analyzedCount} analysed feedback{' '}
              {metrics.analyzedCount === 1 ? 'record' : 'records'}
              {metrics.sampleCount > 0 ? ` (${metrics.sampleCount} sample)` : ''}
              {insights ? ` · Updated ${formatTimestamp(insights.generatedAt)}` : ''}
              {isStale ? ' · Dataset updated since last synthesis' : ''}
            </p>
            <h2 className="text-lg font-semibold text-slate-900">Executive summary</h2>
            <p className="text-sm text-slate-700 leading-relaxed pt-1">
              {insights?.executiveSummary ||
                'Your records are classified below. Click Generate insights to synthesize recurring complaints, feature requests, and recommendations.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isGenerating || isAnalyzing}
              onClick={onGenerateInsights}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {insights ? (isGenerating ? 'Refreshing...' : 'Refresh insights') : 'Generate insights'}
            </button>
          </div>
        </div>
      </section>

      {/* Sentiment distribution + Recurring themes row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Sentiment distribution */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Sentiment distribution</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Actual breakdown across {metrics.analyzedCount} classified records
              {metrics.avgRating !== null ? ` · Avg rating ${metrics.avgRating.toFixed(2)}/5` : ''}
            </p>
          </div>

          <div className="mt-4 flex-1 flex flex-col sm:flex-row items-center gap-5 min-h-[180px]">
            <div className="w-40 h-40 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sentimentChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={66}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {sentimentChartData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={SENTIMENT_COLORS[entry.name as keyof typeof SENTIMENT_COLORS]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => [`${val} records`, 'Count']}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="flex-1 w-full divide-y divide-slate-100">
              {[
                { name: 'Positive', value: metrics.positive, pct: posPct, color: 'bg-emerald-600' },
                { name: 'Neutral', value: metrics.neutral, pct: neuPct, color: 'bg-slate-500' },
                { name: 'Negative', value: metrics.negative, pct: negPct, color: 'bg-rose-600' },
              ].map((item) => (
                <div key={item.name} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <span className={`w-2.5 h-2.5 rounded-sm ${item.color}`} />
                    {item.name}
                  </span>
                  <span className="tabular-nums text-slate-900 font-medium">
                    {item.value}
                    <span className="text-slate-400 font-normal ml-1.5">{item.pct}%</span>
                  </span>
                </div>
              ))}
              {metrics.unanalyzedCount > 0 && (
                <div className="py-2.5 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2 text-slate-500">
                    <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
                    Unanalyzed
                  </span>
                  <span className="tabular-nums text-slate-600 font-medium">
                    {metrics.unanalyzedCount}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recurring themes */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recurring themes</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Most frequent themes extracted directly from your classified feedback
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              View all records
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recurringThemes.length > 0 ? (
            <ul className="space-y-3 flex-1">
              {recurringThemes.map((theme) => (
                <li key={theme.name} className="space-y-1">
                  <div className="flex items-center justify-between text-sm gap-2">
                    <span className="text-slate-800 font-medium truncate">{theme.name}</span>
                    <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                      {theme.count} {theme.count === 1 ? 'record' : 'records'}
                      {theme.negative > 0 ? ` · ${theme.negative} negative` : ''}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 rounded-full"
                      style={{ width: `${Math.max(8, (theme.count / maxThemeCount) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex-1 flex items-center justify-center py-8 text-sm text-slate-500">
              Themes will appear here once feedback records are classified.
            </div>
          )}
        </div>
      </section>

      {/* Top customer complaints */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Top customer complaints</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Problems reported across verified feedback records in your dataset
          </p>
        </div>
        {insights && insights.recurringComplaints.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {insights.recurringComplaints.map((item, idx) => (
              <article
                key={idx}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                    <span>{item.category}</span>
                    <span className={urgencyTextColor(item.severity)}>
                      {urgencyLabel(item.severity)} severity
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{item.description}</p>
                </div>
                <EvidenceQuoteList
                  evidenceIds={item.evidenceIds}
                  recordMap={recordMap}
                  onInspectRecord={onInspectRecord}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-6 text-sm text-slate-600">
            No recurring complaints were identified across multiple records in this synthesis yet.
          </div>
        )}
      </section>

      {/* Emerging patterns */}
      {insights && insights.emergingPatterns.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Emerging patterns</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Directional shifts observed across record timestamps and channels
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {insights.emergingPatterns.map((pattern, idx) => {
              const Icon =
                pattern.direction === 'rising'
                  ? TrendingUp
                  : pattern.direction === 'improving'
                    ? ArrowUpRight
                    : Minus;
              const label =
                pattern.direction === 'rising'
                  ? 'Rising signal'
                  : pattern.direction === 'improving'
                    ? 'Positive trend'
                    : 'Steady pattern';
              const tone =
                pattern.direction === 'rising'
                  ? 'text-amber-700'
                  : pattern.direction === 'improving'
                    ? 'text-emerald-700'
                    : 'text-slate-600';
              return (
                <article
                  key={idx}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className={`inline-flex items-center gap-1.5 text-xs font-medium mb-1.5 ${tone}`}>
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{pattern.title}</h3>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                      {pattern.description}
                    </p>
                  </div>
                  <EvidenceQuoteList
                    evidenceIds={pattern.evidenceIds}
                    recordMap={recordMap}
                    label="Evidence"
                    onInspectRecord={onInspectRecord}
                  />
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Feature requests */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Feature requests</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Capabilities explicitly requested by customers in your uploaded feedback
          </p>
        </div>
        {insights && insights.topFeatureRequests.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {insights.topFeatureRequests.map((req, idx) => (
              <article
                key={idx}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                    <span>{req.category}</span>
                    <span className="tabular-nums">
                      {req.evidenceIds.length}{' '}
                      {req.evidenceIds.length === 1 ? 'record' : 'records'}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{req.title}</h3>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{req.description}</p>
                </div>
                <EvidenceQuoteList
                  evidenceIds={req.evidenceIds}
                  recordMap={recordMap}
                  onInspectRecord={onInspectRecord}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-6 text-sm text-slate-600">
            No explicit feature requests were surfaced in this dataset synthesis.
          </div>
        )}
      </section>

      {/* AI-generated recommendations */}
      {insights && insights.recommendations.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">AI-generated recommendations</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Actionable next steps linked directly to supporting customer feedback
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {insights.recommendations.map((rec, idx) => (
              <div key={idx} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{rec.action}</h3>
                  <span className="text-xs font-medium text-slate-600">
                    Horizon: {rec.horizon}
                  </span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{rec.rationale}</p>
                <p className="text-xs text-slate-500">
                  <span className="font-medium text-slate-700">Expected outcome:</span>{' '}
                  {rec.expectedOutcome}
                </p>
                <EvidenceQuoteList
                  evidenceIds={rec.evidenceIds}
                  recordMap={recordMap}
                  onInspectRecord={onInspectRecord}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Next step links */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Explore further</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Adjust scoring weights, inspect individual rows, or ask Copilot follow-up questions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('prioritisation')}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Prioritisation matrix
          </button>
          <button
            type="button"
            onClick={() => onNavigate('copilot')}
            className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Ask AI Copilot
          </button>
        </div>
      </section>
    </div>
  );
}
