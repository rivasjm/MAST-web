export type EditorPage = 'visual' | 'text' | 'analysis';
export type BottomTab = 'problems' | 'log' | 'history';

export interface ProblemNavigation {
  caseId: string;
  page: EditorPage;
  line?: number;
}

export interface ProblemItem {
  id: string;
  severity: 'error' | 'warning' | 'info';
  source: 'Visual model' | 'Parser' | 'MAST' | 'Storage' | 'Runtime';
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
