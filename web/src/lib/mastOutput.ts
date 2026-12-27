/**
 * Parsing of the textual output of mast_analysis.
 *
 * MAST writes a readable header, optionally a results block in its own text
 * format (Real_Time_Situation / Transaction / Processing_Resource), and a
 * final line "Final analysis status: ...".
 * This module converts that output into a structure the UI can display in
 * tables and cards while still preserving the raw output.
 */

export type RunStatus =
  | 'DONE'
  | 'NOT_SCHEDULABLE'
  | 'ERROR'
  | 'PARSE_ERROR'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'CRASH';

export type FailureKind = 'timeout' | 'cancelled' | 'crash';

/** Raw result as returned by the worker (before parsing). */
export interface RawRunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  error?: string;
  failure?: FailureKind;
  files?: Record<string, string>;
}

export interface ResponseTime {
  event: string;
  value: string;
}

export interface TimingResult {
  eventName: string;
  numSuspensions?: string;
  worstBlockingTime?: string;
  worstLocalResponseTime?: string;
  bestLocalResponseTime?: string;
  worstResponseTimes: ResponseTime[];
  bestResponseTimes: ResponseTime[];
  jitters: ResponseTime[];
}

export interface ResultItem {
  type: string;
  label?: string;
  value?: string;
}

export interface TransactionResult {
  name: string;
  slack?: string;
  timingResults: TimingResult[];
  extra: ResultItem[];
}

export interface ResourceResult {
  name: string;
  slack?: string;
  utilization?: string;
  extra: ResultItem[];
}

export interface OperationResult {
  name: string;
  slack?: string;
  extra: ResultItem[];
}

export interface ParseErrorInfo {
  line?: number;
  col?: number;
  message: string;
}

export interface ParsedRun {
  tool: string;
  status: RunStatus;
  finalStatus: string;
  exitCode: number | null;
  durationMs: number;
  version?: string;
  schedulable: boolean | null;
  errorTitle?: string;
  errorMessage?: string;
  parseError?: ParseErrorInfo;
  warnings: string[];
  messages: string[];
  system: {
    modelName?: string;
    modelDate?: string;
    metadata: Record<string, string>;
    slack?: string;
    extra: ResultItem[];
  };
  transactions: TransactionResult[];
  resources: ResourceResult[];
  operations: OperationResult[];
  resultsParseFailed: boolean;
  resultsParseError?: string;
}

/* -------------------------------------------------------------------------- */
/*  Generic MAST results-format parser                                        */
/* -------------------------------------------------------------------------- */

interface MastRecord {
  __type: 'record';
  fields: Record<string, MastValue>;
}

type MastValue = string | MastRecord | MastValue[];

function isRecord(value: MastValue | undefined): value is MastRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (value as MastRecord).__type === 'record'
  );
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const re = /\s+|=>|[(),;%]|"(?:[^"\\]|\\.)*"|[^\s(),;%="]+/y;
  let i = 0;
  while (i < text.length) {
    re.lastIndex = i;
    const match = re.exec(text);
    if (!match) {
      // Unexpected character: skip it to avoid breaking the rest.
      i += 1;
      continue;
    }
    const token = match[0];
    if (token.trim().length > 0) tokens.push(token);
    i = re.lastIndex;
  }
  return tokens;
}

class ResultsParser {
  private pos = 0;

  constructor(private readonly tokens: string[]) {}

  private peek(offset = 0): string | undefined {
    return this.tokens[this.pos + offset];
  }

  private next(): string {
    const token = this.tokens[this.pos];
    if (token === undefined) throw new Error('Unexpected end of tokens');
    this.pos += 1;
    return token;
  }

  private expect(expected: string): void {
    const token = this.next();
    if (token !== expected) {
      throw new Error(`Expected "${expected}" but found "${token}"`);
    }
  }

