import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Loader2, RefreshCw, Info } from 'lucide-react';
import type { DatasetInsights, FeedbackRecord, PriorityWeights } from '../types/feedback';
import { DEFAULT_PRIORITY_WEIGHTS } from '../services/storage/feedbackRepository';
import { calculatePriorityScore, normalizeWeights } from '../utils/metrics';
import { EvidenceQuoteList } from './EvidenceQuoteList';

interface PrioritisationViewProps {
  records: FeedbackRecord[];
  insights: DatasetInsights | null;
  weights: PriorityWeights;
  isGenerating: boolean;
  onChangeWeights: (weights: PriorityWeights) => void;
  onGenerateInsights: () => void;
  onInspectRecord: (record: FeedbackRecord) => void;
  onNavigateUpload: () => void;
}

export function PrioritisationView({
  records,
  insights,
  weights,
  isGenerating,
  onChangeWeights,
  onGenerateInsights,
  onInspectRecord,
  onNavigateUpload,
}: PrioritisationViewProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | 'issue' | 'feature_request'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const recordMap = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);
  const normalized = normalizeWeights(weights);

  const rankedItems = useMemo(() => {
    if (!insights) return [];
    return insights.prioritizedItems
      .filter((item) => (typeFilter === 'all' ? true : item.type === typeFilter))
      .map((item) => ({
        ...item,
        score: calculatePriorityScore(item, weights),
      }))
      .sort((a, b) => b.score - a.score);
  }, [insights, typeFilter, weights]);

  if (records.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">No feedback loaded</h2>
        <p className="mt-2 text-sm text-slate-600">
          Upload a CSV file or load the sample dataset first to compute transparent prioritisation
          scores.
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

  if (!insights || insights.prioritizedItems.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-xl font-semibold text-slate-900">Build your priority ranking</h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Run Gemini insights synthesis to score recurring issues and feature requests across
          frequency, severity, customer impact, and recency trend.
        </p>
        <button
          type="button"
          disabled={isGenerating}
          onClick={onGenerateInsights}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors cursor-pointer"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Scoring feedback...
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4" />
              Generate prioritisation scores
            </>
          )}
        </button>
      </div>
    );
  }

  const sliderConfigs: Array<{
    key: keyof PriorityWeights;
    label: string;
    desc: string;
  }> = [
    { key: 'frequency', label: 'Frequency', desc: 'How often it appears in the dataset' },
    { key: 'severity', label: 'Severity', desc: 'Workflow blocker or churn risk' },
    { key: 'impact', label: 'Impact', desc: 'Breadth of customer value if solved' },
    { key: 'trend', label: 'Trend', desc: 'Recent momentum vs older records' },
  ];

  return (
    <div className="space-y-6">
      {/* Estimate disclaimer */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-start gap-3">
        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">Directional estimates only:</span>{' '}
          Component scores (0–100) are AI-derived estimates from your uploaded feedback dataset—not
          validated revenue, ARR, or retention metrics. Use them to structure product discussions,
          not as final business cases.
        </p>
      </div>

      {/* Formula & weight sliders */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Transparent scoring formula</h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              Priority = (Freq × {Math.round(normalized.frequency * 100)}%) + (Sev ×{' '}
              {Math.round(normalized.severity * 100)}%) + (Imp ×{' '}
              {Math.round(normalized.impact * 100)}%) + (Trend ×{' '}
              {Math.round(normalized.trend * 100)}%)
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeWeights({ ...DEFAULT_PRIORITY_WEIGHTS })}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset weights
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-1">
          {sliderConfigs.map((cfg) => (
            <label key={cfg.key} className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">{cfg.label}</span>
                <span className="font-mono text-blue-700 font-medium tabular-nums">
                  {Math.round(normalized[cfg.key] * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={weights[cfg.key]}
                onChange={(e) =>
                  onChangeWeights({
                    ...weights,
                    [cfg.key]: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-700 cursor-pointer"
              />
              <span className="block text-[11px] text-slate-500">{cfg.desc}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Filter & ranked table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { value: 'all', label: 'All items' },
                { value: 'issue', label: 'Issues' },
                { value: 'feature_request', label: 'Feature requests' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setTypeFilter(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === tab.value
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={onGenerateInsights}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Re-score dataset
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              {/* Header row */}
              <div className="grid grid-cols-[52px_minmax(240px,1fr)_96px_64px_64px_72px_64px_92px] items-center bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <div className="py-3 px-4">Rank</div>
                <div className="py-3 px-3">Opportunity / Issue</div>
                <div className="py-3 px-3 text-right whitespace-nowrap">Est. Score</div>
                <div className="py-3 px-3 text-right whitespace-nowrap">Freq</div>
                <div className="py-3 px-3 text-right whitespace-nowrap">Sev</div>
                <div className="py-3 px-3 text-right whitespace-nowrap">Impact</div>
                <div className="py-3 px-3 text-right whitespace-nowrap">Trend</div>
                <div className="py-3 px-4 text-right whitespace-nowrap">Evidence</div>
              </div>

              {/* Data rows */}
              <div className="divide-y divide-slate-100 text-sm">
                {rankedItems.map((item, idx) => {
                  const isOpen = expandedId === item.id;
                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : item.id)}
                        className={`w-full text-left transition-colors cursor-pointer ${
                          isOpen ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="grid grid-cols-[52px_minmax(240px,1fr)_96px_64px_64px_72px_64px_92px] items-center">
                          <div className="py-3.5 px-4 text-xs font-mono text-slate-500 tabular-nums">
                            #{idx + 1}
                          </div>
                          <div className="py-3.5 px-3 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-900 truncate">
                                {item.title}
                              </span>
                              {isOpen ? (
                                <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {item.type === 'issue' ? 'Customer issue' : 'Feature request'} ·{' '}
                              {item.category}
                            </p>
                          </div>
                          <div className="py-3.5 px-3 text-right">
                            <span className="text-base font-semibold text-navy-900 tabular-nums">
                              {item.score}
                            </span>
                            <span className="text-[11px] text-slate-400 ml-0.5">/100</span>
                          </div>
                          <div className="py-3.5 px-3 text-right text-xs font-mono text-slate-700 tabular-nums">
                            {item.frequency}
                          </div>
                          <div className="py-3.5 px-3 text-right text-xs font-mono text-slate-700 tabular-nums">
                            {item.severity}
                          </div>
                          <div className="py-3.5 px-3 text-right text-xs font-mono text-slate-700 tabular-nums">
                            {item.impact}
                          </div>
                          <div className="py-3.5 px-3 text-right text-xs font-mono text-slate-700 tabular-nums">
                            {item.trend}
                          </div>
                          <div className="py-3.5 px-4 text-right text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {item.evidenceIds.length}{' '}
                            {item.evidenceIds.length === 1 ? 'record' : 'records'}
                          </div>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-6 pb-5 pt-3 bg-slate-50/60 border-t border-slate-100 space-y-4">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            {[
                              { label: 'Frequency', value: item.frequency, w: normalized.frequency },
                              { label: 'Severity', value: item.severity, w: normalized.severity },
                              { label: 'Impact', value: item.impact, w: normalized.impact },
                              { label: 'Trend', value: item.trend, w: normalized.trend },
                            ].map((part) => (
                              <div key={part.label}>
                                <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                                  <span>{part.label}</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {part.value} (×{Math.round(part.w * 100)}%)
                                  </span>
                                </div>
                                <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-blue-700 rounded-full"
                                    style={{ width: `${part.value}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          <div>
                            <p className="text-xs font-medium text-slate-500">
                              Estimate rationale
                            </p>
                            <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                              {item.rationale}
                            </p>
                          </div>

                          <EvidenceQuoteList
                            evidenceIds={item.evidenceIds}
                            recordMap={recordMap}
                            defaultExpanded
                            onInspectRecord={onInspectRecord}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
