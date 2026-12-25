import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import { ArrowRight, Upload, Play, Loader2 } from 'lucide-react';
import type { DatasetInsights, FeedbackRecord, NavView } from '../types/feedback';
import {
  computeDashboardMetrics,
  formatShortDate,
  sentimentLabel,
  sentimentTextColor,
} from '../utils/metrics';

interface DashboardViewProps {
  records: FeedbackRecord[];
  insights: DatasetInsights | null;
  isAnalyzing: boolean;
  analysisProgress: { completed: number; total: number; stage: string } | null;
  onRunFullAnalysis: () => void;
  onNavigate: (view: NavView) => void;
  onLoadSampleData: () => void;
  onInspectRecord: (record: FeedbackRecord) => void;
  onOpenExplorerWithFilter: (filter: { sentiment?: string; category?: string }) => void;
}

const SENTIMENT_COLORS = {
  Positive: '#16a34a',
  Neutral: '#64748b',
  Negative: '#dc2626',
  Unanalyzed: '#cbd5e1',
};

export function DashboardView({
  records,
  insights,
  isAnalyzing,
  analysisProgress,
  onRunFullAnalysis,
  onNavigate,
  onLoadSampleData,
  onInspectRecord,
  onOpenExplorerWithFilter,
}: DashboardViewProps) {
  const metrics = computeDashboardMetrics(records);

  if (records.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-2xl mx-auto mt-8">
        <h2 className="text-xl font-semibold text-slate-900">No feedback loaded yet</h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Upload a CSV file containing customer reviews, support tickets, or survey responses, or
          load our realistic sample dataset to test FeedbackIQ with Gemini analysis.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload CSV
          </button>
          <button
            type="button"
            onClick={onLoadSampleData}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load sample dataset
          </button>
        </div>
      </div>
    );
  }

  const sentimentChartData = [
    { name: 'Positive', value: metrics.positive },
    { name: 'Neutral', value: metrics.neutral },
    { name: 'Negative', value: metrics.negative },
    ...(metrics.unanalyzedCount > 0
      ? [{ name: 'Unanalyzed', value: metrics.unanalyzedCount }]
      : []),
  ].filter((d) => d.value > 0);

  const recentRecords = [...records]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  const hasAnalyzed = metrics.analyzedCount > 0;
  const positivePct = hasAnalyzed ? Math.round((metrics.positive / metrics.analyzedCount) * 100) : 0;
  const negativePct = hasAnalyzed ? Math.round((metrics.negative / metrics.analyzedCount) * 100) : 0;
  const neutralPct = hasAnalyzed ? Math.round((metrics.neutral / metrics.analyzedCount) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Sample data, pending analysis, or results-ready notice */}
      {(metrics.unanalyzedCount > 0 || metrics.sampleCount > 0 || Boolean(insights)) && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
              <span>
                {metrics.unanalyzedCount > 0
                  ? `${metrics.unanalyzedCount} of ${metrics.total} feedback records are awaiting Gemini analysis`
                  : `All ${metrics.total} feedback records are analysed`}
              </span>
              {metrics.sampleCount > 0 && (
                <span className="text-xs font-normal text-slate-500">
                  · Includes {metrics.sampleCount} clearly labelled sample records
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              {metrics.unanalyzedCount > 0
                ? 'Run live Gemini analysis to classify sentiment, topics, pain points, feature requests, and evidence-backed insights.'
                : 'Your sentiment breakdown, complaints, themes, feature requests, and recommendations are ready.'}
            </p>
          </div>
          {metrics.unanalyzedCount > 0 ? (
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={onRunFullAnalysis}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {analysisProgress
                      ? `${analysisProgress.stage} (${analysisProgress.completed}/${analysisProgress.total})`
                      : 'Analysing...'}
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Analyze with Gemini</span>
                </>
              )}
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Analysis Results
              </button>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Upload CSV
              </button>
            </div>
          )}
        </div>
      )}

      {/* KPI summary row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total feedback records</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{metrics.total}</p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {metrics.sources.length} {metrics.sources.length === 1 ? 'source' : 'sources'}
            {' · '}
            {metrics.analyzedCount} analyzed
          </p>
        </div>

        <button
          type="button"
          onClick={() => hasAnalyzed && onOpenExplorerWithFilter({ sentiment: 'negative' })}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Negative sentiment</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
            {hasAnalyzed ? `${negativePct}%` : '—'}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {hasAnalyzed
              ? `${metrics.negative} records · ${metrics.urgentCount} high/critical`
              : 'Run Gemini analysis to classify'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => hasAnalyzed && onOpenExplorerWithFilter({ sentiment: 'positive' })}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Positive sentiment</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
            {hasAnalyzed ? `${positivePct}%` : '—'}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {hasAnalyzed
              ? `${metrics.positive} positive · ${metrics.neutral} neutral (${neutralPct}%)`
              : 'Run Gemini analysis to classify'}
          </p>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Average rating</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
            {metrics.avgRating !== null ? metrics.avgRating.toFixed(2) : '—'}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {metrics.avgRating !== null ? 'Scale 1–5 from dataset ratings' : 'No ratings provided'}
          </p>
        </div>
      </section>

      {/* Primary charts row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Sentiment distribution */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Sentiment distribution</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {hasAnalyzed
                  ? `Classified across ${metrics.analyzedCount} records via Gemini`
                  : 'Waiting for first Gemini classification pass'}
              </p>
            </div>
          </div>

          <div className="mt-4 flex-1 flex flex-col sm:flex-row items-center gap-4 min-h-[210px]">
            <div className="w-44 h-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sentimentChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={72}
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
                { name: 'Positive', value: metrics.positive, color: 'bg-emerald-600' },
                { name: 'Neutral', value: metrics.neutral, color: 'bg-slate-500' },
                { name: 'Negative', value: metrics.negative, color: 'bg-rose-600' },
                ...(metrics.unanalyzedCount > 0
                  ? [{ name: 'Unanalyzed', value: metrics.unanalyzedCount, color: 'bg-slate-300' }]
                  : []),
              ].map((item) => {
                const pct = metrics.total > 0 ? Math.round((item.value / metrics.total) * 100) : 0;
                return (
                  <div key={item.name} className="py-2 flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-2 text-slate-700">
                      <span className={`w-2.5 h-2.5 rounded-sm ${item.color}`} />
                      {item.name}
                    </span>
                    <span className="tabular-nums text-slate-900 font-medium">
                      {item.value}
                      <span className="text-slate-400 font-normal ml-1.5">{pct}%</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Feedback volume trend */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Feedback volume by week</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Weekly submission volume derived from record dates
              </p>
            </div>
          </div>

          <div className="mt-4 h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.timeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="volumeFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  name="Total feedback"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  fill="url(#volumeFill)"
                />
                {hasAnalyzed && (
                  <Area
                    type="monotone"
                    dataKey="negative"
                    name="Negative"
                    stroke="#dc2626"
                    strokeWidth={1.75}
                    fillOpacity={0}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Issues & Feature Requests row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Most reported issues / source breakdown */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {hasAnalyzed ? 'Most reported issue areas' : 'Feedback volume by source'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {hasAnalyzed
                  ? 'Negative feedback grouped by Gemini topic'
                  : 'Channel breakdown ready before analysis'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              Explore
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={
                  hasAnalyzed && metrics.topIssueCategories.length > 0
                    ? metrics.topIssueCategories.slice(0, 6)
                    : metrics.sources.slice(0, 6)
                }
                layout="vertical"
                margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={132}
                  tick={{ fontSize: 12, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="count"
                  name={hasAnalyzed ? 'Negative mentions' : 'Records'}
                  fill={hasAnalyzed ? '#1e3a8a' : '#2563eb'}
                  radius={[0, 4, 4, 0]}
                  barSize={18}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top feature requests */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Top feature requests</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {insights && insights.topFeatureRequests.length > 0
                  ? 'Synthesized by Gemini from cited customer feedback'
                  : 'Extracted from uploaded feedback records'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('prioritisation')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              Prioritise
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {insights && insights.topFeatureRequests.length > 0 ? (
            <ul className="divide-y divide-slate-100 flex-1">
              {insights.topFeatureRequests.slice(0, 5).map((req, idx) => (
                <li key={idx} className="py-2.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{req.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{req.category}</p>
                  </div>
                  <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                    {req.evidenceIds.length}{' '}
                    {req.evidenceIds.length === 1 ? 'mention' : 'mentions'}
                  </span>
                </li>
              ))}
            </ul>
          ) : metrics.topFeaturePhrases.length > 0 ? (
            <ul className="divide-y divide-slate-100 flex-1">
              {metrics.topFeaturePhrases.slice(0, 5).map((item, idx) => (
                <li key={idx} className="py-2.5 flex items-center justify-between gap-4">
                  <p className="text-sm text-slate-800 truncate">{item.name}</p>
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    {item.count}x
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm text-slate-600">
                {hasAnalyzed
                  ? 'Generate dataset insights to consolidate recurring feature requests.'
                  : 'Run Gemini analysis to surface feature requests from customer comments.'}
              </p>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={hasAnalyzed ? () => onNavigate('insights') : onRunFullAnalysis}
                className="mt-3 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
              >
                {hasAnalyzed ? 'Go to Insights' : 'Run analysis now'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Bottom row: Key AI insights + Recent activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Key AI insights */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Key AI-generated insights</h2>
              <p className="text-xs text-slate-500 mt-0.5">Grounded strictly in uploaded feedback</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('insights')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              View report
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {insights && insights.keyInsights.length > 0 ? (
            <ul className="divide-y divide-slate-100 flex-1">
              {insights.keyInsights.slice(0, 4).map((ins, idx) => (
                <li key={idx} className="py-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                    <span>{ins.category}</span>
                    <span className="tabular-nums">{ins.evidenceIds.length} sources</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900">{ins.title}</p>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{ins.summary}</p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm text-slate-600 max-w-xs">
                No AI synthesis has been run yet. Click Analyze with Gemini to generate
                evidence-backed takeaways.
              </p>
            </div>
          )}
        </div>

        {/* Recent feedback activity */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent feedback activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">Latest entries sorted by feedback date</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              All records
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-3 font-medium">Feedback</th>
                  <th className="py-2 px-3 font-medium whitespace-nowrap">Source</th>
                  <th className="py-2 px-3 font-medium whitespace-nowrap">Sentiment</th>
                  <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    onClick={() => onInspectRecord(rec)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 pr-3 max-w-[300px]">
                      <p className="text-slate-800 truncate">{rec.text}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {rec.analysis?.category ?? 'Pending classification'}
                        {rec.isSample ? ' · Sample' : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {rec.source}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-xs whitespace-nowrap font-medium ${sentimentTextColor(
                        rec.analysis?.sentiment
                      )}`}
                    >
                      {sentimentLabel(rec.analysis?.sentiment)}
                    </td>
                    <td className="py-2.5 pl-3 text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                      {formatShortDate(rec.date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