  parseTopLevel(): Array<{ kind: string; value: MastRecord }> {
    const elements: Array<{ kind: string; value: MastRecord }> = [];
    while (this.pos < this.tokens.length) {
      const token = this.peek();
      if (
        token === 'Real_Time_Situation' ||
        token === 'Transaction' ||
        token === 'Processing_Resource' ||
        token === 'Operation'
      ) {
        this.next();
        const value = this.parseParen();
        if (!isRecord(value)) {
          throw new Error(`Element ${token} does not contain a record`);
        }
        if (this.peek() === ';') this.next();
        elements.push({ kind: token, value });
      } else {
        // Stray tokens between elements: discard them.
        this.next();
      }
    }
    return elements;
  }

  private parseParen(): MastValue {
    this.expect('(');
    const first = this.peek();
    const second = this.peek(1);
    if (first !== undefined && first !== ')' && second === '=>') {
      return this.parseRecordBody();
    }
    const list: MastValue[] = [];
    if (this.peek() === ')') {
      this.next();
      return list;
    }
    while (true) {
      list.push(this.parseValue());
      const token = this.peek();
      if (token === ',') {
        this.next();
        if (this.peek() === ')') {
          this.next();
          break;
        }
        continue;
      }
      this.expect(')');
      break;
    }
    return list;
  }

  private parseRecordBody(): MastRecord {
    const fields: Record<string, MastValue> = {};
    while (true) {
      if (this.peek() === ')') {
        this.next();
        break;
      }
      const key = this.next();
      if (key === '(' || key === ')' || key === ',' || key === '=>') {
        throw new Error(`Invalid field key: ${key}`);
      }
      this.expect('=>');
      fields[key] = this.parseValue();
      const token = this.peek();
      if (token === ',') {
        this.next();
        continue;
      }
      break;
    }
    this.expect(')');
    return { __type: 'record', fields };
  }

  private parseValue(): MastValue {
    const token = this.peek();
    if (token === undefined) throw new Error('Unexpected value at end');
    if (token === '(') return this.parseParen();
    this.next();
    if (token.startsWith('"') && token.endsWith('"')) {
      return token.slice(1, -1);
    }
    if (this.peek() === '%') {
      this.next();
      return `${token}%`;
    }
    return token;
  }
}

/* -------------------------------------------------------------------------- */
/*  Conversion utilities                                                      */
/* -------------------------------------------------------------------------- */

function field(record: MastRecord, name: string): MastValue | undefined {
  return record.fields[name];
}

function strField(record: MastRecord, name: string): string | undefined {
  const value = record.fields[name];
  return typeof value === 'string' ? value : undefined;
}

function asRecordList(value: MastValue | undefined): MastRecord[] {
  if (value === undefined) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.filter(isRecord);
}

function parseResponseTimes(value: MastValue | undefined): ResponseTime[] {
  return asRecordList(value).map((record) => ({
    event: strField(record, 'Referenced_Event') ?? '—',
    value: strField(record, 'Time_Value') ?? '—',
  }));
}

function describeExtra(record: MastRecord): ResultItem {
  const type = strField(record, 'Type') ?? 'Result';
  for (const [key, value] of Object.entries(record.fields)) {
    if (key === 'Type') continue;
    if (typeof value === 'string') {
      return { type, label: key, value };
    }
  }
  return { type };
}

