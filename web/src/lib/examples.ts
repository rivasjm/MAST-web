export interface ExampleMeta {
  id: string;
  file: string;
  title: string;
  description: string;
  tools: string[];
  scheduler?: string;
  processors?: number;
  transactions?: number;
  assignableServers?: number;
  assignmentRecommended?: boolean;
  tags?: string[];
  lines: number;
  bytes: number;
}
