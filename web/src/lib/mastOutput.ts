/**
 * Interpretación de la salida textual de mast_analysis.
 *
 * MAST escribe una cabecera legible, opcionalmente un bloque de resultados con
 * su propio formato de texto (Real_Time_Situation / Transaction /
 * Processing_Resource) y una línea final "Final analysis status: ...".
 * Este módulo convierte esa salida en una estructura que la interfaz puede
 * mostrar en tablas y tarjetas, sin dejar de conservar la salida en bruto.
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

/** Resultado tal y como lo devuelve el worker (sin interpretar). */
export interface RawRunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  error?: string;
  failure?: FailureKind;
}

export interface ResponseTime {
  event: string;
  value: string;
}

export interface TimingResult {
  eventName: string;
  numSuspensions?: string;
  worstBlockingTime?: string;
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
  resultsParseFailed: boolean;
  resultsParseError?: string;
}

/* -------------------------------------------------------------------------- */
/*  Parser genérico del formato de resultados de MAST                         */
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
      // Carácter inesperado: lo ignoramos para no romper el resto.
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
    if (token === undefined) throw new Error('Fin de tokens inesperado');
    this.pos += 1;
    return token;
  }

  private expect(expected: string): void {
    const token = this.next();
    if (token !== expected) {
      throw new Error(`Se esperaba "${expected}" y se encontró "${token}"`);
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
          throw new Error(`El elemento ${token} no contiene un registro`);
        }
        if (this.peek() === ';') this.next();
        elements.push({ kind: token, value });
      } else {
        // Tokens sueltos entre elementos: los descartamos.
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
        throw new Error(`Clave de campo inválida: ${key}`);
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
    if (token === undefined) throw new Error('Valor inesperado al final');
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
/*  Utilidades de conversión                                                  */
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
  const type = strField(record, 'Type') ?? 'Resultado';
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
  // Algunos volcados pueden no incluir la línea "Results:".
  const match = /^(Real_Time_Situation|Transaction|Processing_Resource)\s*\(/m.exec(
    normalized,
  );
  if (!match || match.index === undefined) return undefined;
  const tail = normalized.slice(match.index);
  const finalMatch = /\nFinal analysis status:/m.exec(tail);
  return finalMatch ? tail.slice(0, finalMatch.index) : tail;
}

/* -------------------------------------------------------------------------- */
/*  Parser principal                                                          */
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
    // Las líneas de error de sintaxis se tratan aparte.
    if (/^Error at line\s+/i.test(line)) continue;
    if (/^Error list output in file:/i.test(line)) continue;
    if (/^In:\s/.test(line)) continue;
    messages.push(line);
  }
  // Si venían en la cola tras la última línea conocida (por ejemplo, un error
  // de parseo sin "Final analysis status"), añadimos lo que quede.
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
      message: syntaxMatch[3].trim() || 'Error de sintaxis',
    };
  } else if (/Input file has unrecognizable format/i.test(normalized)) {
    parseError = { message: 'El fichero no tiene un formato MAST reconocible.' };
  } else if (/Input file not found/i.test(normalized)) {
    parseError = { message: 'No se encontró el fichero de entrada.' };
  }

  let errorTitle: string | undefined;
  let errorMessage: string | undefined;

  const restrictionIdx = lines.findIndex(
    (line) => line.trim() === 'Restriction Not Met',
  );
  if (restrictionIdx >= 0) {
    const detail = collectUntilBlank(lines, restrictionIdx + 1).join(' ');
    errorTitle = 'Restricción de MAST no cumplida';
    errorMessage =
      detail ||
      'La herramienta seleccionada no admite este modelo (restricción no cumplida).';
  }

  const toolFailureIdx = lines.findIndex((line) =>
    /^Tool Failure exception/i.test(line.trim()),
  );
  if (toolFailureIdx >= 0) {
    const detail = collectUntilBlank(lines, toolFailureIdx + 1).join(' ');
    errorTitle = 'Fallo de la herramienta de análisis';
    errorMessage =
      detail || 'La herramienta de análisis de MAST ha notificado un fallo.';
  }

  const internalIdx = lines.findIndex((line) =>
    /Mast Internal Error|Unexpected exception/i.test(line),
  );
  if (internalIdx >= 0) {
    const detail = collectUntilBlank(lines, internalIdx + 1).join(' ');
    errorTitle = 'Error interno de MAST';
    errorMessage = detail || 'MAST ha lanzado una excepción inesperada.';
  }

  const schedulable = /^The system is schedulable$/m.test(preambleText)
    ? true
    : /^Timing requirements not met$/m.test(preambleText)
      ? false
      : null;

  let status: RunStatus;
  if (result.failure === 'timeout') {
    status = 'TIMEOUT';
    errorTitle = 'Tiempo de ejecución agotado';
    errorMessage =
      result.error ??
      'La ejecución superó el tiempo máximo permitido y se detuvo el motor.';
  } else if (result.failure === 'cancelled') {
    status = 'CANCELLED';
    errorTitle = 'Ejecución cancelada';
    errorMessage = 'La ejecución se canceló a petición del usuario.';
  } else if (result.failure === 'crash' || result.exitCode === null) {
    status = 'CRASH';
    errorTitle = 'Error del motor WebAssembly';
    errorMessage =
      result.error ??
      'El motor WebAssembly se detuvo de forma inesperada. Revisa el modelo o vuelve a intentarlo.';
  } else if (syntaxMatch || /Input file (has unrecognizable format|not found)/i.test(normalized)) {
    status = 'PARSE_ERROR';
    errorTitle = 'Error al leer el modelo';
    if (parseError && parseError.line !== undefined) {
      errorMessage = `Línea ${parseError.line}, columna ${parseError.col}: ${parseError.message}`;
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
    errorTitle = 'Salida incompleta de MAST';
    errorMessage =
      'MAST terminó sin errores pero no devolvió una línea de estado final reconocible.';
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
      status === 'PARSE_ERROR' ? 'Error al leer el modelo' : 'La ejecución ha fallado';
    errorMessage =
      detail ||
      `MAST terminó con código de salida ${result.exitCode ?? 'desconocido'} sin un mensaje adicional.`;
  }

  const system: ParsedRun['system'] = {
    metadata: {},
    extra: [],
  };
  const transactions: TransactionResult[] = [];
  const resources: ResourceResult[] = [];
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
          const name = strField(record, 'Name') ?? 'Transacción';
          const parsed = parseResultList(field(record, 'Results'));
          transactions.push({
            name,
            slack: parsed.slack,
            timingResults: parsed.timingResults,
            extra: parsed.extra,
          });
        } else if (element.kind === 'Processing_Resource') {
          const name = strField(record, 'Name') ?? 'Recurso';
          const parsed = parseResultList(field(record, 'Results'));
          resources.push({
            name,
            slack: parsed.slack,
            utilization: parsed.utilization,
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
      return 'ERROR (errores de sintaxis)';
    case 'ERROR':
      return 'ERROR';
    case 'TIMEOUT':
      return 'ERROR (tiempo agotado)';
    case 'CANCELLED':
      return 'ERROR (cancelado)';
    case 'CRASH':
      return 'ERROR (fallo del motor)';
  }
}

/* -------------------------------------------------------------------------- */
/*  Presentación                                                              */
/* -------------------------------------------------------------------------- */

export function statusLabel(status: RunStatus): string {
  switch (status) {
    case 'DONE':
      return 'Completado';
    case 'NOT_SCHEDULABLE':
      return 'No schedulable';
    case 'ERROR':
      return 'Error';
    case 'PARSE_ERROR':
      return 'Error de sintaxis';
    case 'TIMEOUT':
      return 'Tiempo agotado';
    case 'CANCELLED':
      return 'Cancelado';
    case 'CRASH':
      return 'Fallo del motor';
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
    return new Intl.DateTimeFormat('es-ES', {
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

export function extractRestrictionId(message: string | undefined): string | null {
  if (!message) return null;
  const match = /Restrictions not met:\s*([^\s]+)/i.exec(message);
  return match ? match[1] : null;
}