function parseResultList(value: MastValue | undefined): {
  slack?: string;
  utilization?: string;
  timingResults: TimingResult[];
  extra: ResultItem[];
} {
  let slack: string | undefined;
  let utilization: string | undefined;
  const timingResults: TimingResult[] = [];
  const extra: ResultItem[] = [];

  for (const record of asRecordList(value)) {
    const type = strField(record, 'Type');
    if (type === 'Timing_Result') {
      timingResults.push({
        eventName: strField(record, 'Event_Name') ?? '—',
        numSuspensions: strField(record, 'Num_Of_Suspensions'),
        worstBlockingTime: strField(record, 'Worst_Blocking_Time'),
        worstLocalResponseTime: strField(record, 'Worst_Local_Response_Time'),
        bestLocalResponseTime: strField(record, 'Best_Local_Response_Time'),
        worstResponseTimes: parseResponseTimes(
          field(record, 'Worst_Global_Response_Times'),
        ),
        bestResponseTimes: parseResponseTimes(
          field(record, 'Best_Global_Response_Times'),
        ),
        jitters: parseResponseTimes(field(record, 'Jitters')),
      });
    } else if (type === 'Slack') {
      const value =
        strField(record, 'Value') ??
        strField(record, 'Slack') ??
        strField(record, 'Total');
      if (value !== undefined && slack === undefined) slack = value;
      else if (value !== undefined) extra.push({ type, label: 'Value', value });
    } else if (type === 'Utilization') {
      const value = strField(record, 'Total') ?? strField(record, 'Value');
      if (value !== undefined && utilization === undefined) {
        utilization = value;
      }
    } else {
      extra.push(describeExtra(record));
    }
  }
  return { slack, utilization, timingResults, extra };
}

function extractResultsText(
  normalized: string,
  lines: string[],
  resultsLineIdx: number,
  finalLineIdx: number,
): string | undefined {
  if (resultsLineIdx >= 0) {
    const end = finalLineIdx > resultsLineIdx ? finalLineIdx : lines.length;
    return lines.slice(resultsLineIdx + 1, end).join('\n');
  }
  // Some dumps may omit the "Results:" line.
  const match = /^(Real_Time_Situation|Transaction|Processing_Resource|Operation)\s*\(/m.exec(
    normalized,
  );
  if (!match || match.index === undefined) return undefined;
  const tail = normalized.slice(match.index);
  const finalMatch = /\nFinal analysis status:/m.exec(tail);
  return finalMatch ? tail.slice(0, finalMatch.index) : tail;
}

/* -------------------------------------------------------------------------- */
/*  Main parser                                                               */
/* -------------------------------------------------------------------------- */

const BOILERPLATE_PATTERNS: RegExp[] = [
  /^MAST Version:/,
  /^Parsing input file:/,
  /^Priorities are (all )?in range/i,
  /^Calculating /,
  /^Final invocation of the analysis tool\.\.\.$/,
  /^The system is schedulable$/,
  /^Timing requirements not met$/,
  /^Results:$/,
  /^Restriction Not Met$/,
  /^Final analysis status:/,
  /^[-*_]{5,}$/,
  /^Error list output in file:/,
  /^In: /,
  /^\*+$/,
];

function collectUntilBlank(lines: string[], start: number): string[] {
  const collected: string[] = [];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line === '') break;
    if (/^Final analysis status:/.test(line)) break;
    if (/^Results:$/.test(line)) break;
    collected.push(line);
  }
  return collected;
}

