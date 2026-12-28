/**
 * Reverse parser: MAST readable .txt model -> graphical VisualModel.
 *
 * Used by the Visual page of text-owned cases so every case can be inspected
 * in the graphical editor. The parser supports the object categories and
 * policy variants used by the bundled examples and visual-editor models. If
 * unknown constructs are found their descriptions are returned in
 * `unsupported` so the UI can keep the graphical view read-only instead of
 * silently losing information on conversion.
 */
import {
  createDefaultVisualModel,
  createVisualEventHandler,
  createVisualExternalEvent,
  createVisualInternalEvent,
  createVisualOperation,
  createVisualNetwork,
  createVisualNetworkDriver,
  createVisualProcessor,
  createVisualScheduler,
  createVisualServer,
  createVisualSharedResource,
  createVisualSimpleTimingRequirement,
  createVisualTransaction,
  NEW_SCHED_PARAMETERS_TYPES,
  SIMPLE_TIMING_REQUIREMENT_TYPES,
  TIMING_REQUIREMENT_TYPES,
  type ExternalEventType,
  type NewSchedParametersType,
  type ServerPolicy,
  type SharedResourceType,
  type SchedulerPolicy,
  type SimpleTimingRequirementType,
  type TimingRequirementType,
  type VisualEventHandlerType,
  type VisualSimpleTimingRequirement,
  type VisualModel,
  type VisualProcessor,
  type VisualServer,
  type VisualSharedResource,
} from './mastModel';

interface MastRecord {
  __record: true;
  fields: Record<string, MastValue>;
}

type MastValue = string | MastRecord | MastValue[];

interface MastToken {
  type: 'punct' | 'word' | 'string' | 'number';
  value: string;
}

export interface MastToVisualResult {
  parsed: boolean;
  error?: string;
  model: VisualModel;
  unsupported: string[];
  warnings: string[];
}

function tokenize(text: string): MastToken[] {
  const tokens: MastToken[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '-' && next === '-') {
      const newline = text.indexOf('\n', i);
      i = newline < 0 ? text.length : newline + 1;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let value = '';
      while (j < text.length) {
        if (text[j] === '\\' && j + 1 < text.length) {
          value += text[j + 1];
          j += 2;
          continue;
        }
        if (text[j] === '"') {
          j += 1;
          break;
        }
        value += text[j];
        j += 1;
      }
      tokens.push({ type: 'string', value });
      i = j;
      continue;
    }
    if ((ch === '=' && next === '>') || (ch === ':' && next === '=')) {
      tokens.push({ type: 'punct', value: '=>' });
      i += 2;
      continue;
    }
    if ('(),;'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch });
      i += 1;
      continue;
    }
    const numMatch = /^[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[Ee][+-]?\d+)?/.exec(
      text.slice(i),
    );
    if (numMatch) {
      tokens.push({ type: 'number', value: numMatch[0] });
      i += numMatch[0].length;
      continue;
    }
    const wordMatch = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(text.slice(i));
    if (wordMatch) {
      tokens.push({ type: 'word', value: wordMatch[0] });
      i += wordMatch[0].length;
      continue;
    }
    // Unknown character: skip it.
    i += 1;
  }
  return tokens;
}

class ModelTextParser {
  private pos = 0;

  constructor(private readonly tokens: MastToken[]) {}

  private peek(offset = 0): MastToken | undefined {
    return this.tokens[this.pos + offset];
  }

  private next(): MastToken {
    const token = this.tokens[this.pos];
    if (!token) throw new Error('Unexpected end of MAST model');
    this.pos += 1;
    return token;
  }

  private isPunct(value: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token?.type === 'punct' && token.value === value;
  }

  parseTopLevel(): Array<{ kind: string; value: MastValue }> {
    const elements: Array<{ kind: string; value: MastValue }> = [];
    while (this.pos < this.tokens.length) {
      while (this.isPunct(',') || this.isPunct(';')) this.next();
      const token = this.peek();
      if (!token) break;
      if (token.type !== 'word' && token.type !== 'string') {
        this.next();
        continue;
      }
      const kind = this.next().value;
      if (!this.isPunct('(')) {
        // Unknown stray token: skip until ; or next block.
        while (this.pos < this.tokens.length && !this.isPunct(';')) this.next();
        continue;
      }
      const value = this.parseGroup();
      if (this.isPunct(';')) this.next();
      elements.push({ kind: kind.toLowerCase(), value });
    }
    return elements;
  }

  private parseGroup(): MastValue {
    this.next(); // '('
    if (this.isPunct(')')) {
      this.next();
      return [];
    }
    const first = this.peek();
    const second = this.peek(1);
    if (
      first &&
      second &&
      (first.type === 'word' || first.type === 'string') &&
      second.type === 'punct' &&
      second.value === '=>'
    ) {
      return this.parseRecordBody();
    }
    return this.parseListBody();
  }

