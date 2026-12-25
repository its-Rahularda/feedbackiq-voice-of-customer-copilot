import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { FeedbackRecord } from '../types/feedback';
import { formatShortDate, sentimentLabel, sentimentTextColor } from '../utils/metrics';

interface EvidenceQuoteListProps {
  evidenceIds: string[];
  recordMap: Map<string, FeedbackRecord>;
  label?: string;
  defaultExpanded?: boolean;
  onInspectRecord?: (record: FeedbackRecord) => void;
}

export function EvidenceQuoteList({
  evidenceIds,
  recordMap,
  label = 'Supporting feedback',
  defaultExpanded = false,
  onInspectRecord,
}: EvidenceQuoteListProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const matchedRecords = evidenceIds
    .map((id) => recordMap.get(id))
    .filter((r): r is FeedbackRecord => Boolean(r));

  if (matchedRecords.length === 0) return null;

  return (
    <div className="pt-3 border-t border-slate-100">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 transition-colors cursor-pointer"
      >
        <span>
          {label} ({matchedRecords.length})
        </span>
        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {expanded && (
        <ul className="mt-3 divide-y divide-slate-100 bg-slate-50/70 rounded-lg border border-slate-200/70">
          {matchedRecords.map((rec) => (
            <li key={rec.id} className="px-3.5 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono text-slate-700">{rec.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{rec.source}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatShortDate(rec.date)}</span>
                  {rec.rating !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{rec.rating}/5</span>
                    </>
                  )}
                  {rec.analysis && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className={sentimentTextColor(rec.analysis.sentiment)}>
                        {sentimentLabel(rec.analysis.sentiment)}
                      </span>
                    </>
                  )}
                </div>
                {onInspectRecord && (
                  <button
                    type="button"
                    onClick={() => onInspectRecord(rec)}
                    className="text-blue-700 hover:text-blue-800 font-medium whitespace-nowrap cursor-pointer"
                  >
                    Open record
                  </button>
                )}
              </div>
              <p className="text-sm text-slate-800 leading-relaxed">&ldquo;{rec.text}&rdquo;</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