export function parseMastOutput(
  result: RawRunResult,
  tool = 'default',
): ParsedRun {
  const normalized = result.stdout.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  let finalLineIdx = -1;
  let finalStatusRaw = '';
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const match = /^Final analysis status:\s*(.+?)\s*$/.exec(lines[i]);
    if (match) {
      finalLineIdx = i;
      finalStatusRaw = match[1];
      break;
    }
  }

  let resultsLineIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^Results:\s*$/.test(lines[i])) {
      resultsLineIdx = i;
      break;
    }
  }

  const preambleEnd =
    resultsLineIdx >= 0
      ? resultsLineIdx
      : finalLineIdx >= 0
        ? finalLineIdx
        : lines.length;
  const preambleLines = lines.slice(0, preambleEnd);
  const preambleText = preambleLines.join('\n');

  const versionMatch = /^MAST Version:\s*(.+?)\s*$/m.exec(preambleText);
  const version = versionMatch?.[1];

  const messages: string[] = [];
  for (const rawLine of preambleLines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (BOILERPLATE_PATTERNS.some((pattern) => pattern.test(line))) continue;
    // Syntax error lines are handled separately.
    if (/^Error at line\s+/i.test(line)) continue;
    if (/^Error list output in file:/i.test(line)) continue;
    if (/^In:\s/.test(line)) continue;
    messages.push(line);
  }
  // If they appear in the tail after the last known line (for example, a parse
  // error without "Final analysis status"), append whatever remains.
  if (finalLineIdx < 0 && resultsLineIdx < 0) {
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (BOILERPLATE_PATTERNS.some((pattern) => pattern.test(line))) continue;
      if (/^Error at line\s+/i.test(line)) continue;
      if (/^\*+$/.test(line)) continue;
      if (!messages.includes(line)) messages.push(line);
    }
  }

  const warnings = messages.filter((line) =>
    /warn|exceeds 100%|utilization over|not met|restriction|error|inconclusive/i.test(
      line,
    ),
  );

  let parseError: ParseErrorInfo | undefined;
  const syntaxMatch =
    /Error at line\s+(\d+)\s+Col:\s*(\d+)(?:\s*-\s*\d+)?\s*:\s*(.*)$/im.exec(
      normalized,
    );
  if (syntaxMatch) {
    parseError = {
      line: Number(syntaxMatch[1]),
      col: Number(syntaxMatch[2]),
      message: syntaxMatch[3].trim() || 'Syntax error',
    };
  } else if (/Input file has unrecognizable format/i.test(normalized)) {
    parseError = { message: 'The file does not have a recognizable MAST format.' };
  } else if (/Input file not found/i.test(normalized)) {
    parseError = { message: 'The input file was not found.' };
  }

  let errorTitle: string | undefined;
  let errorMessage: string | undefined;

  const restrictionIdx = lines.findIndex(
    (line) => line.trim() === 'Restriction Not Met',
  );
  if (restrictionIdx >= 0) {
    const detail = collectUntilBlank(lines, restrictionIdx + 1).join(' ');
    errorTitle = 'MAST restriction not met';
    errorMessage =
      detail ||
      'The selected tool does not accept this model (restriction not met).';
  }

  const toolFailureIdx = lines.findIndex((line) =>
    /^Tool Failure exception/i.test(line.trim()),
  );
  if (toolFailureIdx >= 0) {
    const detail = collectUntilBlank(lines, toolFailureIdx + 1).join(' ');
    errorTitle = 'Analysis tool failure';
    errorMessage =
      detail || 'The MAST analysis tool reported a failure.';
  }

  const internalIdx = lines.findIndex((line) =>
    /Mast Internal Error|Unexpected exception/i.test(line),
  );
  if (internalIdx >= 0) {
    const detail = collectUntilBlank(lines, internalIdx + 1).join(' ');
    errorTitle = 'MAST internal error';
    errorMessage = detail || 'MAST raised an unexpected exception.';
  }

  const schedulable = /^The system is schedulable$/m.test(preambleText)
    ? true
    : /^Timing requirements not met$/m.test(preambleText)
      ? false
      : null;

  let status: RunStatus;
  if (result.failure === 'timeout') {
    status = 'TIMEOUT';
    errorTitle = 'Execution timed out';
    errorMessage =
      result.error ??
      'The run exceeded the maximum allowed time and the engine was stopped.';
  } else if (result.failure === 'cancelled') {
    status = 'CANCELLED';
    errorTitle = 'Run cancelled';
    errorMessage = 'The run was cancelled at the user\'s request.';
  } else if (result.failure === 'crash' || result.exitCode === null) {
    status = 'CRASH';
    errorTitle = 'WebAssembly engine error';
    errorMessage =
      result.error ??
      'The WebAssembly engine stopped unexpectedly. Check the model or try again.';
  } else if (syntaxMatch || /Input file (has unrecognizable format|not found)/i.test(normalized)) {
    status = 'PARSE_ERROR';
    errorTitle = 'Error reading the model';
    if (parseError && parseError.line !== undefined) {
      errorMessage = `Line ${parseError.line}, column ${parseError.col}: ${parseError.message}`;
    } else {
      errorMessage = parseError?.message;
    }
  } else if (/^Final analysis status:/m.test(normalized)) {
    const upper = finalStatusRaw.toUpperCase();
    if (upper.startsWith('DONE')) status = 'DONE';
    else if (upper.startsWith('NOT-SCHEDULABLE')) status = 'NOT_SCHEDULABLE';
    else status = 'ERROR';
  } else if (result.exitCode === 0) {
    status = 'ERROR';
    errorTitle = 'Incomplete MAST output';
    errorMessage =
      'MAST exited without errors but did not return a recognizable final status line.';
  } else {
    status = 'ERROR';
  }

  if (
    (status === 'ERROR' || status === 'PARSE_ERROR') &&
    !errorMessage
  ) {
    const stderr = result.stderr.trim();
    const detail = stderr || messages.slice(-3).join(' ');
    errorTitle =
      status === 'PARSE_ERROR' ? 'Error reading the model' : 'The run failed';
    errorMessage =
      detail ||
      `MAST exited with code ${result.exitCode ?? 'unknown'} without an additional message.`;
  }

  const system: ParsedRun['system'] = {
    metadata: {},
    extra: [],
  };
  const transactions: TransactionResult[] = [];
  const resources: ResourceResult[] = [];
  const operations: OperationResult[] = [];
  let resultsParseFailed = false;
  let resultsParseError: string | undefined;

  const resultsText = extractResultsText(
    normalized,
    lines,
    resultsLineIdx,
    finalLineIdx,
  );
  if (resultsText && resultsText.trim().length > 0) {
    try {
      const tokens = tokenize(resultsText);
      const parser = new ResultsParser(tokens);
      for (const element of parser.parseTopLevel()) {
        const record = element.value;
        if (element.kind === 'Real_Time_Situation') {
          for (const key of [
            'Model_Name',
            'Model_Date',
            'Generation_Tool',
            'Generation_Profile',
            'Generation_Date',
          ]) {
            const value = strField(record, key);
            if (value !== undefined) system.metadata[key] = value;
          }
          system.modelName = system.metadata.Model_Name;
          system.modelDate = system.metadata.Model_Date;
          const parsed = parseResultList(field(record, 'Results'));
          system.slack = parsed.slack;
          system.extra.push(...parsed.extra);
        } else if (element.kind === 'Transaction') {
          const name = strField(record, 'Name') ?? 'Transaction';
          const parsed = parseResultList(field(record, 'Results'));
          transactions.push({
            name,
            slack: parsed.slack,
            timingResults: parsed.timingResults,
            extra: parsed.extra,
          });
        } else if (element.kind === 'Processing_Resource') {
          const name = strField(record, 'Name') ?? 'Resource';
          const parsed = parseResultList(field(record, 'Results'));
          resources.push({
            name,
            slack: parsed.slack,
            utilization: parsed.utilization,
            extra: parsed.extra,
          });
        } else if (element.kind === 'Operation') {
          const name = strField(record, 'Name') ?? 'Operation';
          const parsed = parseResultList(field(record, 'Results'));
          operations.push({
            name,
            slack: parsed.slack,
            extra: parsed.extra,
          });
        }
      }
    } catch (error) {
      resultsParseFailed = true;
      resultsParseError = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    tool,
    status,
    finalStatus: finalStatusRaw || defaultFinalStatus(status),
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    version,
    schedulable,
    errorTitle,
    errorMessage,
    parseError,
    warnings,
    messages,
    system,
    transactions,
    resources,
    operations,
    resultsParseFailed,
    resultsParseError,
  };
}