  private parseRecordBody(): MastRecord {
    const fields: Record<string, MastValue> = {};
    while (this.pos < this.tokens.length) {
      if (this.isPunct(')')) {
        this.next();
        break;
      }
      if (this.isPunct(',') || this.isPunct(';')) {
        this.next();
        continue;
      }
      const keyToken = this.peek();
      if (!keyToken || keyToken.type === 'punct') {
        this.next();
        continue;
      }
      this.next();
      if (this.isPunct('=>')) this.next();
      fields[keyToken.value.toLowerCase()] = this.parseValue();
      if (this.isPunct(',') || this.isPunct(';')) this.next();
    }
    return { __record: true, fields };
  }

  private parseListBody(): MastValue[] {
    const list: MastValue[] = [];
    while (this.pos < this.tokens.length) {
      if (this.isPunct(')')) {
        this.next();
        break;
      }
      if (this.isPunct(',') || this.isPunct(';')) {
        this.next();
        continue;
      }
      list.push(this.parseValue());
      if (this.isPunct(',') || this.isPunct(';')) this.next();
    }
    return list;
  }

  private parseValue(): MastValue {
    const token = this.peek();
    if (!token) return '';
    if (token.type === 'punct' && token.value === '(') {
      return this.parseGroup();
    }
    if (token.type === 'punct') {
      this.next();
      return '';
    }
    this.next();
    return token.value;
  }
}

function asRecord(value: MastValue | undefined): MastRecord | undefined {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    value.__record === true
  ) {
    return value;
  }
  return undefined;
}

function field(record: MastRecord | undefined, name: string): MastValue | undefined {
  return record?.fields[name.toLowerCase()];
}

function scalar(value: MastValue | undefined): string | undefined {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value) && value.length === 1 && typeof value[0] === 'string') {
    return value[0].trim();
  }
  return undefined;
}

function scalarList(value: MastValue | undefined): string[] {
  if (value === undefined) return [];
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item) => scalarList(item));
  }
  return [];
}

function recordList(value: MastValue | undefined): MastRecord[] {
  if (value === undefined) return [];
  if (Array.isArray(value)) {
    return value.flatMap((item) => recordList(item));
  }
  const record = asRecord(value);
  return record ? [record] : [];
}

function strField(
  record: MastRecord | undefined,
  name: string,
  fallback = '',
): string {
  return scalar(field(record, name)) ?? fallback;
}

function numField(
  record: MastRecord | undefined,
  name: string,
  fallback: string,
): string {
  return scalar(field(record, name)) ?? fallback;
}

function boolField(
  record: MastRecord | undefined,
  name: string,
  fallback = false,
): boolean {
  const value = scalar(field(record, name));
  if (value === undefined) return fallback;
  return /^(yes|true)$/i.test(value);
}

function policyFromText(
  value: string,
  unsupported: string[],
  label: string,
): ServerPolicy {
  const lower = value.trim().toLowerCase();
  if (lower === 'fixed_priority_policy' || lower === 'fixed_priority') {
    return 'fixed_priority';
  }
  if (lower === 'edf_policy' || lower === 'edf') return 'edf';
  if (lower === 'non_preemptible_fp_policy') return 'non_preemptible_fp';
  if (lower === 'interrupt_fp_policy') return 'interrupt_fp';
  if (lower === 'polling_policy') return 'polling';
  if (lower === 'sporadic_server_policy') return 'sporadic_server';
  if (lower) unsupported.push(`${label}: unsupported policy "${value}"`);
  return 'fixed_priority';
}

const SHARED_TYPES: SharedResourceType[] = [
  'Immediate_Ceiling_Resource',
  'Priority_Inheritance_Resource',
  'SRP_Resource',
];

function timingTypeFromText(
  value: string,
  unsupported: string[],
  label: string,
): TimingRequirementType | '' {
  if (!value) return '';
  const match = TIMING_REQUIREMENT_TYPES.find(
    (item) => item.toLowerCase() === value.trim().toLowerCase(),
  );
  if (match) return match;
  unsupported.push(`${label}: unsupported timing requirement "${value}"`);
  return 'Hard_Global_Deadline';
}

function simpleTimingTypeFromText(
  value: string,
  unsupported: string[],
  label: string,
): SimpleTimingRequirementType {
  const match = SIMPLE_TIMING_REQUIREMENT_TYPES.find(
    (item) => item.toLowerCase() === value.trim().toLowerCase(),
  );
  if (match) return match;
  unsupported.push(`${label}: unsupported timing requirement "${value}"`);
  return 'Hard_Global_Deadline';
}

function parseSimpleTimingRequirementRecord(
  record: MastRecord,
  unsupported: string[],
  label: string,
): VisualSimpleTimingRequirement {
  const type = simpleTimingTypeFromText(
    strField(record, 'type', 'Hard_Global_Deadline'),
    unsupported,
    label,
  );
  return createVisualSimpleTimingRequirement({
    type,
    deadline: numField(record, 'deadline', ''),
    referencedEvent: strField(record, 'referenced_event', ''),
    ratio: numField(record, 'ratio', ''),
    maxOutputJitter: numField(record, 'max_output_jitter', ''),
  });
}

