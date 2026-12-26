/**
 * Lightweight, tolerant parser for the task/flow structure of a MAST model
 * (.txt). It is used to join result rows (keyed by output event) with their
 * activity, operation, and scheduling server. When a join cannot be resolved
 * callers must display the row as unresolved; this module never guesses.
 */
import {
  extractParenBlock,
  parseModelServers,
  type AssignedParameter,
  type ParsedRun,
  type ResponseTime,
} from './mastOutput';

export interface ModelEvent {
  name: string;
  type?: string;
  period?: string;
  minInterarrival?: string;
  maxInterarrival?: string;
}

export interface ModelHandler {
  inputEvent?: string;
  outputEvent?: string;
  operation?: string;
  server?: string;
  type?: string;
}

export interface ModelTransaction {
  name: string;
  externalEvents: ModelEvent[];
  internalEvents: ModelEvent[];
  deadlines: Array<{
    deadline: string;
    referencedEvent?: string;
    internalEventName?: string;
  }>;
  handlers: ModelHandler[];
}

export interface ModelOperation {
  name: string;
  type?: string;
  execution?: string;
}

export interface ParsedModelStructure {
  modelName?: string;
  processors: string[];
  servers: AssignedParameter[];
  operations: ModelOperation[];
  transactions: ModelTransaction[];
}