function defaultFinalStatus(status: RunStatus): string {
  switch (status) {
    case 'DONE':
      return 'DONE';
    case 'NOT_SCHEDULABLE':
      return 'NOT-SCHEDULABLE';
    case 'PARSE_ERROR':
      return 'ERROR (syntax errors)';
    case 'ERROR':
      return 'ERROR';
    case 'TIMEOUT':
      return 'ERROR (timed out)';
    case 'CANCELLED':
      return 'ERROR (cancelled)';
    case 'CRASH':
      return 'ERROR (engine failure)';
  }
}

/* -------------------------------------------------------------------------- */
/*  Presentation                                                              */
/* -------------------------------------------------------------------------- */

export function statusLabel(status: RunStatus): string {
  switch (status) {
    case 'DONE':
      return 'Completed';
    case 'NOT_SCHEDULABLE':
      return 'Not schedulable';
    case 'ERROR':
      return 'Error';
    case 'PARSE_ERROR':
      return 'Syntax error';
    case 'TIMEOUT':
      return 'Timed out';
    case 'CANCELLED':
      return 'Cancelled';
    case 'CRASH':
      return 'Engine failure';
  }
}

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export function statusTone(status: RunStatus): StatusTone {
  switch (status) {
    case 'DONE':
      return 'success';
    case 'NOT_SCHEDULABLE':
      return 'warning';
    case 'ERROR':
    case 'PARSE_ERROR':
    case 'TIMEOUT':
    case 'CRASH':
      return 'danger';
    case 'CANCELLED':
      return 'neutral';
  }
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
}

