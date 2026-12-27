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
  type TimingResult,
  type TransactionResult,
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
  inputEvents: string[];
  outputEvent?: string;
  outputEvents: string[];
  operation?: string;
  server?: string;
  type?: string;
}

export interface ModelDeadline {
  deadline: string;
  referencedEvent?: string;
  internalEventName?: string;
  requirementType?: string;
}

export interface ModelTransaction {
  name: string;
  externalEvents: ModelEvent[];
  internalEvents: ModelEvent[];
  deadlines: ModelDeadline[];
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

function parenRecords(block: string): string[] {
  const trimmed = block.trim();
  if (!trimmed.startsWith('(')) return [];
  const inner = trimmed.slice(1, -1).trimStart();
  if (!inner) return [];
  if (!inner.startsWith('(')) return [trimmed];
  const records: string[] = [];
  let index = 1;
  while (index < trimmed.length) {
    const openIndex = trimmed.indexOf('(', index);
    if (openIndex < 0) break;
    const record = extractParenBlock(trimmed, openIndex);
    if (!record) break;
    records.push(record);
    index = openIndex + record.length;
  }
  return records;
}

function splitRecords(block: string | undefined): string[] {
  if (!block) return [];
  const records = parenRecords(block);
  if (records.length > 0) return records;
  // Records in MAST lists are parenthesized and start with a "Type =>" field
  // in events and handlers. Fall back to naive splitting for simplified
  // declarations without parentheses.
  const parts = block.split(/(?=\bType\s*=>)/i);
  const fallback = parts.slice(1);
  if (fallback.length > 0) return fallback;
  return block.split(/(?=\bName\s*=>)/i).slice(1);
}

function parseIdList(block: string, field: string): string[] {
  const re = new RegExp(`\\b${field}\\s*=>\\s*\\(`, 'i');
  const match = re.exec(block);
  if (match) {
    const openIndex = block.indexOf('(', match.index);
    const paren = extractParenBlock(block, openIndex);
    if (paren) {
      return paren
        .slice(1, -1)
        .split(/[,\s]+/)
        .map(clean)
        .filter((value): value is string => Boolean(value));
    }
  }
  const single = simpleField(block, field);
  return single ? [single] : [];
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

function parseDeadlines(block: string | undefined): ModelDeadline[] {
  if (!block) return [];
  const deadlines: ModelDeadline[] = [];
  for (const eventBlock of splitRecords(block)) {
    const eventName = simpleField(eventBlock, 'Name');
    const requirementsBlock = subBlock(eventBlock, 'Timing_Requirements');
    const requirements = requirementsBlock ? parenRecords(requirementsBlock) : [];
    let foundForEvent = false;
    for (const requirement of requirements) {
      const deadline = simpleField(requirement, 'Deadline');
      if (!deadline) continue;
      deadlines.push({
        deadline,
        referencedEvent: simpleField(requirement, 'Referenced_Event'),
        internalEventName: eventName,
        requirementType: simpleField(requirement, 'Type'),
      });
      foundForEvent = true;
    }
    if (foundForEvent) continue;
    const directDeadline = simpleField(eventBlock, 'Deadline');
    if (directDeadline) {
      deadlines.push({
        deadline: directDeadline,
        referencedEvent: simpleField(eventBlock, 'Referenced_Event'),
        internalEventName: eventName,
      });
    }
  }
  if (deadlines.length === 0) {
    // Fallback for simplified declarations without per-event records.
    for (const chunk of block.split(/(?=\bType\s*=>)/i).slice(1)) {
      const deadline = simpleField(chunk, 'Deadline');
      if (!deadline) continue;
      deadlines.push({
        deadline,
        referencedEvent: simpleField(chunk, 'Referenced_Event'),
        internalEventName: simpleField(chunk, 'Name'),
        requirementType: simpleField(chunk, 'Type'),
      });
    }
  }
  if (deadlines.length === 0) {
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
    const inputEvents = [
      ...(inputEvent ? [inputEvent] : []),
      ...parseIdList(record, 'Input_Events_List'),
    ];
    const outputEvents = [
      ...(outputEvent ? [outputEvent] : []),
      ...parseIdList(record, 'Output_Events_List'),
    ];
    const operation = simpleField(record, 'Activity_Operation');
    const server = simpleField(record, 'Activity_Server');
    if (
      inputEvents.length === 0 &&
      outputEvents.length === 0 &&
      !operation &&
      !server
    ) {
      continue;
    }
    handlers.push({
      type: simpleField(record, 'Type'),
      inputEvent,
      inputEvents,
      outputEvent,
      outputEvents,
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
    const handler = transaction.handlers.find(
      (item) =>
        item.outputEvents.some((event) =>
          sameIdentifier(event, outputEvent),
        ) || sameIdentifier(item.outputEvent, outputEvent),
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
    const inputEventName = handler.inputEvent ?? handler.inputEvents[0];
    const externalEvent =
      transaction.externalEvents.find((item) =>
        sameIdentifier(item.name, inputEventName),
      ) ?? transaction.externalEvents[0];
    const period = externalEvent?.period ?? externalEvent?.minInterarrival;
    const eventDeadlines = transaction.deadlines.filter((item) =>
      sameIdentifier(item.internalEventName, outputEvent),
    );
    const deadlineEntry =
      eventDeadlines.find(
        (item) =>
          !item.referencedEvent ||
          sameIdentifier(item.referencedEvent, inputEventName),
      ) ??
      eventDeadlines[0] ??
      transaction.deadlines.find((item) =>
        sameIdentifier(item.referencedEvent, inputEventName),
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
  eventDeadline?: string;
  eventDeadlineMet?: boolean;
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

export interface BuildTaskRowsOptions {
  /** Emit one row per transaction internal event, even if it has no timing result. */
  perInternalEvent?: boolean;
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
  options: BuildTaskRowsOptions = {},
): TaskRow[] {
  const structure = parseModelStructure(modelText);
  const assignedServers = assignedModelText
    ? parseModelServers(assignedModelText)
    : undefined;
  const rows: TaskRow[] = [];
  for (const tx of parsed.transactions) {
    const structureTx = structure.transactions.find((item) =>
      sameIdentifier(item.name, tx.name),
    );
    let timings: TimingResult[];
    if (options.perInternalEvent) {
      const eventNames = structureTx?.internalEvents.map((event) => event.name) ?? [];
      for (const timing of tx.timingResults) {
        if (!eventNames.some((name) => sameIdentifier(name, timing.eventName))) {
          eventNames.push(timing.eventName);
        }
      }
      if (eventNames.length === 0 && tx.timingResults.length === 0) {
        eventNames.push('—');
      }
      timings = eventNames.map(
        (eventName) =>
          tx.timingResults.find((timing) =>
            sameIdentifier(timing.eventName, eventName),
          ) ?? {
            eventName,
            worstResponseTimes: [],
            bestResponseTimes: [],
            jitters: [],
          },
      );
    } else {
      timings =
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
    }
    for (const timing of timings) {
      const event = timing.eventName;
      const resolution = resolveOutputEvent(structure, event, assignedServers);
      const eventDeadlines =
        structureTx?.deadlines.filter((item) =>
          sameIdentifier(item.internalEventName, event),
        ) ?? [];
      const eventDeadline = eventDeadlines[0]?.deadline;
      const eventDeadlineMet =
        eventDeadlines.length > 0
          ? eventDeadlines.every((requirement) =>
              isDeadlineMet(tx, requirement),
            )
          : undefined;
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
      const operationName =
        resolution.operation?.name ??
        (resolution.handler?.operation || undefined);
      const serverName =
        resolution.server?.name ??
        resolution.handler?.server ??
        undefined;
      rows.push({
        event,
        flow: tx.name,
        transactionName: resolution.transaction?.name,
        taskName:
          serverName ??
          operationName ??
          resolution.transaction?.name,
        resolved: resolution.resolved,
        unresolvedReason: resolution.unresolvedReason,
        operation: operationName,
        server: serverName,
        policy: resolution.server?.policy,
        preassigned: resolution.server?.preassigned,
        period: resolution.period,
        execution: resolution.execution,
        deadline: resolution.deadline ?? resolution.server?.deadline,
        eventDeadline,
        eventDeadlineMet,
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
  // Task labels default to the scheduling server name. When several task rows
  // share the same server, disambiguate them as "server (operation)".
  const taskNameCounts = new Map<string, number>();
  for (const row of rows) {
    const key = (row.taskName ?? '').trim().toLowerCase();
    if (!key) continue;
    taskNameCounts.set(key, (taskNameCounts.get(key) ?? 0) + 1);
  }
  for (const row of rows) {
    const key = (row.taskName ?? '').trim().toLowerCase();
    if (!key || (taskNameCounts.get(key) ?? 0) <= 1) continue;
    if (row.operation) {
      row.taskName = `${row.taskName} (${row.operation})`;
    }
  }
  return rows;
}

/**
 * Returns the transaction's terminal (output) events: events produced by a
 * handler and not consumed as input by any other handler in the transaction.
 */
export function getTransactionOutputEvents(
  transaction: ModelTransaction,
): string[] {
  const produced = new Map<string, string>();
  const consumed = new Set<string>();
  for (const handler of transaction.handlers) {
    const outputs =
      handler.outputEvents && handler.outputEvents.length > 0
        ? handler.outputEvents
        : handler.outputEvent
          ? [handler.outputEvent]
          : [];
    const inputs =
      handler.inputEvents && handler.inputEvents.length > 0
        ? handler.inputEvents
        : handler.inputEvent
          ? [handler.inputEvent]
          : [];
    for (const output of outputs) {
      const key = output.trim().toLowerCase();
      if (key && !produced.has(key)) produced.set(key, output);
    }
    for (const input of inputs) {
      const key = input.trim().toLowerCase();
      if (key) consumed.add(key);
    }
  }
  return Array.from(produced.entries())
    .filter(([key]) => !consumed.has(key))
    .map(([, name]) => name);
}

export interface TransactionOutputResult {
  outputEvent: string;
  timing: TimingResult;
  deadlineEntry: ModelDeadline;
  deadline: string;
  referencedEvent?: string;
  worstResponse: string;
  worstUnbounded: boolean;
  responseNumeric?: number;
  deadlineNumeric?: number;
}

/**
 * Resolves the first-level transaction summary from the transaction's single
 * output event and its end-to-end deadline. Returns undefined unless the
 * transaction has exactly one terminal output event, that event has a
 * deadline, and MAST reported a worst global response time for it.
 */
export function resolveTransactionOutputResult(
  tx: TransactionResult,
  transaction: ModelTransaction | undefined,
): TransactionOutputResult | undefined {
  if (!transaction) return undefined;
  const outputs = getTransactionOutputEvents(transaction);
  if (outputs.length !== 1) return undefined;
  const outputEvent = outputs[0];
  const deadlineEntry = transaction.deadlines.find((item) =>
    sameIdentifier(item.internalEventName, outputEvent),
  );
  if (!deadlineEntry?.deadline) return undefined;
  const matchingTimings = tx.timingResults.filter((timing) =>
    sameIdentifier(timing.eventName, outputEvent),
  );
  if (matchingTimings.length !== 1) return undefined;
  const timing = matchingTimings[0];
  let worstResponse: string | undefined;
  let worstUnbounded = false;
  if (deadlineEntry.referencedEvent) {
    const referenced = timing.worstResponseTimes.find((item) =>
      sameIdentifier(item.event, deadlineEntry.referencedEvent),
    );
    if (!referenced) return undefined;
    worstResponse = referenced.value;
    worstUnbounded = isUnbounded(referenced.value);
  } else {
    const worst = responseValue(timing.worstResponseTimes);
    if (worst.worstResponse === undefined) return undefined;
    worstResponse = worst.worstResponse;
    worstUnbounded = worst.unbounded;
  }
  return {
    outputEvent,
    timing,
    deadlineEntry,
    deadline: deadlineEntry.deadline,
    referencedEvent: deadlineEntry.referencedEvent,
    worstResponse,
    worstUnbounded,
    responseNumeric: worstUnbounded
      ? undefined
      : (parseNumberValue(worstResponse) ?? undefined),
    deadlineNumeric: parseNumberValue(deadlineEntry.deadline) ?? undefined,
  };
}

function deadlineResponseValue(
  timing: TimingResult,
  requirement: ModelDeadline,
): string | undefined {
  if (/local/i.test(requirement.requirementType ?? '')) {
    return timing.worstLocalResponseTime;
  }
  if (requirement.referencedEvent) {
    return timing.worstResponseTimes.find((item) =>
      sameIdentifier(item.event, requirement.referencedEvent),
    )?.value;
  }
  return responseValue(timing.worstResponseTimes).worstResponse;
}

function isDeadlineMet(
  tx: TransactionResult,
  requirement: ModelDeadline,
): boolean {
  const timing = requirement.internalEventName
    ? tx.timingResults.find((item) =>
        sameIdentifier(item.eventName, requirement.internalEventName),
      )
    : tx.timingResults.find((item) =>
        item.worstResponseTimes.some(
          (response) =>
            requirement.referencedEvent !== undefined &&
            sameIdentifier(response.event, requirement.referencedEvent),
        ),
      );
  if (!timing) return false;
  const responseValueText = deadlineResponseValue(timing, requirement);
  if (responseValueText === undefined || isUnbounded(responseValueText)) {
    return false;
  }
  const response = parseNumberValue(responseValueText);
  const deadline = parseNumberValue(requirement.deadline);
  if (response === null || deadline === null) return false;
  return response <= deadline;
}

/**
 * A transaction is schedulable when all of its timing deadlines are met,
 * independently of whether its terminal output event has a deadline.
 */
export function isTransactionSchedulable(
  tx: TransactionResult,
  transaction: ModelTransaction | undefined,
): boolean {
  if (!transaction || transaction.deadlines.length === 0) return true;
  return transaction.deadlines.every((requirement) =>
    isDeadlineMet(tx, requirement),
  );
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