function clean(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim().replace(/[;,]$/, '').trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function simpleField(block: string, field: string): string | undefined {
  const re = new RegExp(`\\b${field}\\s*=>\\s*([^,\\n\\)]+)`, 'i');
  return clean(re.exec(block)?.[1]);
}

function subBlock(block: string, field: string): string | undefined {
  const re = new RegExp(`\\b${field}\\s*=>\\s*\\(`, 'i');
  const match = re.exec(block);
  if (!match) return undefined;
  const openIndex = match.index + match[0].length - 1;
  return extractParenBlock(block, openIndex);
}

function splitRecords(block: string | undefined): string[] {
  if (!block) return [];
  // Records in MAST lists are parenthesized and start with a "Type =>" field
  // in events and handlers.
  const parts = block.split(/(?=\bType\s*=>)/i);
  const records = parts.slice(1);
  if (records.length > 0) return records;
  // Fall back to splitting by "Name =>" for simplified declarations.
  return block.split(/(?=\bName\s*=>)/i).slice(1);
}

function parseEvents(block: string | undefined): ModelEvent[] {
  const events: ModelEvent[] = [];
  for (const record of splitRecords(block)) {
    const name = simpleField(record, 'Name');
    if (!name) continue;
    events.push({
      name,
      type: simpleField(record, 'Type'),
      period: simpleField(record, 'Period'),
      minInterarrival: simpleField(record, 'Min_Interarrival'),
      maxInterarrival: simpleField(record, 'Max_Interarrival'),
    });
  }
  return events;
}

function parseDeadlines(block: string | undefined): ModelTransaction['deadlines'] {
  if (!block) return [];
  const deadlines: ModelTransaction['deadlines'] = [];
  const chunks = block.split(/(?=\bType\s*=>)/i).slice(1);
  for (const chunk of chunks) {
    const deadline = simpleField(chunk, 'Deadline');
    if (!deadline) continue;
    deadlines.push({
      deadline,
      referencedEvent: simpleField(chunk, 'Referenced_Event'),
      internalEventName: simpleField(chunk, 'Name'),
    });
  }
  if (deadlines.length === 0) {
    // Simplest form: Deadline => value directly in the block.
    const deadline = simpleField(block, 'Deadline');
    if (deadline) {
      deadlines.push({
        deadline,
        referencedEvent: simpleField(block, 'Referenced_Event'),
        internalEventName: simpleField(block, 'Name'),
      });
    }
  }
  return deadlines;
}

function parseHandlers(block: string | undefined): ModelHandler[] {
  const handlers: ModelHandler[] = [];
  for (const record of splitRecords(block)) {
    const inputEvent = simpleField(record, 'Input_Event');
    const outputEvent = simpleField(record, 'Output_Event');
    const operation = simpleField(record, 'Activity_Operation');
    const server = simpleField(record, 'Activity_Server');
    if (!inputEvent && !outputEvent && !operation && !server) continue;
    handlers.push({
      type: simpleField(record, 'Type'),
      inputEvent,
      outputEvent,
      operation,
      server,
    });
  }
  return handlers;
}

export function parseModelStructure(text: string): ParsedModelStructure {
  const modelName = /Model\s*\([\s\S]*?\bModel_Name\s*=>\s*([^,\n\)]+)/i.exec(text)?.[1]
    ?.trim();
  const processors: string[] = [];
  for (const match of text.matchAll(/\bProcessing_Resource\s*\(/gi)) {
    const openIndex = text.indexOf('(', match.index);
    const block = extractParenBlock(text, openIndex);
    if (!block) continue;
    const name = simpleField(block, 'Name');
    if (name) processors.push(name);
  }

  const operations: ModelOperation[] = [];
  const opRe = /\bOperation\s*\(/gi;
  let opMatch: RegExpExecArray | null;
  while ((opMatch = opRe.exec(text)) !== null) {
    const openIndex = text.indexOf('(', opMatch.index);
    const block = extractParenBlock(text, openIndex);
    if (!block) break;
    opRe.lastIndex = openIndex + block.length;
    const name = simpleField(block, 'Name');
    if (!name) continue;
    operations.push({
      name,
      type: simpleField(block, 'Type'),
      execution: simpleField(block, 'Worst_Case_Execution_Time'),
    });
  }

  const transactions: ModelTransaction[] = [];
  for (const block of extractParenBlocks(text, 'Transaction')) {
    const name = simpleField(block, 'Name');
    if (!name) continue;
    const externalEvents = parseEvents(subBlock(block, 'External_Events'));
    const internalEventsBlock = subBlock(block, 'Internal_Events');
    const internalEvents = parseEvents(internalEventsBlock);
    const deadlines = parseDeadlines(internalEventsBlock);
    const handlers = parseHandlers(subBlock(block, 'Event_Handlers'));
    transactions.push({
      name,
      externalEvents,
      internalEvents,
      deadlines,
      handlers,
    });
  }

  return {
    modelName,
    processors,
    servers: parseModelServers(text),
    operations,
    transactions,
  };
}

function extractParenBlocks(text: string, keyword: string): string[] {
  const blocks: string[] = [];
  const re = new RegExp(`\\b${keyword}\\s*\\(`, 'gi');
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

function sameIdentifier(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export interface EventResolution {
  resolved: boolean;
  unresolvedReason?: string;
  transaction?: ModelTransaction;
  handler?: ModelHandler;
  operation?: ModelOperation;
  server?: AssignedParameter;
  period?: string;
  deadline?: string;
  execution?: string;
}

/**
 * Resolves an output event (the Event_Name reported by MAST results) through
 * Transaction -> Event_Handler (Output_Event) -> Operation/Server.
 */
export function resolveOutputEvent(
  structure: ParsedModelStructure,
  outputEvent: string,
  assignedServers?: AssignedParameter[],
): EventResolution {
  for (const transaction of structure.transactions) {
    const handler = transaction.handlers.find((item) =>
      sameIdentifier(item.outputEvent, outputEvent),
    );
    if (!handler) continue;
    const operation = handler.operation
      ? structure.operations.find((item) =>
          sameIdentifier(item.name, handler.operation),
        )
      : undefined;
    const serverName = handler.server;
    const assignedServer = serverName
      ? assignedServers?.find((item) => sameIdentifier(item.name, serverName))
      : undefined;
    const server =
      assignedServer ??
      (serverName
        ? structure.servers.find((item) =>
            sameIdentifier(item.name, serverName),
          )
        : undefined);
    const externalEvent =
      transaction.externalEvents.find((item) =>
        sameIdentifier(item.name, handler.inputEvent),
      ) ?? transaction.externalEvents[0];
    const period = externalEvent?.period ?? externalEvent?.minInterarrival;
    const deadlineEntry =
      transaction.deadlines.find(
        (item) =>
          sameIdentifier(item.internalEventName, outputEvent) &&
          (!item.referencedEvent ||
            sameIdentifier(item.referencedEvent, handler.inputEvent)),
      ) ??
      transaction.deadlines.find((item) =>
        sameIdentifier(item.referencedEvent, handler.inputEvent),
      ) ??
      transaction.deadlines[0];
    const missing: string[] = [];
    if (!operation) missing.push('operation');
    if (!serverName || !server) missing.push('server');
    return {
      resolved: missing.length === 0,
      unresolvedReason:
        missing.length > 0
          ? `Could not find ${missing.join(' or ')} in the model structure`
          : undefined,
      transaction,
      handler,
      operation,
      server,
      period,
      deadline: deadlineEntry?.deadline ?? server?.deadline,
      execution: operation?.execution,
    };
  }
  return {
    resolved: false,
    unresolvedReason: `Output event "${outputEvent}" was not found in the model's Event_Handlers`,
  };
}

function parseNumberValue(value: string | undefined): number | null {
  if (!value) return null;
  const numeric = Number(value.replace(',', '.').replace(/%$/, ''));
  return Number.isFinite(numeric) ? numeric : null;
}

function isUnbounded(value: string | undefined): boolean {
  return Boolean(value && (/E\+?100\b/i.test(value) || /inf/i.test(value)));
}

function responseValue(values: ResponseTime[]): {
  worstResponse?: string;
  unbounded: boolean;
} {
  if (values.length === 0) return { unbounded: false };
  // Prefer the largest finite response; if any value is unbounded, report it.
  const unbounded = values.some((item) => isUnbounded(item.value));
  if (unbounded) return { worstResponse: values[0].value, unbounded: true };
  let max = values[0];
  let maxValue = parseNumberValue(values[0].value) ?? -Infinity;
  for (const item of values.slice(1)) {
    const numeric = parseNumberValue(item.value);
    if (numeric !== null && numeric > maxValue) {
      max = item;
      maxValue = numeric;
    }
  }
  return { worstResponse: max.value, unbounded: false };
}

export interface TaskRow {
  event: string;
  flow: string;
  transactionName?: string;
  taskName?: string;
  resolved: boolean;
  unresolvedReason?: string;
  operation?: string;
  server?: string;
  policy?: string;
  preassigned?: string;
  period?: string;
  execution?: string;
  deadline?: string;
  priority?: string;
  worstResponse?: string;
  worstUnbounded: boolean;
  bestResponse?: string;
  jitter?: string;
  blocking?: string;
  suspensions?: string;
  slack?: string;
  utilizationPercent?: number;
  deadlineNumeric?: number;
  responseNumeric?: number;
}

/**
 * Builds flat task rows from parsed MAST results by joining each timing
 * result (keyed by output event) with the model structure. Rows that cannot be
 * resolved are kept with resolved=false so the UI can show them explicitly.
 */
export function buildTaskRows(
  parsed: ParsedRun,
  modelText: string,
  assignedModelText?: string,
): TaskRow[] {
  const structure = parseModelStructure(modelText);
  const assignedServers = assignedModelText
    ? parseModelServers(assignedModelText)
    : undefined;
  const rows: TaskRow[] = [];
  for (const tx of parsed.transactions) {
    const timings =
      tx.timingResults.length > 0
        ? tx.timingResults
        : [
            {
              eventName: '—',
              worstResponseTimes: [],
              bestResponseTimes: [],
              jitters: [],
            },
          ];
    for (const timing of timings) {
      const event = timing.eventName;
      const resolution = resolveOutputEvent(structure, event, assignedServers);
      const { worstResponse, unbounded } = responseValue(
        timing.worstResponseTimes,
      );
      const best = responseValue(timing.bestResponseTimes).worstResponse;
      const jitter = responseValue(timing.jitters).worstResponse;
      const executionNumeric = parseNumberValue(resolution.execution);
      const periodNumeric = parseNumberValue(resolution.period);
      const deadlineNumeric =
        parseNumberValue(resolution.deadline) ??
        parseNumberValue(resolution.server?.deadline);
      const responseNumeric = unbounded
        ? undefined
        : (parseNumberValue(worstResponse) ?? undefined);
      rows.push({
        event,
        flow: tx.name,
        transactionName: resolution.transaction?.name,
        taskName:
          resolution.operation?.name ??
          (resolution.handler?.operation || undefined) ??
          resolution.transaction?.name,
        resolved: resolution.resolved,
        unresolvedReason: resolution.unresolvedReason,
        operation: resolution.operation?.name ?? resolution.handler?.operation,
        server: resolution.handler?.server,
        policy: resolution.server?.policy,
        preassigned: resolution.server?.preassigned,
        period: resolution.period,
        execution: resolution.execution,
        deadline: resolution.deadline ?? resolution.server?.deadline,
        priority: resolution.server?.priority,
        worstResponse,
        worstUnbounded: unbounded,
        bestResponse: best,
        jitter,
        blocking: timing.worstBlockingTime,
        suspensions: timing.numSuspensions,
        slack: tx.slack,
        utilizationPercent:
          executionNumeric !== null &&
          periodNumeric !== null &&
          periodNumeric > 0
            ? (executionNumeric / periodNumeric) * 100
            : undefined,
        deadlineNumeric: deadlineNumeric ?? undefined,
        responseNumeric,
      });
    }
  }
  return rows;
}

/** Small read-only structure summary for text-owned models. */
export function summarizeModelStructure(text: string): string[] {
  if (!text.trim()) return [];
  const structure = parseModelStructure(text);
  const lines: string[] = [];
  if (structure.modelName) lines.push(`Model: ${structure.modelName}`);
  lines.push(
    `Processing resources: ${structure.processors.length}${
      structure.processors.length > 0 ? ` (${structure.processors.join(', ')})` : ''
    }`,
  );
  const policies = new Set(
    structure.servers.map((server) => normalisePolicy(server.policy)),
  );
  if (policies.size > 0) {
    lines.push(
      `Scheduling policies: ${Array.from(policies).sort().join(', ')}`,
    );
  }
  lines.push(`Scheduling servers: ${structure.servers.length}`);
  lines.push(`Operations: ${structure.operations.length}`);
  lines.push(`Transactions: ${structure.transactions.length}`);
  const assignable = structure.servers.filter(
    (server) => normalizePreassigned(server.preassigned) === 'NO',
  ).length;
  if (structure.servers.length > 0) {
    lines.push(`Servers to be assigned by MAST: ${assignable}`);
  }
  return lines;
}

export function normalisePolicy(policy: string | undefined): string {
  if (!policy) return '';
  if (/fixed_priority|non_preemptible_fp/i.test(policy)) return 'Fixed_Priority';
  if (/edf/i.test(policy)) return 'EDF';
  if (/interrupt/i.test(policy)) return 'Interrupt_FP';
  return policy;
}

export function normalizePreassigned(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (/^(yes|true)$/i.test(value.trim())) return 'YES';
  if (/^(no|false)$/i.test(value.trim())) return 'NO';
  return value.trim().toUpperCase();
}