export function formatDateTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function isUnboundedValue(value: string | undefined): boolean {
  if (!value) return false;
  return /E\+?100\b/i.test(value) || /inf/i.test(value);
}

export function formatTimeValue(value: string | undefined): string {
  if (value === undefined || value === '') return '—';
  if (isUnboundedValue(value)) return '∞';
  return value;
}

export function parsePercent(value: string | undefined): number | null {
  if (!value) return null;
  const match = /-?\d+(?:[.,]\d+)?/.exec(value);
  if (!match) return null;
  const numeric = Number(match[0].replace(',', '.'));
  return Number.isFinite(numeric) ? numeric : null;
}

export interface AssignedParameter {
  name: string;
  policy: string;
  priority?: string;
  deadline?: string;
  preassigned?: string;
  scheduler?: string;
}

/**
 * Extracts balanced parenthesized blocks introduced by a MAST keyword (for
 * example Scheduling_Server or Transaction). Comments (--) and quoted strings
 * are ignored while scanning parentheses.
 */
export function extractParenBlock(text: string, openIndex: number): string | undefined {
  if (openIndex < 0) return undefined;
  let depth = 0;
  let inString = false;
  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '-' && next === '-') {
      const newline = text.indexOf('\n', i);
      if (newline < 0) break;
      i = newline - 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(openIndex, i + 1);
      }
    }
  }
  return undefined;
}

export function extractMastBlocks(text: string, keyword: string): string[] {
  const blocks: string[] = [];
  const re = new RegExp(`\\b${keyword}\\s*\\(`, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const openIndex = text.indexOf('(', match.index);
    const block = extractParenBlock(text, openIndex);
    if (!block) break;
    blocks.push(block);
    re.lastIndex = openIndex + block.length;
  }
  return blocks;
}

function cleanMastValue(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const cleaned = value.trim().replace(/[;,]$/, '').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function parseServerBlock(block: string): AssignedParameter | null {
  const name = cleanMastValue(
    /(?:^|[\s,(])Name\s*=>\s*([^,\n\)]+)/i.exec(block)?.[1],
  );
  if (!name) return null;
  // Look inside Server_Sched_Parameters when present so we do not confuse a
  // server-level Type (Regular, Fixed_Priority) with the scheduling policy.
  const paramsIndex = block.search(/Server_Sched_Parameters\s*=>/i);
  let paramsBlock = block;
  if (paramsIndex >= 0) {
    const openIndex = block.indexOf('(', paramsIndex);
    paramsBlock = extractParenBlock(block, openIndex) ?? block.slice(paramsIndex);
  }
  const policyMatch = /Type\s*=>\s*([A-Za-z0-9_]+_Policy)\b/i.exec(paramsBlock);
  if (!policyMatch) return null;
  const policy = policyMatch[1];
  const priority = cleanMastValue(
    /The_Priority\s*=>\s*([^,\n\)]+)/i.exec(paramsBlock)?.[1],
  );
  const deadline = cleanMastValue(
    /Deadline\s*=>\s*([^,\n\)]+)/i.exec(paramsBlock)?.[1],
  );
  const preassigned = cleanMastValue(
    /Preassigned\s*=>\s*(YES|NO|TRUE|FALSE)/i.exec(paramsBlock)?.[1],
  );
  const scheduler = cleanMastValue(
    /(?:Scheduler|Server_Processing_Resource)\s*=>\s*([^,\n\)]+)/i.exec(
      block,
    )?.[1],
  );
  return { name, policy, priority, deadline, preassigned, scheduler };
}