function eventTypeFromText(
  value: string,
  unsupported: string[],
  label: string,
): ExternalEventType {
  const lower = value.trim().toLowerCase();
  if (lower === 'periodic') return 'Periodic';
  if (lower === 'sporadic') return 'Sporadic';
  if (lower === 'unbounded') return 'Unbounded';
  if (lower === 'bursty') return 'Bursty';
  if (lower === 'singular') return 'Singular';
  unsupported.push(`${label}: unsupported external event type "${value}"`);
  return 'Periodic';
}

export function parseMastToVisual(text: string): MastToVisualResult {
  const unsupported: string[] = [];
  const warnings: string[] = [];
  if (!text.trim()) {
    return {
      parsed: false,
      error: 'The text model is empty.',
      model: createDefaultVisualModel(),
      unsupported,
      warnings,
    };
  }
  let elements: Array<{ kind: string; value: MastValue }>;
  try {
    const tokens = tokenize(text);
    if (tokens.length === 0) {
      return {
        parsed: false,
        error: 'No MAST blocks were found.',
        model: createDefaultVisualModel(),
        unsupported,
        warnings,
      };
    }
    elements = new ModelTextParser(tokens).parseTopLevel();
  } catch (error) {
    return {
      parsed: false,
      error: error instanceof Error ? error.message : String(error),
      model: createDefaultVisualModel(),
      unsupported,
      warnings,
    };
  }

  const model: VisualModel = {
    processors: [],
    networks: [],
    schedulers: [],
    servers: [],
    sharedResources: [],
    operations: [],
    transactions: [],
    layout: {},
  };
  const rawServers: Array<{ record: MastRecord; server: VisualServer }> = [];
  const pendingNetworkSchedulers: Array<{
    host: string;
    name: string;
    record: MastRecord;
    policyRecord?: MastRecord;
  }> = [];
  const predeclaredServerNames = new Set<string>();
  const predeclaredOperationNames = new Set<string>();
  for (const element of elements) {
    const record = asRecord(element.value);
    if (!record) continue;
    if (element.kind === 'scheduling_server') {
      predeclaredServerNames.add(strField(record, 'name', '').trim().toLowerCase());
    } else if (element.kind === 'operation') {
      predeclaredOperationNames.add(strField(record, 'name', '').trim().toLowerCase());
    }
  }
  const queuedInlineServerNames = new Set<string>();
  const queuedInlineOperationNames = new Set<string>();
  const legacyContextSwitchByProcessor = new Map<
    string,
    { worst: string; avg: string; best: string }
  >();

  const applyNetworkScheduler = (
    network: VisualModel['networks'][number],
    schedulerName: string,
    policyRecord: MastRecord | undefined,
  ) => {
    network.schedulerName = schedulerName;
    network.maxPriority = numField(
      policyRecord,
      'max_priority',
      network.maxPriority || '512',
    );
    network.minPriority = numField(
      policyRecord,
      'min_priority',
      network.minPriority || '1',
    );
    network.packetOverheadMaxSize = numField(
      policyRecord,
      'packet_overhead_max_size',
      network.packetOverheadMaxSize || '0.00',
    );
    network.packetOverheadAvgSize = numField(
      policyRecord,
      'packet_overhead_avg_size',
      network.packetOverheadAvgSize || '0.00',
    );
    network.packetOverheadMinSize = numField(
      policyRecord,
      'packet_overhead_min_size',
      network.packetOverheadMinSize || '0.00',
    );
  };

  const parseDriver = (driverRecord: MastRecord) => {
    const driverReference = (
      fieldName: string,
      kind: 'server' | 'operation',
    ): string => {
      const raw = field(driverRecord, fieldName);
      const direct = scalar(raw);
      if (direct !== undefined) return direct;
      const inline = asRecord(raw);
      if (!inline) return '';
      const inlineName = strField(inline, 'name', '');
      if (!inlineName.trim()) {
        unsupported.push(
          `Network driver: inline ${kind} in "${fieldName}" is missing Name`,
        );
        return '';
      }
      const key = inlineName.trim().toLowerCase();
      if (kind === 'server') {
        if (
          !predeclaredServerNames.has(key) &&
          !queuedInlineServerNames.has(key)
        ) {
          queuedInlineServerNames.add(key);
          elements.push({ kind: 'scheduling_server', value: inline });
        }
      } else if (
        !predeclaredOperationNames.has(key) &&
        !queuedInlineOperationNames.has(key)
      ) {
        queuedInlineOperationNames.add(key);
        elements.push({ kind: 'operation', value: inline });
      }
      return inlineName;
    };
    const rawType = strField(driverRecord, 'type', 'Packet_Driver');
    const type =
      rawType.toLowerCase() === 'character_packet_driver'
        ? ('Character_Packet_Driver' as const)
        : rawType.toLowerCase() === 'rtep_packet_driver'
          ? ('RTEP_Packet_Driver' as const)
          : ('Packet_Driver' as const);
    if (
      rawType.toLowerCase() !== 'packet_driver' &&
      rawType.toLowerCase() !== 'character_packet_driver' &&
      rawType.toLowerCase() !== 'rtep_packet_driver'
    ) {
      unsupported.push(`Network driver: unsupported type "${rawType}"`);
    }
    const rtaRaw = strField(driverRecord, 'rta_overhead_model', 'COUPLED');
    return createVisualNetworkDriver({
      type,
      messagePartitioning: boolField(driverRecord, 'message_partitioning', false),
      rtaOverheadModel:
        rtaRaw.toLowerCase() === 'decoupled' ? 'DECOUPLED' : 'COUPLED',
      packetServer: driverReference('packet_server', 'server'),
      packetSendOperation: driverReference('packet_send_operation', 'operation'),
      packetReceiveOperation: driverReference(
        'packet_receive_operation',
        'operation',
      ),
      characterServer: driverReference('character_server', 'server'),
      characterSendOperation: driverReference(
        'character_send_operation',
        'operation',
      ),
      characterReceiveOperation: driverReference(
        'character_receive_operation',
        'operation',
      ),
      characterTransmissionTime: numField(
        driverRecord,
        'character_transmission_time',
        '',
      ),
      numberOfStations: numField(driverRecord, 'number_of_stations', ''),
      tokenDelay: numField(driverRecord, 'token_delay', ''),
      failureTimeout: numField(driverRecord, 'failure_timeout', ''),
      tokenTransmissionRetries: numField(
        driverRecord,
        'token_transmission_retries',
        '',
      ),
      packetTransmissionRetries: numField(
        driverRecord,
        'packet_transmission_retries',
        '',
      ),
      packetInterruptServer: driverReference(
        'packet_interrupt_server',
        'server',
      ),
      packetIsrOperation: driverReference('packet_isr_operation', 'operation'),
      tokenCheckOperation: driverReference('token_check_operation', 'operation'),
      tokenManageOperation: driverReference('token_manage_operation', 'operation'),
      packetDiscardOperation: driverReference(
        'packet_discard_operation',
        'operation',
      ),
      tokenRetransmissionOperation: driverReference(
        'token_retransmission_operation',
        'operation',
      ),
      packetRetransmissionOperation: driverReference(
        'packet_retransmission_operation',
        'operation',
      ),
    });
  };

  for (const element of elements) {
    const record = asRecord(element.value);
    if (element.kind === 'model') continue;
    if (!record) {
      if (
        ['processing_resource', 'scheduler', 'scheduling_server', 'shared_resource', 'operation', 'transaction'].includes(
          element.kind,
        )
      ) {
        unsupported.push(`Malformed ${element.kind} block`);
      }
      continue;
    }
    if (element.kind === 'processing_resource') {
      const type = strField(record, 'type', 'Regular_Processor');
      const name = strField(record, 'name', 'processor');
      if (type.toLowerCase() === 'fixed_priority_network') {
        const transmissionRaw = strField(record, 'transmission', 'HALF_DUPLEX');
        model.networks.push(
          createVisualNetwork({
            name,
            type: 'Fixed_Priority_Network',
            maxPriority: numField(record, 'max_priority', '512'),
            minPriority: numField(record, 'min_priority', '1'),
            packetWorstOverhead: numField(record, 'packet_worst_overhead', '0.00'),
            packetAvgOverhead: numField(record, 'packet_avg_overhead', '0.00'),
            packetBestOverhead: numField(record, 'packet_best_overhead', '0.00'),
            transmission:
              transmissionRaw.toLowerCase() === 'full_duplex'
                ? 'FULL_DUPLEX'
                : 'HALF_DUPLEX',
            maxBlocking: numField(record, 'max_blocking', '0.00'),
            speedFactor: numField(record, 'speed_factor', '1.00'),
            maxPacketTransmissionTime: numField(
              record,
              'max_packet_transmission_time',
              '1.00',
            ),
            minPacketTransmissionTime: numField(
              record,
              'min_packet_transmission_time',
              '1.00',
            ),
            drivers: recordList(field(record, 'list_of_drivers')).map(
              parseDriver,
            ),
          }),
        );
        continue;
      }
      if (type.toLowerCase() === 'packet_based_network') {
        const transmissionRaw = strField(record, 'transmission', 'HALF_DUPLEX');
        model.networks.push(
          createVisualNetwork({
            name,
            type: 'Packet_Based_Network',
            transmission:
              transmissionRaw.toLowerCase() === 'full_duplex'
                ? 'FULL_DUPLEX'
                : 'HALF_DUPLEX',
            throughput: numField(record, 'throughput', '100.00'),
            maxBlocking: numField(record, 'max_blocking', '0.00'),
            maxPacketSize: numField(record, 'max_packet_size', '10000.00'),
            minPacketSize: numField(record, 'min_packet_size', '8.00'),
            maxPacketTransmissionTime: numField(
              record,
              'max_packet_transmission_time',
              '',
            ),
            minPacketTransmissionTime: numField(
              record,
              'min_packet_transmission_time',
              '',
            ),
            speedFactor: numField(record, 'speed_factor', '1.00'),
            packetOverheadMaxSize: '0.00',
            packetOverheadAvgSize: '0.00',
            packetOverheadMinSize: '0.00',
            drivers: recordList(field(record, 'list_of_drivers')).map(
              parseDriver,
            ),
          }),
        );
        continue;
      }
      if (!['Regular_Processor', 'Fixed_Priority_Processor'].includes(type)) {
        unsupported.push(`Processing_Resource "${name}": unsupported type "${type}"`);
      }
      const timerRecord = asRecord(field(record, 'system_timer'));
      legacyContextSwitchByProcessor.set(name.trim().toLowerCase(), {
        worst: numField(record, 'worst_context_switch', '0.00'),
        avg: numField(record, 'avg_context_switch', '0.00'),
        best: numField(record, 'best_context_switch', '0.00'),
      });
      model.processors.push(
        createVisualProcessor({
          name,
          type,
          speedFactor: numField(record, 'speed_factor', '1.00'),
          maxInterruptPriority: numField(record, 'max_interrupt_priority', '32767'),
          minInterruptPriority: numField(record, 'min_interrupt_priority', '1'),
          maxPriority: numField(record, 'max_priority', '1000'),
          minPriority: numField(record, 'min_priority', '1'),
          worstIsrSwitch: numField(record, 'worst_isr_switch', '0.00'),
          avgIsrSwitch: numField(record, 'avg_isr_switch', '0.00'),
          bestIsrSwitch: numField(record, 'best_isr_switch', '0.00'),
          systemTimer: timerRecord
            ? {
                type: strField(timerRecord, 'type', 'Ticker'),
                worstOverhead: numField(timerRecord, 'worst_overhead', '0.00'),
                period: numField(timerRecord, 'period', '0.00'),
              }
            : undefined,
        }),
      );
    } else if (element.kind === 'scheduler') {
      const name = strField(record, 'name', 'scheduler');
      const type = strField(record, 'type', 'Primary_Scheduler');
      const isSecondary = type.toLowerCase() === 'secondary_scheduler';
      if (!isSecondary && type.toLowerCase() !== 'primary_scheduler') {
        unsupported.push(`Scheduler "${name}": unsupported type "${type}"`);
      }
      const policyRecord = asRecord(field(record, 'policy'));
      const policyText = strField(policyRecord, 'type', 'Fixed_Priority');
      const host = strField(record, 'host', '');
      const isPacketNetworkPolicy = /^fp_packet_based/i.test(policyText);
      const network = model.networks.find(
        (item) =>
          !isSecondary &&
          host.trim() !== '' &&
          item.name.trim().toLowerCase() === host.trim().toLowerCase(),
      );
      if (network && (isPacketNetworkPolicy || network.type === 'Packet_Based_Network')) {
        applyNetworkScheduler(network, name, policyRecord);
        continue;
      }
      if (!isSecondary && isPacketNetworkPolicy) {
        pendingNetworkSchedulers.push({ host, name, record, policyRecord });
        continue;
      }
      const policy: SchedulerPolicy = /edf/i.test(policyText)
        ? 'edf'
        : 'fixed_priority';
      if (!/^(fixed_priority|edf)$/i.test(policyText)) {
        unsupported.push(`Scheduler "${name}": unsupported policy "${policyText}"`);
      }
      model.schedulers.push(
        createVisualScheduler(isSecondary ? '' : host, {
          name,
          type: isSecondary ? 'Secondary_Scheduler' : type,
          hostProcessor: isSecondary ? '' : host,
          server: isSecondary ? strField(record, 'server', '') : '',
          policy,
          worstContextSwitch: numField(policyRecord, 'worst_context_switch', '0.00'),
          avgContextSwitch: numField(policyRecord, 'avg_context_switch', '0.00'),
          bestContextSwitch: numField(policyRecord, 'best_context_switch', '0.00'),
          maxPriority: numField(policyRecord, 'max_priority', '1000'),
          minPriority: numField(policyRecord, 'min_priority', '1'),
        }),
      );
    } else if (element.kind === 'shared_resource') {
      const type = strField(record, 'type', 'Immediate_Ceiling_Resource');
      const name = strField(record, 'name', 'resource');
      const mapped = SHARED_TYPES.find(
        (item) => item.toLowerCase() === type.toLowerCase(),
      );
      if (!mapped) {
        unsupported.push(`Shared_Resource "${name}": unsupported type "${type}"`);
      }
      model.sharedResources.push(
        createVisualSharedResource({
          name,
          type: mapped ?? 'Immediate_Ceiling_Resource',
        }) as VisualSharedResource,
      );
    } else if (element.kind === 'scheduling_server') {
      const name = strField(record, 'name', 'server');
      const schedParams = asRecord(field(record, 'server_sched_parameters'));
      const policyText = strField(schedParams, 'type', 'Fixed_Priority_Policy');
      const policy = policyFromText(policyText, unsupported, `Server "${name}"`);
      const preassignedDefault = policy !== 'interrupt_fp' ? false : false;
      const preassigned = boolField(schedParams, 'preassigned', preassignedDefault);
      const sync = asRecord(field(record, 'synchronization_parameters'));
      let synchronizationType: string | undefined;
      let synchronizationPreassigned: boolean | undefined;
      if (sync) {
        synchronizationType = strField(sync, 'type', '');
        synchronizationPreassigned = boolField(sync, 'preassigned', false);
        if (synchronizationType.toLowerCase() !== 'srp_parameters') {
          unsupported.push(
            `Server "${name}": unsupported synchronization "${synchronizationType}"`,
          );
        }
      }
      const server = createVisualServer(
        strField(record, 'scheduler', '') ||
          strField(record, 'server_processing_resource', ''),
        {
          name,
          type: strField(record, 'type', 'Regular'),
          policy,
          priority:
            policy === 'sporadic_server'
              ? numField(schedParams, 'normal_priority', numField(schedParams, 'the_priority', '1'))
              : numField(schedParams, 'the_priority', '1'),
          deadline: numField(schedParams, 'deadline', ''),
          preassigned,
          pollingPeriod: numField(schedParams, 'polling_period', '10.00'),
          pollingWorstOverhead: numField(schedParams, 'polling_worst_overhead', '0.00'),
          pollingAvgOverhead: numField(schedParams, 'polling_avg_overhead', '0.00'),
          pollingBestOverhead: numField(schedParams, 'polling_best_overhead', '0.00'),
          normalPriority: numField(
            schedParams,
            'normal_priority',
            numField(schedParams, 'the_priority', '1'),
          ),
          backgroundPriority: numField(schedParams, 'background_priority', '1'),
          initialCapacity: numField(schedParams, 'initial_capacity', '1.00'),
          replenishmentPeriod: numField(schedParams, 'replenishment_period', '10.00'),
          maxPendingReplenishments: numField(
            schedParams,
            'max_pending_replenishments',
            '1',
          ),
          synchronizationType,
          synchronizationPreassigned,
        },
      );
      model.servers.push(server);
      rawServers.push({ record, server });
    } else if (element.kind === 'operation') {
      const name = strField(record, 'name', 'operation');
      const typeText = strField(record, 'type', 'Simple');
      const lower = typeText.toLowerCase();
      let newSchedParametersType: '' | NewSchedParametersType = '';
      let newSchedParametersPriority = '';
      if (field(record, 'new_sched_parameters') !== undefined) {
        const newSchedRecord = asRecord(field(record, 'new_sched_parameters'));
        if (!newSchedRecord) {
          unsupported.push(
            `Operation "${name}": malformed New_Sched_Parameters block`,
          );
        } else {
          const rawType = strField(newSchedRecord, 'type', '');
          const matchedType = NEW_SCHED_PARAMETERS_TYPES.find(
            (item) => item.toLowerCase() === rawType.trim().toLowerCase(),
          );
          if (matchedType) {
            newSchedParametersType = matchedType;
          } else {
            unsupported.push(
              `Operation "${name}": unsupported New_Sched_Parameters type "${rawType || '(empty)'}"`,
            );
          }
          newSchedParametersPriority = numField(
            newSchedRecord,
            'the_priority',
            '',
          );
        }
      }
      let type: 'Simple' | 'Composite' | 'Enclosing' | 'Message_Transmission' =
        'Simple';
      if (lower === 'composite') type = 'Composite';
      else if (lower === 'enclosing') type = 'Enclosing';
      else if (lower === 'message_transmission' || lower === 'message') {
        type = 'Message_Transmission';
      } else if (lower !== 'simple') {
        unsupported.push(`Operation "${name}": unsupported type "${typeText}"`);
      }
      const legacyResources = scalarList(
        field(record, 'shared_resources_list'),
      );
      const resourcesToLock = scalarList(
        field(record, 'shared_resources_to_lock'),
      );
      const resourcesToUnlock = scalarList(
        field(record, 'shared_resources_to_unlock'),
      );
      const explicitResources =
        resourcesToLock.length > 0 || resourcesToUnlock.length > 0;
      const sharedResources = explicitResources
        ? Array.from(new Set([...resourcesToLock, ...resourcesToUnlock]))
        : legacyResources;
      model.operations.push(
        createVisualOperation({
          name,
          type,
          newSchedParametersType,
          newSchedParametersPriority,
          worstExecution: numField(record, 'worst_case_execution_time', '1.00'),
          avgExecution: numField(record, 'avg_case_execution_time', ''),
          bestExecution: numField(record, 'best_case_execution_time', ''),
          sharedResources,
          sharedResourcesToLock: resourcesToLock,
          sharedResourcesToUnlock: resourcesToUnlock,
          compositeOperations: scalarList(field(record, 'composite_operation_list')),
          maxMessageSize:
            type === 'Message_Transmission'
              ? numField(record, 'max_message_size', '')
              : '',
          avgMessageSize:
            type === 'Message_Transmission'
              ? numField(record, 'avg_message_size', '')
              : '',
          minMessageSize:
            type === 'Message_Transmission'
              ? numField(record, 'min_message_size', '')
              : '',
        }),
      );
    } else if (element.kind === 'transaction') {
      const name = strField(record, 'name', 'transaction');
      const externalEvents = recordList(field(record, 'external_events')).map(
        (eventRecord, index) => {
          const eventName = strField(eventRecord, 'name', `e_${index + 1}`);
          const type = eventTypeFromText(
            strField(eventRecord, 'type', 'Periodic'),
            unsupported,
            `Event "${eventName}"`,
          );
          return createVisualExternalEvent(eventName, {
            type,
            period: numField(eventRecord, 'period', '100.00'),
            minInterarrival: numField(eventRecord, 'min_interarrival', '100.00'),
            avgInterarrival: numField(eventRecord, 'avg_interarrival', '100.00'),
            maxJitter: numField(eventRecord, 'max_jitter', '0.00'),
            phase: numField(eventRecord, 'phase', '0.00'),
            distribution: 'UNIFORM',
            boundInterval: numField(eventRecord, 'bound_interval', '100.00'),
            maxArrivals: numField(eventRecord, 'max_arrivals', '1'),
          });
        },
      );
      const internalEvents = recordList(field(record, 'internal_events')).map(
        (eventRecord, index) => {
          const eventName = strField(eventRecord, 'name', `o_${index + 1}`);
          const timingRecord = asRecord(field(eventRecord, 'timing_requirements'));
          const timingType = timingRecord
            ? timingTypeFromText(
                strField(timingRecord, 'type', 'Hard_Global_Deadline'),
                unsupported,
                `Internal event "${eventName}"`,
              )
            : '';
          if (timingRecord && timingType === 'Composite') {
            const requirements = recordList(
              field(timingRecord, 'requirements_list'),
            ).map((requirementRecord, reqIndex) =>
              parseSimpleTimingRequirementRecord(
                requirementRecord,
                unsupported,
                `Internal event "${eventName}" requirement ${reqIndex + 1}`,
              ),
            );
            return createVisualInternalEvent(eventName, {
              timingType,
              deadline: '',
              referencedEvent: '',
              ratio: '',
              maxOutputJitter: '',
              compositeRequirements: requirements,
            });
          }
          return createVisualInternalEvent(eventName, {
            timingType,
            deadline: timingRecord
              ? numField(timingRecord, 'deadline', '')
              : '',
            referencedEvent: timingRecord
              ? strField(timingRecord, 'referenced_event', '')
              : '',
            ratio: timingRecord
              ? numField(timingRecord, 'ratio', '')
              : '',
            maxOutputJitter: timingRecord
              ? numField(timingRecord, 'max_output_jitter', '')
              : '',
            compositeRequirements: [],
          });
        },
      );
      const handlers = recordList(field(record, 'event_handlers')).map(
        (handlerRecord) => {
          const rawType = strField(handlerRecord, 'type', 'Activity');
          const handlerTypes: Array<VisualEventHandlerType> = [
            'Activity',
            'System_Timed_Activity',
            'Concentrator',
            'Barrier',
            'Delivery_Server',
            'Query_Server',
            'Multicast',
            'Rate_Divisor',
            'Delay',
            'Offset',
          ];
          const lowerType = rawType.toLowerCase();
          const handlerType =
            handlerTypes.find((item) => item.toLowerCase() === lowerType) ??
            'Activity';
          if (!handlerTypes.some((item) => item.toLowerCase() === lowerType)) {
            unsupported.push(
              `Handler in "${name}": unsupported type "${rawType}"`,
            );
          }
          const rawDelivery = strField(handlerRecord, 'delivery_policy', 'SCAN');
          const rawRequest = strField(handlerRecord, 'request_policy', 'PRIORITY');
          const deliveryPolicy =
            rawDelivery.toLowerCase() === 'random' ? 'RANDOM' : 'SCAN';
          if (
            rawDelivery.toLowerCase() !== 'random' &&
            rawDelivery.toLowerCase() !== 'scan'
          ) {
            unsupported.push(
              `Handler in "${name}": unsupported delivery policy "${rawDelivery}"`,
            );
          }
          const requestPolicies = ['PRIORITY', 'FIFO', 'LIFO', 'SCAN'] as const;
          const requestPolicy =
            requestPolicies.find(
              (item) => item.toLowerCase() === rawRequest.toLowerCase(),
            ) ?? 'PRIORITY';
          if (
            !requestPolicies.some(
              (item) => item.toLowerCase() === rawRequest.toLowerCase(),
            )
          ) {
            unsupported.push(
              `Handler in "${name}": unsupported request policy "${rawRequest}"`,
            );
          }
          return createVisualEventHandler({
            type: handlerType,
            inputEvent: strField(handlerRecord, 'input_event', ''),
            outputEvent: strField(handlerRecord, 'output_event', ''),
            inputEvents: scalarList(field(handlerRecord, 'input_events_list')),
            outputEvents: scalarList(field(handlerRecord, 'output_events_list')),
            operation: strField(handlerRecord, 'activity_operation', ''),
            server: strField(handlerRecord, 'activity_server', ''),
            deliveryPolicy,
            requestPolicy,
            rateFactor: strField(handlerRecord, 'rate_factor', '2'),
            delayMinInterval: strField(handlerRecord, 'delay_min_interval', ''),
            delayMaxInterval: strField(handlerRecord, 'delay_max_interval', ''),
            referencedEvent: strField(handlerRecord, 'referenced_event', ''),
          });
        },
      );
      model.transactions.push(
        createVisualTransaction(name, {
          externalEvents,
          internalEvents,
          handlers,
        }),
      );
    } else {
      unsupported.push(`Unsupported top-level block "${element.kind}"`);
    }
  }

  for (const pending of pendingNetworkSchedulers) {
    const network = model.networks.find(
      (item) =>
        item.name.trim().toLowerCase() === pending.host.trim().toLowerCase(),
    );
    if (network) {
      applyNetworkScheduler(network, pending.name, pending.policyRecord);
    } else {
      unsupported.push(
        `Scheduler "${pending.name}": FP_Packet_Based host "${pending.host}" is not a network resource`,
      );
    }
  }

  // Resolve servers that reference a processing resource directly
  // (legacy Fixed_Priority_Processor models have no explicit Scheduler).
  for (const { server } of rawServers) {
    const ref = server.scheduler.trim();
    const existingScheduler = model.schedulers.find(
      (scheduler) => scheduler.name.toLowerCase() === ref.toLowerCase(),
    );
    if (existingScheduler) {
      server.scheduler = existingScheduler.name;
      continue;
    }
    const network = model.networks.find(
      (item) =>
        item.name.toLowerCase() === ref.toLowerCase() ||
        (item.schedulerName ?? '').trim().toLowerCase() === ref.toLowerCase(),
    );
    if (network) {
      server.scheduler = network.name;
      continue;
    }
    const processor = model.processors.find(
      (item) => item.name.toLowerCase() === ref.toLowerCase(),
    );
    if (processor) {
      const legacySwitch = legacyContextSwitchByProcessor.get(
        processor.name.trim().toLowerCase(),
      );
      model.schedulers.push(
        createVisualScheduler(processor.name, {
          name: processor.name,
          hostProcessor: processor.name,
          policy: 'fixed_priority',
          maxPriority: processor.maxPriority || '1000',
          minPriority: processor.minPriority || '1',
          worstContextSwitch: legacySwitch?.worst ?? '0.00',
          avgContextSwitch: legacySwitch?.avg ?? '0.00',
          bestContextSwitch: legacySwitch?.best ?? '0.00',
          implicit: true,
        }),
      );
      server.scheduler = processor.name;
      continue;
    }
    if (!ref) {
      const fallbackProcessor = model.processors[0];
      const existingScheduler = model.schedulers[0];
      if (existingScheduler) {
        server.scheduler = existingScheduler.name;
      } else if (fallbackProcessor) {
        const name = fallbackProcessor.name;
        const legacySwitch = legacyContextSwitchByProcessor.get(
          fallbackProcessor.name.trim().toLowerCase(),
        );
        model.schedulers.push(
          createVisualScheduler(fallbackProcessor.name, {
            name,
            hostProcessor: fallbackProcessor.name,
            policy: 'fixed_priority',
            maxPriority: fallbackProcessor.maxPriority || '1000',
            minPriority: fallbackProcessor.minPriority || '1',
            worstContextSwitch: legacySwitch?.worst ?? '0.00',
            avgContextSwitch: legacySwitch?.avg ?? '0.00',
            bestContextSwitch: legacySwitch?.best ?? '0.00',
            implicit: true,
          }),
        );
        server.scheduler = name;
      } else {
        unsupported.push(`Server "${server.name}" has no scheduler`);
      }
    } else {
      unsupported.push(
        `Server "${server.name}" references unknown scheduler "${ref}"`,
      );
    }
  }

  // Processors with no scheduler at all still need a visual scheduler node;
  // synthesize an implicit one for viewing.
  if (model.schedulers.length === 0) {
    for (const processor of model.processors) {
      const legacySwitch = legacyContextSwitchByProcessor.get(
        processor.name.trim().toLowerCase(),
      );
      model.schedulers.push(
        createVisualScheduler(processor.name, {
          name: processor.name,
          type: 'Primary_Scheduler',
          hostProcessor: processor.name,
          policy: 'fixed_priority',
          maxPriority: processor.maxPriority || '1000',
          minPriority: processor.minPriority || '1',
          worstContextSwitch: legacySwitch?.worst ?? '0.00',
          avgContextSwitch: legacySwitch?.avg ?? '0.00',
          bestContextSwitch: legacySwitch?.best ?? '0.00',
          implicit: processor.type === 'Fixed_Priority_Processor',
        }),
      );
    }
  }

  if (
    model.processors.length === 0 &&
    model.schedulers.length === 0 &&
    model.servers.length === 0 &&
    model.operations.length === 0 &&
    model.transactions.length === 0 &&
    model.sharedResources.length === 0
  ) {
    return {
      parsed: false,
      error: 'No recognized MAST model objects were found.',
      model,
      unsupported: Array.from(new Set(unsupported)),
      warnings,
    };
  }

  return {
    parsed: true,
    model,
    unsupported: Array.from(new Set(unsupported)),
    warnings,
  };
}

export function processorsOfType(
  model: VisualModel,
  type: string,
): VisualProcessor[] {
  return model.processors.filter((processor) => processor.type === type);
}
