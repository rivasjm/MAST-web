export type EditorPage = 'visual' | 'simple' | 'text' | 'analysis' | 'timeline';
export type BottomTab = 'problems' | 'log' | 'history';

export interface ProblemNavigation {
  caseId: string;
  page: EditorPage;
  line?: number;
}

export interface ProblemItem {
  id: string;
  severity: 'error' | 'warning' | 'info';
  source: 'Model' | 'Parser' | 'MAST' | 'Storage' | 'Runtime';
  caseId: string | null;
  caseName?: string;
  location?: string;
  message: string;
  navigation?: ProblemNavigation;
}

export interface LogEntry {
  id: string;
  timestamp: number;
  tone: 'info' | 'error' | 'warning';
  message: string;
  caseId?: string | null;
  caseName?: string;
}

export type VisualFocusKind =
  | 'processor'
  | 'scheduler'
  | 'server'
  | 'shared'
  | 'operation'
  | 'transaction'
  | 'event';

export interface VisualFocusTarget {
  kind: VisualFocusKind;
  name: string;
  /** For event targets: optional transaction name to disambiguate. */
  transactionName?: string;
}