/**
 * Extracts the scheduling parameters of every Scheduling_Server in a MAST
 * model (original or the normalized model dumped with -d).
 */
export function parseModelServers(text: string): AssignedParameter[] {
  const result: AssignedParameter[] = [];
  for (const block of extractMastBlocks(text, 'Scheduling_Server')) {
    const parsed = parseServerBlock(block);
    if (parsed) result.push(parsed);
  }
  return result;
}

/**
 * Extracts the scheduling parameters assigned by MAST from the dumped model
 * description produced with `-d`.
 */
export function parseAssignedModel(text: string): AssignedParameter[] {
  return parseModelServers(text);
}

function normalizeParamValue(value: string | undefined): string {
  if (value === undefined) return '';
  const trimmed = value.trim();
  const numeric = Number(trimmed.replace(',', '.'));
  if (trimmed !== '' && Number.isFinite(numeric)) {
    return String(numeric);
  }
  return trimmed.toUpperCase();
}

export type ParameterField = 'policy' | 'priority' | 'deadline' | 'preassigned';

export interface ParameterChange {
  field: ParameterField;
  before: string;
  after: string;
}

export interface ParameterDiffRow {
  server: string;
  before?: AssignedParameter;
  after?: AssignedParameter;
  changes: ParameterChange[];
  changed: boolean;
}

export interface ParameterDiff {
  rows: ParameterDiffRow[];
  hasChanges: boolean;
  /** True when both before and after contained at least one server. */
  compared: boolean;
}

const DIFF_FIELDS: ParameterField[] = [
  'policy',
  'priority',
  'deadline',
  'preassigned',
];

/**
 * Compares scheduling parameters before and after an assignment run.
 * Servers are matched by name; numeric values are compared numerically so
 * formatting differences (60 vs 60.00) are not reported as changes.
 */
export function diffServerParameters(
  before: AssignedParameter[],
  after: AssignedParameter[],
): ParameterDiff {
  const serverKey = (name: string) => name.trim().toLowerCase();
  const beforeByName = new Map(before.map((item) => [serverKey(item.name), item]));
  const afterByName = new Map(after.map((item) => [serverKey(item.name), item]));
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of before) {
    const key = serverKey(item.name);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(item.name);
  }
  for (const item of after) {
    const key = serverKey(item.name);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(item.name);
  }
  const rows: ParameterDiffRow[] = names.map((name) => {
    const key = serverKey(name);
    const beforeItem = beforeByName.get(key);
    const afterItem = afterByName.get(key);
    const displayName = afterItem?.name ?? beforeItem?.name ?? name;
    const changes: ParameterChange[] = [];
    for (const field of DIFF_FIELDS) {
      const beforeValue = beforeItem?.[field];
      const afterValue = afterItem?.[field];
      if (normalizeParamValue(beforeValue) !== normalizeParamValue(afterValue)) {
        changes.push({
          field,
          before: beforeValue ?? '—',
          after: afterValue ?? '—',
        });
      }
    }
    return {
      server: displayName,
      before: beforeItem,
      after: afterItem,
      changes,
      changed: changes.length > 0,
    };
  });
  return {
    rows,
    hasChanges: rows.some((row) => row.changed),
    compared: before.length > 0 && after.length > 0,
  };
}

export function extractRestrictionId(message: string | undefined): string | null {
  if (!message) return null;
  const match = /Restrictions not met:\s*([^\s]+)/i.exec(message);
  return match ? match[1] : null;
}
