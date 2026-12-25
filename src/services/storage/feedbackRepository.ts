import type {
  CopilotMessage,
  DatasetInsights,
  FeedbackRecord,
  PriorityWeights,
  WorkspaceState,
} from '../../types/feedback';

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  frequency: 30,
  severity: 30,
  impact: 25,
  trend: 15,
};

export interface FeedbackRepository {
  loadWorkspace(): Promise<WorkspaceState>;
  saveWorkspace(state: WorkspaceState): Promise<void>;
  saveRecords(records: FeedbackRecord[]): Promise<void>;
  saveInsights(insights: DatasetInsights | null): Promise<void>;
  saveChatHistory(messages: CopilotMessage[]): Promise<void>;
  savePriorityWeights(weights: PriorityWeights): Promise<void>;
  clearWorkspace(): Promise<void>;
}

const STORAGE_KEY = 'feedbackiq.workspace.v1';

function createEmptyWorkspace(): WorkspaceState {
  return {
    records: [],
    insights: null,
    chatHistory: [],
    priorityWeights: { ...DEFAULT_PRIORITY_WEIGHTS },
    lastUpdatedAt: null,
  };
}

/**
 * LocalStorage MVP implementation of FeedbackRepository.
 * Structured so a SupabaseFeedbackRepository implementing FeedbackRepository
 * can replace it with zero changes to UI components.
 */
export class LocalStorageFeedbackRepository implements FeedbackRepository {
  private readRaw(): WorkspaceState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyWorkspace();
      const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
      return {
        records: Array.isArray(parsed.records) ? parsed.records : [],
        insights: parsed.insights ?? null,
        chatHistory: Array.isArray(parsed.chatHistory) ? parsed.chatHistory : [],
        priorityWeights:
          parsed.priorityWeights &&
          typeof parsed.priorityWeights.frequency === 'number' &&
          typeof parsed.priorityWeights.severity === 'number' &&
          typeof parsed.priorityWeights.impact === 'number' &&
          typeof parsed.priorityWeights.trend === 'number'
            ? parsed.priorityWeights
            : { ...DEFAULT_PRIORITY_WEIGHTS },
        lastUpdatedAt: parsed.lastUpdatedAt ?? null,
      };
    } catch {
      return createEmptyWorkspace();
    }
  }

  private writeRaw(state: WorkspaceState): void {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...state,
          lastUpdatedAt: new Date().toISOString(),
        })
      );
    } catch (error) {
      console.warn('Unable to persist FeedbackIQ workspace to localStorage:', error);
    }
  }

  async loadWorkspace(): Promise<WorkspaceState> {
    return this.readRaw();
  }

  async saveWorkspace(state: WorkspaceState): Promise<void> {
    this.writeRaw(state);
  }

  async saveRecords(records: FeedbackRecord[]): Promise<void> {
    const current = this.readRaw();
    this.writeRaw({ ...current, records });
  }

  async saveInsights(insights: DatasetInsights | null): Promise<void> {
    const current = this.readRaw();
    this.writeRaw({ ...current, insights });
  }

  async saveChatHistory(chatHistory: CopilotMessage[]): Promise<void> {
    const current = this.readRaw();
    this.writeRaw({ ...current, chatHistory });
  }

  async savePriorityWeights(priorityWeights: PriorityWeights): Promise<void> {
    const current = this.readRaw();
    this.writeRaw({ ...current, priorityWeights });
  }

  async clearWorkspace(): Promise<void> {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
}

export const feedbackRepository: FeedbackRepository =
  new LocalStorageFeedbackRepository();
