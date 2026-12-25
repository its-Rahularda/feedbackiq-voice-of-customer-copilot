import { useMemo, useState } from 'react';
import { Search, Download, X, Trash2, Loader2, Play } from 'lucide-react';
import type { FeedbackRecord } from '../types/feedback';
import {
  formatShortDate,
  sentimentLabel,
  sentimentTextColor,
  urgencyLabel,
  urgencyTextColor,
} from '../utils/metrics';
import { exportAnalyzedCsv } from '../utils/csv';

interface ExplorerViewProps {
  records: FeedbackRecord[];
  initialSentimentFilter?: string;
  initialCategoryFilter?: string;
  selectedRecord: FeedbackRecord | null;
  onSelectRecord: (record: FeedbackRecord | null) => void;
  onDeleteRecord: (id: string) => void;
  onAnalyzeSingle: (record: FeedbackRecord) => Promise<void>;
  onNavigateUpload: () => void;
}

export function ExplorerView({
  records,
  initialSentimentFilter = 'all',
  initialCategoryFilter = 'all',
  selectedRecord,
  onSelectRecord,
  onDeleteRecord,
  onAnalyzeSingle,
  onNavigateUpload,
}: ExplorerViewProps) {
  const [query, setQuery] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState(initialSentimentFilter);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryFilter);
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [singleError, setSingleError] = useState<string | null>(null);

  const sources = useMemo(
    () => Array.from(new Set(records.map((r) => r.source))).sort(),
    [records]
  );

  const categories = useMemo(
    () =>
      Array.from(
        new Set(
          records
            .map((r) => r.analysis?.category)
            .filter((c): c is string => Boolean(c))
        )
      ).sort(),
    [records]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...records]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((rec) => {
        if (sentimentFilter !== 'all') {
          if (sentimentFilter === 'unanalyzed') {
            if (rec.analysis) return false;
          } else if (rec.analysis?.sentiment !== sentimentFilter) {
            return false;
          }
        }
        if (sourceFilter !== 'all' && rec.source !== sourceFilter) return false;
        if (categoryFilter !== 'all' && rec.analysis?.category !== categoryFilter) return false;
        if (urgencyFilter !== 'all' && rec.analysis?.urgency !== urgencyFilter) return false;

        if (q) {
          const haystack = [
            rec.id,
            rec.text,
            rec.source,
            rec.customer ?? '',
            rec.analysis?.category ?? '',
            rec.analysis?.summary ?? '',
            ...(rec.analysis?.themes ?? []),
            ...(rec.analysis?.painPoints ?? []),
            ...(rec.analysis?.featureRequests ?? []),
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });
  }, [records, query, sentimentFilter, sourceFilter, categoryFilter, urgencyFilter]);

  const activeFiltersCount =
    (sentimentFilter !== 'all' ? 1 : 0) +
    (sourceFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (urgencyFilter !== 'all' ? 1 : 0) +
    (query.trim() ? 1 : 0);

  const handleAnalyzeOne = async (record: FeedbackRecord) => {
    setAnalyzingId(record.id);
    setSingleError(null);
    try {
      await onAnalyzeSingle(record);
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Unable to analyze record.');
    } finally {
      setAnalyzingId(null);
    }
  };

  if (records.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">Your feedback explorer is empty</h2>
        <p className="mt-2 text-sm text-slate-600">
          Upload a CSV file or load the sample dataset to search, filter, and inspect AI
          classifications alongside original customer feedback.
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

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main table column */}
      <div className={selectedRecord ? 'xl:col-span-8 space-y-4' : 'xl:col-span-12 space-y-4'}>
        {/* Filter bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search feedback text, themes, categories, or customer..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 rounded-lg text-slate-900 placeholder:text-slate-400"
              />
            </div>

            <button
              type="button"
              onClick={() => exportAnalyzedCsv(filtered)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export filtered CSV
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by sentiment"
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All sentiments</option>
              <option value="negative">Negative</option>
              <option value="neutral">Neutral</option>
              <option value="positive">Positive</option>
              <option value="unanalyzed">Unanalyzed</option>
            </select>

            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All sources</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by urgency"
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All urgencies</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSentimentFilter('all');
                  setSourceFilter('all');
                  setCategoryFilter('all');
                  setUrgencyFilter('all');
                }}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 px-2 py-1 cursor-pointer"
              >
                Reset filters ({activeFiltersCount})
              </button>
            )}

            <span className="ml-auto text-xs text-slate-500 tabular-nums">
              Showing {filtered.length} of {records.length}
            </span>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-medium">Original feedback</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Category</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Sentiment</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Urgency</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Source</th>
                  <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Rating</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 px-4 text-center text-sm text-slate-500">
                      No feedback records match your current filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((rec) => {
                    const isSelected = selectedRecord?.id === rec.id;
                    return (
                      <tr
                        key={rec.id}
                        onClick={() => {
                          setSingleError(null);
                          onSelectRecord(isSelected ? null : rec);
                        }}
                        className={`transition-colors cursor-pointer ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 max-w-[360px]">
                          <p className="text-slate-900 line-clamp-2 leading-snug">{rec.text}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            <span className="font-mono">{rec.id}</span>
                            {rec.customer ? ` · ${rec.customer}` : ''}
                            {rec.isSample ? ' · Sample' : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                          {rec.analysis?.category ?? '—'}
                        </td>
                        <td
                          className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${sentimentTextColor(
                            rec.analysis?.sentiment
                          )}`}
                        >
                          {sentimentLabel(rec.analysis?.sentiment)}
                        </td>
                        <td
                          className={`py-3 px-3 text-xs whitespace-nowrap ${urgencyTextColor(
                            rec.analysis?.urgency
                          )}`}
                        >
                          {urgencyLabel(rec.analysis?.urgency)}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {rec.source}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 text-right tabular-nums whitespace-nowrap">
                          {rec.rating !== null ? `${rec.rating}/5` : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                          {formatShortDate(rec.date)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Record inspection side panel */}
      {selectedRecord && (
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 xl:sticky xl:top-20 space-y-5">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <p className="text-xs font-mono text-slate-500">
                {selectedRecord.id}
                {selectedRecord.isSample ? ' · Sample data' : ''}
              </p>
              <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                {selectedRecord.analysis?.category ?? 'Feedback record'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectRecord(null)}
              aria-label="Close record detail"
              className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Original feedback */}
          <div>
            <p className="text-xs font-medium text-slate-500 mb-1.5">Original feedback</p>
            <p className="text-sm text-slate-900 leading-relaxed bg-slate-50 border border-slate-200/80 rounded-lg p-3.5">
              {selectedRecord.text}
            </p>
            <p className="mt-2 text-xs text-slate-500 tabular-nums">
              {selectedRecord.source} · {formatShortDate(selectedRecord.date)}
              {selectedRecord.customer ? ` · ${selectedRecord.customer}` : ''}
              {selectedRecord.rating !== null ? ` · Rating ${selectedRecord.rating}/5` : ''}
            </p>
          </div>

          {/* AI classification breakdown */}
          {selectedRecord.analysis ? (
            <div className="space-y-4 pt-3 border-t border-slate-100">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">Sentiment</span>
                  <span
                    className={`font-semibold mt-0.5 block ${sentimentTextColor(
                      selectedRecord.analysis.sentiment
                    )}`}
                  >
                    {sentimentLabel(selectedRecord.analysis.sentiment)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Urgency</span>
                  <span
                    className={`mt-0.5 block ${urgencyTextColor(selectedRecord.analysis.urgency)}`}
                  >
                    {urgencyLabel(selectedRecord.analysis.urgency)}
                  </span>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500">AI summary</p>
                <p className="text-sm text-slate-800 mt-1 leading-relaxed">
                  {selectedRecord.analysis.summary}
                </p>
              </div>

              {selectedRecord.analysis.themes.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-500">Recurring themes</p>
                  <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                    {selectedRecord.analysis.themes.join(' · ')}
                  </p>
                </div>
              )}

              {selectedRecord.analysis.painPoints.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-1">Pain points</p>
                  <ul className="space-y-1 text-xs text-slate-800 list-disc pl-4">
                    {selectedRecord.analysis.painPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedRecord.analysis.featureRequests.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-1">Feature requests</p>
                  <ul className="space-y-1 text-xs text-slate-800 list-disc pl-4">
                    {selectedRecord.analysis.featureRequests.map((req, i) => (
                      <li key={i}>{req}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs text-slate-600 mb-3">
                This record has not been classified by Gemini yet.
              </p>
              <button
                type="button"
                disabled={analyzingId === selectedRecord.id}
                onClick={() => void handleAnalyzeOne(selectedRecord)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors cursor-pointer"
              >
                {analyzingId === selectedRecord.id ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" />
                    Analyze this record
                  </>
                )}
              </button>
            </div>
          )}

          {singleError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {singleError}
            </p>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            {selectedRecord.analysis && (
              <button
                type="button"
                disabled={analyzingId === selectedRecord.id}
                onClick={() => void handleAnalyzeOne(selectedRecord)}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
              >
                {analyzingId === selectedRecord.id ? 'Re-analyzing...' : 'Re-analyze with Gemini'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteRecord(selectedRecord.id)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 hover:text-rose-800 ml-auto cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
