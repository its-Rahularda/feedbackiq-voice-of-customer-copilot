import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Upload,
  Table2,
  Lightbulb,
  SlidersHorizontal,
  MessageSquareText,
  Play,
  Loader2,
  Menu,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type {
  CopilotMessage,
  DatasetInsights,
  FeedbackRecord,
  NavView,
  PriorityWeights,
} from './types/feedback';
import {
  DEFAULT_PRIORITY_WEIGHTS,
  feedbackRepository,
} from './services/storage/feedbackRepository';
import { getSampleFeedbackRecords } from './services/sampleData';
import {
  analyzeFeedbackRecords,
  askCopilot,
  generateDatasetInsights,
} from './services/api';
import { DashboardView } from './components/DashboardView';
import { UploadView } from './components/UploadView';
import { ExplorerView } from './components/ExplorerView';
import { InsightsView } from './components/InsightsView';
import { PrioritisationView } from './components/PrioritisationView';
import { CopilotView } from './components/CopilotView';

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Overview dashboard',
    subtitle: 'Voice of Customer summary and key trends',
    icon: LayoutDashboard,
  },
  {
    id: 'upload',
    label: 'Upload CSV',
    title: 'Upload & import',
    subtitle: 'Import customer feedback CSV files or load sample data',
    icon: Upload,
  },
  {
    id: 'explorer',
    label: 'Explorer',
    title: 'Feedback explorer',
    subtitle: 'Search, filter, and inspect original feedback alongside AI tags',
    icon: Table2,
  },
  {
    id: 'insights',
    label: 'Insights',
    title: 'Customer insights',
    subtitle: 'Recurring complaints, patterns, and evidence-backed recommendations',
    icon: Lightbulb,
  },
  {
    id: 'prioritisation',
    label: 'Prioritisation',
    title: 'Prioritisation matrix',
    subtitle: 'Transparent component scoring for issues and feature requests',
    icon: SlidersHorizontal,
  },
  {
    id: 'copilot',
    label: 'AI Copilot',
    title: 'AI Copilot',
    subtitle: 'Ask grounded questions directly against your uploaded feedback',
    icon: MessageSquareText,
  },
];

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [records, setRecords] = useState<FeedbackRecord[]>([]);
  const [insights, setInsights] = useState<DatasetInsights | null>(null);
  const [chatHistory, setChatHistory] = useState<CopilotMessage[]>([]);
  const [priorityWeights, setPriorityWeights] = useState<PriorityWeights>(
    DEFAULT_PRIORITY_WEIGHTS
  );

  const [selectedRecord, setSelectedRecord] = useState<FeedbackRecord | null>(null);
  const [explorerPreset, setExplorerPreset] = useState<{
    key: number;
    sentiment?: string;
    category?: string;
  }>({ key: 0 });

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<{
    completed: number;
    total: number;
    stage: string;
    percent: number;
  } | null>(null);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [isCopilotThinking, setIsCopilotThinking] = useState(false);

  const [globalError, setGlobalError] = useState<string | null>(null);
  const [errorCanRetry, setErrorCanRetry] = useState(false);
  const [analysisSuccess, setAnalysisSuccess] = useState<{
    count: number;
    partial: boolean;
  } | null>(null);
  const [copilotError, setCopilotError] = useState<string | null>(null);

  // Synchronous ref locks prevent duplicate requests from rapid clicks before re-render
  const analysisInFlightRef = useRef(false);
  const insightsInFlightRef = useRef(false);
  const copilotInFlightRef = useRef(false);

  // Hydrate workspace from repository (localStorage MVP; Supabase-ready interface)
  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await feedbackRepository.loadWorkspace();
      if (!active) return;
      if (saved.records.length === 0 && !saved.lastUpdatedAt) {
        const samples = getSampleFeedbackRecords();
        setRecords(samples);
        await feedbackRepository.saveRecords(samples);
      } else {
        setRecords(saved.records);
      }
      setInsights(saved.insights);
      setChatHistory(saved.chatHistory);
      setPriorityWeights(saved.priorityWeights);
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const persistRecords = (next: FeedbackRecord[]) => {
    setRecords(next);
    void feedbackRepository.saveRecords(next);
  };

  const persistInsights = (next: DatasetInsights | null) => {
    setInsights(next);
    void feedbackRepository.saveInsights(next);
  };

  const persistChat = (next: CopilotMessage[]) => {
    setChatHistory(next);
    void feedbackRepository.saveChatHistory(next);
  };

  const persistWeights = (next: PriorityWeights) => {
    setPriorityWeights(next);
    void feedbackRepository.savePriorityWeights(next);
  };

  const unanalyzedCount = records.filter((r) => !r.analysis).length;
  const hasSampleRecords = records.some((r) => r.isSample);
  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];

  const handleImportRecords = (imported: FeedbackRecord[], mode: 'replace' | 'append') => {
    setGlobalError(null);
    setErrorCanRetry(false);
    setAnalysisSuccess(null);
    const nextRecords = mode === 'replace' ? imported : [...imported, ...records];
    persistRecords(nextRecords);
    if (mode === 'replace') {
      persistInsights(null);
      persistChat([]);
      setSelectedRecord(null);
    }
  };

  const handleLoadSampleData = () => {
    setGlobalError(null);
    setErrorCanRetry(false);
    setAnalysisSuccess(null);
    const samples = getSampleFeedbackRecords();
    persistRecords(samples);
    persistInsights(null);
    persistChat([]);
    setSelectedRecord(null);
    setActiveView('dashboard');
  };

  const handleClearWorkspace = () => {
    setGlobalError(null);
    setErrorCanRetry(false);
    setAnalysisSuccess(null);
    setCopilotError(null);
    setRecords([]);
    setInsights(null);
    setChatHistory([]);
    setSelectedRecord(null);
    void feedbackRepository.clearWorkspace().then(() => {
      // Save an empty timestamped state so sample data doesn't immediately respawn on reload
      void feedbackRepository.saveWorkspace({
        records: [],
        insights: null,
        chatHistory: [],
        priorityWeights: { ...DEFAULT_PRIORITY_WEIGHTS },
        lastUpdatedAt: new Date().toISOString(),
      });
    });
  };

  const handleRunFullAnalysis = async () => {
    if (records.length === 0 || analysisInFlightRef.current) return;
    analysisInFlightRef.current = true;
    setGlobalError(null);
    setErrorCanRetry(false);
    setAnalysisSuccess(null);
    setIsAnalyzing(true);

    try {
      const pending = records.filter((r) => !r.analysis);
      const targets = pending.length > 0 ? pending : records;
      let latestRecords = [...records];
      const totalBatches = Math.max(1, Math.ceil(targets.length / 10));

      setAnalysisProgress({
        completed: 0,
        total: targets.length,
        stage: `Classifying batch 1 of ${totalBatches}`,
        percent: 5,
      });

      const summary = await analyzeFeedbackRecords(
        targets,
        ({ completed, total, batchIndex, totalBatches: tb, batchResults }) => {
          if (batchResults.length > 0) {
            const batchById = new Map(batchResults.map((b) => [b.id, b]));
            const now = new Date().toISOString();
            latestRecords = latestRecords.map((rec) => {
              const match = batchById.get(rec.id);
              if (!match) return rec;
              return {
                ...rec,
                analysis: {
                  sentiment: match.sentiment,
                  category: match.category,
                  themes: match.themes,
                  painPoints: match.painPoints,
                  featureRequests: match.featureRequests,
                  urgency: match.urgency,
                  summary: match.summary,
                  analyzedAt: now,
                },
              };
            });
            // Persist partial results right away so completed batches survive errors
            persistRecords(latestRecords);
          }

          const nextBatch = Math.min(batchIndex + 1, tb);
          const pct = Math.min(82, Math.max(8, Math.round((completed / Math.max(1, total)) * 82)));
          setAnalysisProgress({
            completed,
            total,
            stage:
              batchIndex < tb
                ? `Classifying batch ${nextBatch} of ${tb}`
                : 'Finalizing classifications',
            percent: pct,
          });
        }
      );

      // Final safeguard merge for any succeeded batch items
      if (summary.results.size > 0) {
        const merged = latestRecords.map((rec) => {
          const a = summary.results.get(rec.id);
          return a ? { ...rec, analysis: a } : rec;
        });
        latestRecords = merged;
        persistRecords(merged);
      }

      const failedCount = summary.failedBatches.reduce((sum, b) => sum + b.recordIds.length, 0);
      if (summary.results.size === 0 && summary.failedBatches.length > 0) {
        setGlobalError(summary.failedBatches[0].error);
        setErrorCanRetry(true);
        return;
      }

      if (failedCount > 0) {
        const firstErr = summary.failedBatches[0].error;
        setGlobalError(
          `Saved ${summary.results.size} of ${targets.length} analysed records, while ${failedCount} failed (${firstErr}). Click Retry to analyse the remaining records.`
        );
        setErrorCanRetry(true);
      }

      // Synthesize insights using whatever records are now analyzed (including partial results)
      const analyzedRecords = latestRecords.filter((r) => Boolean(r.analysis));
      if (analyzedRecords.length > 0) {
        setAnalysisProgress({
          completed: summary.results.size,
          total: targets.length,
          stage: 'Synthesizing insights & recommendations',
          percent: 90,
        });
        try {
          const generatedInsights = await generateDatasetInsights(analyzedRecords);
          persistInsights(generatedInsights);
          setAnalysisProgress({
            completed: analyzedRecords.length,
            total: analyzedRecords.length,
            stage: 'Complete',
            percent: 100,
          });
          setAnalysisSuccess({
            count: analyzedRecords.length,
            partial: failedCount > 0,
          });
          // Automatically take the user directly to their results on the Insights page
          setActiveView('insights');
        } catch (insightErr) {
          const msg =
            insightErr instanceof Error
              ? insightErr.message
              : 'Failed to synthesize dataset insights.';
          setGlobalError((prev) =>
            prev
              ? `${prev} Insights step also hit an error: ${msg}`
              : `Your ${analyzedRecords.length} classified records are saved, but insights synthesis failed: ${msg}`
          );
          setErrorCanRetry(true);
          setActiveView('insights');
        }
      }
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Unable to complete Gemini feedback analysis.'
      );
      setErrorCanRetry(true);
    } finally {
      analysisInFlightRef.current = false;
      setIsAnalyzing(false);
      setAnalysisProgress(null);
    }
  };

  const handleGenerateInsightsOnly = async () => {
    if (records.length === 0 || insightsInFlightRef.current) return;
    insightsInFlightRef.current = true;
    setGlobalError(null);
    setErrorCanRetry(false);
    setIsGeneratingInsights(true);
    try {
      const analyzed = records.filter((r) => Boolean(r.analysis));
      const generated = await generateDatasetInsights(analyzed.length > 0 ? analyzed : records);
      persistInsights(generated);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to generate insights.');
      setErrorCanRetry(true);
    } finally {
      insightsInFlightRef.current = false;
      setIsGeneratingInsights(false);
    }
  };

  const handleAnalyzeSingle = async (record: FeedbackRecord) => {
    const summary = await analyzeFeedbackRecords([record]);
    const analysis = summary.results.get(record.id);
    if (!analysis) {
      throw new Error(
        summary.failedBatches[0]?.error ||
          'Gemini did not return a classification for this record.'
      );
    }
    const updated = records.map((r) => (r.id === record.id ? { ...r, analysis } : r));
    persistRecords(updated);
    if (selectedRecord?.id === record.id) {
      setSelectedRecord({ ...record, analysis });
    }
  };

  const handleDeleteRecord = (id: string) => {
    const next = records.filter((r) => r.id !== id);
    persistRecords(next);
    if (selectedRecord?.id === id) setSelectedRecord(null);
  };

  const handleInspectRecord = (record: FeedbackRecord) => {
    const fresh = records.find((r) => r.id === record.id) ?? record;
    setSelectedRecord(fresh);
    setActiveView('explorer');
  };

  const handleOpenExplorerWithFilter = (filter: { sentiment?: string; category?: string }) => {
    setExplorerPreset((prev) => ({
      key: prev.key + 1,
      sentiment: filter.sentiment,
      category: filter.category,
    }));
    setActiveView('explorer');
  };

  const handleSendCopilotMessage = async (question: string) => {
    if (copilotInFlightRef.current) return;
    copilotInFlightRef.current = true;
    setCopilotError(null);
    const userMsg: CopilotMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...chatHistory, userMsg];
    persistChat(nextHistory);
    setIsCopilotThinking(true);

    try {
      const reply = await askCopilot({
        question,
        history: chatHistory.map((m) => ({ role: m.role, content: m.content })),
        records,
      });
      const assistantMsg: CopilotMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: reply.answer,
        confidence: reply.confidence,
        citationIds: reply.citationIds,
        followUps: reply.followUps,
        createdAt: new Date().toISOString(),
      };
      persistChat([...nextHistory, assistantMsg]);
    } catch (err) {
      setCopilotError(err instanceof Error ? err.message : 'Unable to reach AI Copilot.');
    } finally {
      copilotInFlightRef.current = false;
      setIsCopilotThinking(false);
    }
  };

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveView('dashboard');
            setMobileMenuOpen(false);
          }}
          className="text-left cursor-pointer"
        >
          <span className="font-display text-lg font-bold tracking-tight text-navy-900">
            FeedbackIQ
          </span>
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`} />
              <span>{item.label}</span>
              {item.id === 'explorer' && records.length > 0 && (
                <span className="ml-auto text-xs font-mono text-slate-400 tabular-nums">
                  {records.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1 shrink-0">
        <p className="font-medium text-slate-700">Local workspace</p>
        <p className="leading-snug">
          Stored in browser storage. {hasSampleRecords ? 'Sample data active.' : 'Custom dataset.'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-60 bg-white border-r border-slate-200 fixed inset-y-0 left-0 z-30">
        {navContent}
      </aside>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-4 p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main layout column */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-400 hidden sm:inline">FeedbackIQ</span>
                <span className="text-slate-300 hidden sm:inline">/</span>
                <h1 className="font-semibold text-navy-900 truncate">{currentNav.title}</h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {insights && activeView !== 'insights' && !isAnalyzing && (
              <button
                type="button"
                onClick={() => setActiveView('insights')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Analysis Results
              </button>
            )}

            {activeView !== 'upload' && (
              <button
                type="button"
                onClick={() => setActiveView('upload')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload CSV
              </button>
            )}

            {records.length > 0 && (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void handleRunFullAnalysis()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {analysisProgress ? `Analysing ${analysisProgress.percent}%` : 'Analysing...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" />
                    <span>
                      {unanalyzedCount > 0 ? `Analyze (${unanalyzedCount})` : 'Re-analyze'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </header>

        {/* Visible processing bar across every view */}
        {isAnalyzing && analysisProgress && (
          <div className="mx-4 sm:mx-6 mt-4 px-5 py-4 rounded-xl bg-white border border-blue-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 font-medium text-navy-900">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                <span>{analysisProgress.stage}</span>
              </div>
              <span className="text-xs font-mono text-slate-600 tabular-nums">
                {analysisProgress.completed}/{analysisProgress.total} records ·{' '}
                {analysisProgress.percent}%
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-700 rounded-full transition-all duration-300"
                style={{ width: `${analysisProgress.percent}%` }}
              />
            </div>
            <p className="text-xs text-slate-500">
              Processing up to 10 records per batch with Gemini. You will be redirected to Insights
              automatically once finished.
            </p>
          </div>
        )}

        {/* Analysis complete success banner */}
        {!isAnalyzing && analysisSuccess && (
          <div className="mx-4 sm:mx-6 mt-4 px-4 py-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-emerald-950">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>
                <span className="font-semibold">
                  {analysisSuccess.partial ? 'Partial analysis complete:' : 'Analysis complete:'}
                </span>{' '}
                {analysisSuccess.count} feedback{' '}
                {analysisSuccess.count === 1 ? 'record' : 'records'} analysed with Gemini.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => setActiveView('insights')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                View Analysis Results
              </button>
              <button
                type="button"
                onClick={() => setAnalysisSuccess(null)}
                aria-label="Dismiss success message"
                className="text-emerald-700 hover:text-emerald-950 cursor-pointer shrink-0 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Global error alert */}
        {globalError && (
          <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-rose-800">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{globalError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {errorCanRetry && records.length > 0 && (
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => void handleRunFullAnalysis()}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 disabled:bg-rose-400 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  {unanalyzedCount > 0 ? `Retry (${unanalyzedCount} remaining)` : 'Retry'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setGlobalError(null);
                  setErrorCanRetry(false);
                }}
                aria-label="Dismiss error"
                className="text-rose-600 hover:text-rose-900 cursor-pointer shrink-0 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active viewport */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-[1440px] w-full mx-auto">
          {!hydrated ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeView === 'dashboard' && (
                <DashboardView
                  records={records}
                  insights={insights}
                  isAnalyzing={isAnalyzing}
                  analysisProgress={analysisProgress}
                  onRunFullAnalysis={() => void handleRunFullAnalysis()}
                  onNavigate={setActiveView}
                  onLoadSampleData={handleLoadSampleData}
                  onInspectRecord={handleInspectRecord}
                  onOpenExplorerWithFilter={handleOpenExplorerWithFilter}
                />
              )}

              {activeView === 'upload' && (
                <UploadView
                  existingCount={records.length}
                  unanalyzedCount={unanalyzedCount}
                  hasSampleRecords={hasSampleRecords}
                  hasResults={Boolean(insights)}
                  isAnalyzing={isAnalyzing}
                  analysisProgress={analysisProgress}
                  onImportRecords={handleImportRecords}
                  onRunFullAnalysis={() => void handleRunFullAnalysis()}
                  onViewResults={() => setActiveView('insights')}
                  onLoadSampleData={handleLoadSampleData}
                  onClearAll={handleClearWorkspace}
                />
              )}

              {activeView === 'explorer' && (
                <ExplorerView
                  key={explorerPreset.key}
                  records={records}
                  initialSentimentFilter={explorerPreset.sentiment ?? 'all'}
                  initialCategoryFilter={explorerPreset.category ?? 'all'}
                  selectedRecord={selectedRecord}
                  onSelectRecord={setSelectedRecord}
                  onDeleteRecord={handleDeleteRecord}
                  onAnalyzeSingle={handleAnalyzeSingle}
                  onNavigateUpload={() => setActiveView('upload')}
                />
              )}

              {activeView === 'insights' && (
                <InsightsView
                  records={records}
                  insights={insights}
                  isGenerating={isGeneratingInsights}
                  isAnalyzing={isAnalyzing}
                  onRunFullAnalysis={() => void handleRunFullAnalysis()}
                  onGenerateInsights={() => void handleGenerateInsightsOnly()}
                  onInspectRecord={handleInspectRecord}
                  onNavigateUpload={() => setActiveView('upload')}
                  onNavigate={setActiveView}
                />
              )}

              {activeView === 'prioritisation' && (
                <PrioritisationView
                  records={records}
                  insights={insights}
                  weights={priorityWeights}
                  isGenerating={isGeneratingInsights}
                  onChangeWeights={persistWeights}
                  onGenerateInsights={() => void handleGenerateInsightsOnly()}
                  onInspectRecord={handleInspectRecord}
                  onNavigateUpload={() => setActiveView('upload')}
                />
              )}

              {activeView === 'copilot' && (
                <CopilotView
                  records={records}
                  messages={chatHistory}
                  isThinking={isCopilotThinking}
                  error={copilotError}
                  onSendMessage={handleSendCopilotMessage}
                  onClearChat={() => {
                    persistChat([]);
                    setCopilotError(null);
                  }}
                  onInspectRecord={handleInspectRecord}
                  onNavigateUpload={() => setActiveView('upload')}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
