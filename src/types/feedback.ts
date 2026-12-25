export type Sentiment = 'positive' | 'neutral' | 'negative';
export type Urgency = 'low' | 'medium' | 'high' | 'critical';
export type ConfidenceLevel = 'sufficient' | 'limited' | 'insufficient';
export type NavView =
  | 'dashboard'
  | 'upload'
  | 'explorer'
  | 'insights'
  | 'prioritisation'
  | 'copilot';

export interface FeedbackAnalysis {
  sentiment: Sentiment;
  category: string;
  themes: string[];
  painPoints: string[];
  featureRequests: string[];
  urgency: Urgency;
  summary: string;
  analyzedAt: string;
}

export interface FeedbackRecord {
  id: string;
  text: string;
  source: string;
  date: string; // YYYY-MM-DD
  rating: number | null;
  customer?: string;
  isSample?: boolean;
  analysis?: FeedbackAnalysis;
}

export interface KeyInsight {
  title: string;
  summary: string;
  category: string;
  evidenceIds: string[];
}

export interface RecurringComplaint {
  title: string;
  description: string;
  category: string;
  severity: Urgency;
  evidenceIds: string[];
}

export interface EmergingPattern {
  title: string;
  description: string;
  direction: 'rising' | 'steady' | 'improving';
  evidenceIds: string[];
}

export interface FeatureRequestInsight {
  title: string;
  description: string;
  category: string;
  evidenceIds: string[];
}

export interface Recommendation {
  action: string;
  rationale: string;
  horizon: 'Now' | 'Next' | 'Later';
  expectedOutcome: string;
  evidenceIds: string[];
}

export interface PrioritizedItem {
  id: string;
  title: string;
  type: 'issue' | 'feature_request';
  category: string;
  frequency: number; // 0-100 estimate
  severity: number; // 0-100 estimate
  impact: number; // 0-100 estimate
  trend: number; // 0-100 estimate
  rationale: string;
  evidenceIds: string[];
}

export interface DatasetInsights {
  generatedAt: string;
  recordCount: number;
  executiveSummary: string;
  keyInsights: KeyInsight[];
  recurringComplaints: RecurringComplaint[];
  emergingPatterns: EmergingPattern[];
  topFeatureRequests: FeatureRequestInsight[];
  recommendations: Recommendation[];
  prioritizedItems: PrioritizedItem[];
}

export interface PriorityWeights {
  frequency: number;
  severity: number;
  impact: number;
  trend: number;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  confidence?: ConfidenceLevel;
  citationIds?: string[];
  followUps?: string[];
  createdAt: string;
}

export interface CsvColumnMapping {
  text: string;
  source: string;
  date: string;
  rating: string;
  customer: string;
}

export interface ParsedCsvPreview {
  headers: string[];
  rows: Record<string, string>[];
  fileName: string;
}

export interface WorkspaceState {
  records: FeedbackRecord[];
  insights: DatasetInsights | null;
  chatHistory: CopilotMessage[];
  priorityWeights: PriorityWeights;
  lastUpdatedAt: string | null;
}
