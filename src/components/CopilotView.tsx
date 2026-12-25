import { useEffect, useMemo, useRef, useState } from 'react';
import { Send, Loader2, Trash2 } from 'lucide-react';
import type { CopilotMessage, FeedbackRecord } from '../types/feedback';
import { EvidenceQuoteList } from './EvidenceQuoteList';

interface CopilotViewProps {
  records: FeedbackRecord[];
  messages: CopilotMessage[];
  isThinking: boolean;
  error: string | null;
  onSendMessage: (question: string) => Promise<void>;
  onClearChat: () => void;
  onInspectRecord: (record: FeedbackRecord) => void;
  onNavigateUpload: () => void;
}

const STARTER_PROMPTS = [
  'What are the biggest customer complaints?',
  'Why are customers unhappy?',
  'Which feature should we prioritise?',
  'What problems are appearing repeatedly?',
];

export function CopilotView({
  records,
  messages,
  isThinking,
  error,
  onSendMessage,
  onClearChat,
  onInspectRecord,
  onNavigateUpload,
}: CopilotViewProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const recordMap = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isThinking]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isThinking) return;
    setInput('');
    await onSendMessage(trimmed);
  };

  if (records.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">Upload feedback to use AI Copilot</h2>
        <p className="mt-2 text-sm text-slate-600">
          The AI Copilot answers questions strictly from your uploaded customer feedback and flags
          whenever evidence is insufficient.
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

  const confidenceCopy = (confidence?: string) => {
    if (confidence === 'sufficient') {
      return { text: 'Sufficient evidence', className: 'text-emerald-700' };
    }
    if (confidence === 'limited') {
      return { text: 'Limited evidence', className: 'text-amber-700' };
    }
    if (confidence === 'insufficient') {
      return { text: 'Insufficient evidence', className: 'text-rose-700' };
    }
    return null;
  };

  return (
    <div className="max-w-4xl mx-auto flex flex-col h-[calc(100vh-140px)] min-h-[540px] bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Copilot header */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Voice of Customer Copilot</h2>
          <p className="text-xs text-slate-500 tabular-nums">
            Grounded strictly in {records.length} loaded feedback records
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear chat
          </button>
        )}
      </div>

      {/* Scrollable conversation */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-8">
            <h3 className="text-lg font-semibold text-slate-900">
              Ask questions about your customer feedback
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Every answer cites exact customer records from your workspace. If the dataset lacks
              evidence to answer a question, Copilot will say so directly.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isThinking}
                  onClick={() => void onSendMessage(prompt)}
                  className="text-left px-4 py-3 text-sm text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] px-4 py-2.5 rounded-xl bg-navy-900 text-white text-sm leading-relaxed">
                    {msg.content}
                  </div>
                </div>
              );
            }

            const conf = confidenceCopy(msg.confidence);
            return (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-[92%] w-full bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">FeedbackIQ Copilot</span>
                    {conf && <span className={`font-medium ${conf.className}`}>{conf.text}</span>}
                  </div>

                  <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {msg.content}
                  </div>

                  {msg.citationIds && msg.citationIds.length > 0 && (
                    <EvidenceQuoteList
                      evidenceIds={msg.citationIds}
                      recordMap={recordMap}
                      label="Cited feedback"
                      onInspectRecord={onInspectRecord}
                    />
                  )}

                  {msg.followUps && msg.followUps.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-2">
                      {msg.followUps.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          disabled={isThinking}
                          onClick={() => void onSendMessage(fq)}
                          className="text-left text-xs text-blue-700 hover:text-blue-800 bg-white border border-slate-200 hover:border-blue-300 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {isThinking && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2.5 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              <span>Searching {records.length} records and grounding answer...</span>
            </div>
          </div>
        )}

        {error && (
          <div className="px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2.5 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isThinking}
          placeholder="Ask about recurring issues, root causes, feature priorities, or sentiment..."
          className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 rounded-lg text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="submit"
          disabled={!input.trim() || isThinking}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}
