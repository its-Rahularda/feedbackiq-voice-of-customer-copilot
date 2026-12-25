import { useRef, useState } from 'react';
import { Upload, Download, AlertCircle, CheckCircle2, FileSpreadsheet, Trash2 } from 'lucide-react';
import type { CsvColumnMapping, FeedbackRecord, ParsedCsvPreview } from '../types/feedback';
import {
  autoDetectMapping,
  buildRecordsFromCsv,
  downloadSampleCsv,
  parseCsvFile,
  type ValidationOutcome,
} from '../utils/csv';

interface UploadViewProps {
  existingCount: number;
  unanalyzedCount: number;
  hasSampleRecords: boolean;
  hasResults: boolean;
  isAnalyzing: boolean;
  analysisProgress: { completed: number; total: number; stage: string; percent: number } | null;
  onImportRecords: (records: FeedbackRecord[], mode: 'replace' | 'append') => void;
  onRunFullAnalysis: () => void;
  onViewResults: () => void;
  onLoadSampleData: () => void;
  onClearAll: () => void;
}

export function UploadView({
  existingCount,
  unanalyzedCount,
  hasSampleRecords,
  hasResults,
  isAnalyzing,
  analysisProgress,
  onImportRecords,
  onRunFullAnalysis,
  onViewResults,
  onLoadSampleData,
  onClearAll,
}: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedCsvPreview | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    text: '',
    source: '',
    date: '',
    rating: '',
    customer: '',
  });
  const [importMode, setImportMode] = useState<'replace' | 'append'>(
    hasSampleRecords || existingCount === 0 ? 'replace' : 'append'
  );
  const [outcome, setOutcome] = useState<(ValidationOutcome & { mode: 'replace' | 'append'; fileName: string }) | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setOutcome(null);
    try {
      const parsed = await parseCsvFile(file);
      const detected = autoDetectMapping(parsed.headers);
      setPreview(parsed);
      setMapping(detected);
      setImportMode(hasSampleRecords || existingCount === 0 ? 'replace' : 'append');
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleConfirmImport = () => {
    if (!preview) return;
    const result = buildRecordsFromCsv(
      preview,
      mapping,
      importMode === 'append' ? existingCount + 1 : 1
    );
    if (result.records.length > 0) {
      onImportRecords(result.records, importMode);
      setOutcome({ ...result, mode: importMode, fileName: preview.fileName });
      setPreview(null);
    } else {
      setOutcome({ ...result, mode: importMode, fileName: preview.fileName });
    }
  };

  const liveValidation = preview
    ? buildRecordsFromCsv(preview, mapping, importMode === 'append' ? existingCount + 1 : 1)
    : null;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header actions & template download */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Import customer feedback CSV</h2>
            <p className="text-sm text-slate-600 mt-1">
              Upload exports from Zendesk, Intercom, App Store, G2, or surveys. Supports columns such
              as feedback, review, comment, source, date, and rating.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download sample CSV
            </button>
            <button
              type="button"
              onClick={onLoadSampleData}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Load demo dataset (32)
            </button>
          </div>
        </div>

        {/* Post-import confirmation & direct next step */}
        {outcome && outcome.records.length > 0 && (
          <div className="mt-6 rounded-xl bg-emerald-50 border border-emerald-200 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-emerald-950">
                  Successfully imported {outcome.records.length} feedback{' '}
                  {outcome.records.length === 1 ? 'record' : 'records'}
                </h3>
                <p className="text-sm text-emerald-900 mt-1">
                  From <span className="font-medium">{outcome.fileName}</span>
                  {outcome.mode === 'append'
                    ? ` · Total workspace records: ${existingCount}`
                    : ' · Replaced previous dataset'}
                  {outcome.skippedRows > 0
                    ? ` · Skipped ${outcome.skippedRows} empty or invalid row(s)`
                    : ''}
                  .
                </p>
                {outcome.warnings.length > 0 && (
                  <p className="text-xs text-amber-800 mt-1">
                    Note: {outcome.warnings[0]}
                    {outcome.warnings.length > 1
                      ? ` (+${outcome.warnings.length - 1} more warning(s))`
                      : ''}
                  </p>
                )}
              </div>
            </div>

            {isAnalyzing && analysisProgress ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs font-medium text-emerald-950">
                  <span>{analysisProgress.stage}</span>
                  <span className="tabular-nums">{analysisProgress.percent}%</span>
                </div>
                <div className="h-2 bg-emerald-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 rounded-full transition-all duration-300"
                    style={{ width: `${analysisProgress.percent}%` }}
                  />
                </div>
                <p className="text-xs text-emerald-900">
                  You will be taken automatically to the Insights page once analysis completes.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onRunFullAnalysis}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Analyze {unanalyzedCount > 0 ? unanalyzedCount : existingCount} records with Gemini
                </button>
                {hasResults && (
                  <button
                    type="button"
                    onClick={onViewResults}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    View Analysis Results
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOutcome(null);
                    inputRef.current?.click();
                  }}
                  className="text-xs font-medium text-emerald-900 hover:underline px-2 py-1.5 cursor-pointer"
                >
                  Import another CSV
                </button>
              </div>
            )}
          </div>
        )}

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`mt-6 border border-dashed rounded-xl px-6 py-12 text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-blue-600 bg-blue-50/50'
              : 'border-slate-300 hover:border-blue-500 bg-slate-50/60'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleFile(file);
                e.target.value = '';
              }
            }}
          />
          <Upload className="w-6 h-6 text-slate-500 mx-auto" />
          <p className="mt-3 text-sm font-medium text-slate-900">
            Drop a CSV file here, or click to browse
          </p>
          <p className="mt-1 text-xs text-slate-500">
            UTF-8 CSV up to 5 MB · First 250 valid rows imported per upload
          </p>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {outcome && outcome.records.length === 0 && (
          <div className="mt-4 flex items-start gap-2.5 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {outcome.errors[0] || 'No valid feedback rows were found in the uploaded CSV.'}
            </span>
          </div>
        )}
      </div>

      {/* Column mapping & validation preview */}
      {preview && liveValidation && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">{preview.fileName}</h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {preview.rows.length} rows detected · {preview.headers.length} columns
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setOutcome(null);
              }}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Choose different file
            </button>
          </div>

          {/* Field mapping dropdowns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {(
              [
                { key: 'text', label: 'Feedback text *', required: true },
                { key: 'source', label: 'Source / channel', required: false },
                { key: 'date', label: 'Date', required: false },
                { key: 'rating', label: 'Rating (0–10)', required: false },
                { key: 'customer', label: 'Customer / author', required: false },
              ] as const
            ).map((field) => (
              <label key={field.key} className="block">
                <span className="text-xs font-medium text-slate-700">{field.label}</span>
                <select
                  value={mapping[field.key]}
                  onChange={(e) =>
                    setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className="mt-1.5 w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-blue-600"
                >
                  <option value="">{field.required ? 'Select column...' : 'None'}</option>
                  {preview.headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {/* Validation feedback */}
          {(liveValidation.errors.length > 0 || liveValidation.warnings.length > 0) && (
            <div className="space-y-2">
              {liveValidation.errors.length > 0 && (
                <div className="px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                  <p className="font-semibold">Validation issues ({liveValidation.skippedRows} row(s) skipped)</p>
                  {liveValidation.errors.map((err, i) => (
                    <p key={i}>{err}</p>
                  ))}
                </div>
              )}
              {liveValidation.warnings.length > 0 && (
                <div className="px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">Warnings</p>
                  {liveValidation.warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Data preview table */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3 font-medium">Feedback</th>
                  <th className="py-2 px-3 font-medium whitespace-nowrap">Source</th>
                  <th className="py-2 px-3 font-medium whitespace-nowrap">Date</th>
                  <th className="py-2 px-3 font-medium text-right whitespace-nowrap">Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {liveValidation.records.slice(0, 5).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 px-3 text-slate-800 max-w-md truncate">{r.text}</td>
                    <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{r.source}</td>
                    <td className="py-2 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                      {r.date}
                    </td>
                    <td className="py-2 px-3 text-slate-600 text-right tabular-nums whitespace-nowrap">
                      {r.rating ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Import mode & submit */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  importMode === 'replace'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Replace existing dataset
              </button>
              <button
                type="button"
                onClick={() => setImportMode('append')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  importMode === 'append'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Append to existing ({existingCount})
              </button>
            </div>

            <button
              type="button"
              disabled={liveValidation.records.length === 0}
              onClick={handleConfirmImport}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import {liveValidation.records.length} valid records
            </button>
          </div>
        </div>
      )}

      {/* Workspace management */}
      {existingCount > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-slate-700">
            Currently storing{' '}
            <span className="font-semibold text-slate-900 tabular-nums">{existingCount}</span>{' '}
            records locally in your browser
            {hasSampleRecords ? ' (includes synthetic sample data).' : '.'}
          </div>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear workspace
          </button>
        </div>
      )}
    </div>
  );
}
