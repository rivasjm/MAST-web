import { Fragment, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import type { CSSProperties } from 'react';
import {
  assignRateMonotonicPriorities,
  SIMPLE_TIMING_REQUIREMENT_TYPES,
  TIMING_REQUIREMENT_TYPES,
  VISUAL_EVENT_HANDLER_TYPES,
  createVisualEventHandler,
  createVisualExternalEvent,
  createVisualInternalEvent,
  createVisualNetwork,
  createVisualNetworkDriver,
  createVisualOperation,
  createVisualProcessor,
  createVisualScheduler,
  createVisualServer,
  createVisualSharedResource,
  createVisualSimpleTimingRequirement,
  createVisualTransaction,
  findServerDeadline,
  operationLockResources,
  operationUnlockResources,
  type DeliveryPolicy,
  type ExternalEventType,
  type RequestPolicy,
  type ServerPolicy,
  type SharedResourceType,
  type SchedulerPolicy,
  type SimpleTimingRequirementType,
  type TimingRequirementType,
  type VisualEventHandler,
  type VisualEventHandlerType,
  type VisualExternalEvent,
  type VisualInternalEvent,
  type VisualModel,
  type VisualNetwork,
  type VisualOperation,
  type VisualProcessor,
  type VisualScheduler,
  type VisualServer,
  type VisualSharedResource,
  type VisualSimpleTimingRequirement,
  type VisualTransaction,
  type VisualValidation,
} from '../lib/mastModel';
import type { VisualFocusTarget } from '../lib/workbench';
import { HelpTip } from './HelpTip';
import { Icon, type IconName } from './Icon';
import { ScreenHelp } from './ScreenHelp';
import { Tabs } from './Tabs';
import { usePropertiesResizer } from './usePropertiesResizer';
import {
  VisualCanvasBoard,
  type CanvasLink,
  type CanvasNode,
} from './VisualCanvasBoard';

interface VisualEditorProps {
  model: VisualModel;
  onChange: (model: VisualModel) => void;
  onSave?: () => void;
  onDiscard?: () => void;
  onCopy?: () => void;
  onDownload?: () => void;
  dirty?: boolean;
  saving?: boolean;
  validation: VisualValidation;
  readOnly?: boolean;
  page?: VisualPage;
  onPageChange?: (page: VisualPage) => void;
  focusSelection?: (VisualFocusTarget & { token: number }) | null;
  restoreSelection?: {
    token: number;
    selection: VisualSelectionState | null;
  } | null;
  onRestoreSelectionApplied?: (token: number) => void;
  onSelectionChange?: (selection: VisualSelectionState | null) => void;
  onVisualNavigate?: (navigation: {
    page: VisualPage;
    selection: VisualSelectionState;
  }) => void;
}

export type VisualPage =
  | 'resources'
  | 'servers'
  | 'shared'
  | 'operations'
  | 'transactions';
type SelectionKind =
  | 'processor'
  | 'network'
  | 'scheduler'
  | 'server'
  | 'shared'
  | 'operation'
  | 'transaction'
  | 'transaction-event'
  | 'transaction-handler';

export interface VisualSelectionState {
  kind: SelectionKind;
  id: string;
  /** Transaction that owns an event when kind is 'transaction-event'. */
  transactionId?: string;
  eventSource?: 'external' | 'internal';
}

type Selection = VisualSelectionState;

const NODE_W = 184;
const NODE_H = 74;
const CONTEXT_W = 200;

function serverPolicyLabel(server: VisualServer): string {
  if (server.policy === 'edf') {
    return `EDF${server.deadline ? ` D=${server.deadline}` : ''}`;
  }
  if (server.policy === 'non_preemptible_fp') {
    return `Non-preemptible FP P=${server.priority}`;
  }
  if (server.policy === 'interrupt_fp') {
    return `Interrupt FP P=${server.priority}`;
  }
  if (server.policy === 'polling') {
    return `Polling P=${server.priority}`;
  }
  if (server.policy === 'sporadic_server') {
    return `Sporadic server P=${server.normalPriority ?? server.priority}`;
  }
  return `Fixed priority P=${server.priority}`;
}

function serverSchedulingParameterSummary(server: VisualServer): string {
  if (server.policy === 'edf') {
    return `Deadline ${server.deadline.trim() || '—'}`;
  }
  if (server.policy === 'sporadic_server') {
    return `Priority ${server.normalPriority?.trim() || server.priority.trim() || '—'}`;
  }
  return `Priority ${server.priority.trim() || '—'}`;
}
const TX_W = 330;
const TX_EVENT_W = 98;
const TX_ACTIVITY_W = 142;
const TX_FLOW_GAP = 4;
const TX_FLOW_PAD = 8;
const TX_HEADER_H = 27;
const TX_ROW_H = 56;
const TX_ROW_GAP = 6;

function uniqueName(existing: string[], base: string): string {
  const taken = new Set(existing.map((name) => name.trim().toLowerCase()));
  const clean = base.trim() || 'item';
  if (!taken.has(clean.toLowerCase())) return clean;
  let index = 2;
  while (taken.has(`${clean}_${index}`.toLowerCase())) index += 1;
  return `${clean}_${index}`;
}

function nextNumberedName(existing: string[], base: string): string {
  const taken = new Set(existing.map((name) => name.trim().toLowerCase()));
  let index = 1;
  while (taken.has(`${base}_${index}`.toLowerCase())) index += 1;
  return `${base}_${index}`;
}

function withCurrent(options: string[], current: string): string[] {
  if (current && !options.includes(current)) return [current, ...options];
  return options;
}

function positionOf(
  model: VisualModel,
  key: string,
  fallbackX: number,
  fallbackY: number,
): { x: number; y: number } {
  return model.layout?.[key] ?? { x: fallbackX, y: fallbackY };
}

const VISUAL_FIELD_HELP: Record<string, string> = {
  'Name': 'Identifier used by other MAST objects to reference this resource. Must be a unique MAST identifier (letter/underscore start, no spaces).',
  'Type': 'Processing resource class: Regular_Processor (standard processor), Fixed_Priority_Processor (legacy fixed-priority processor), Fixed_Priority_Network (packet-based fixed-priority network resource) or Packet_Based_Network (general packet network resource).',
  'Speed factor': 'Relative processor speed (Speed_Factor). Execution demands on this processor are divided by this factor; 1.00 is the reference processor.',
  'System timer type': 'Class of the processor System_Timer (Type); Ticker generates periodic timer interrupt activations.',
  'System timer worst overhead': 'Worst-case overhead of one system-timer activation (System_Timer Worst_Overhead). For a Ticker, the Timeline simulator charges this worst-case overhead (divided by processor speed factor) at every Period activation.',
  'System timer period': 'Period between system-timer activations (System_Timer Period), in model time units.',
  'Packet worst overhead': 'Worst-case per-packet network transmission overhead (Packet_Worst_Overhead), in model time units.',
  'Packet avg overhead': 'Average-case per-packet network transmission overhead (Packet_Avg_Overhead), in model time units.',
  'Packet best overhead': 'Best-case per-packet network transmission overhead (Packet_Best_Overhead), in model time units.',
  'Max packet transmission time': 'Maximum time to transmit one packet on this network (Max_Packet_Transmission_Time), in model time units.',
  'Min packet transmission time': 'Minimum time to transmit one packet on this network (Min_Packet_Transmission_Time), in model time units.',
  'Network type': 'Network resource class: Fixed_Priority_Network (fixed-priority packet network with Packet_Worst/Avg/Best_Overhead and Max/Min_Packet_Transmission_Time) or Packet_Based_Network (packet network with Throughput and Max/Min_Packet_Size). Both support Transmission, Max_Blocking, Speed_Factor and List_of_Drivers with Packet/Character/RTEP drivers.',
  'Transmission': 'Network duplex mode: HALF_DUPLEX or FULL_DUPLEX; emitted for both Fixed_Priority_Network and Packet_Based_Network.',
  'Throughput': 'Network throughput in bits per time unit (Throughput); message transmission time is Max_Message_Size / Throughput.',
  'Max blocking': 'Maximum blocking time of the network (Max_Blocking), retained as network metadata; emitted for both network resource types.',
  'Max packet size': 'Maximum packet payload size in bits (Max_Packet_Size).',
  'Min packet size': 'Minimum packet payload size in bits (Min_Packet_Size).',
  'Network speed factor': 'Relative speed factor of the network resource (Speed_Factor); network execution times are divided by this factor. Emitted for both Fixed_Priority_Network and Packet_Based_Network.',
  'Network scheduler name': 'Name of the Primary_Scheduler with FP_Packet_Based policy hosted by this Packet_Based_Network (Host => network). Fixed_Priority_Network uses implicit fixed-priority network scheduling and does not emit a Scheduler block.',
  'Packet overhead max size': 'Worst-case packet overhead in bits (Packet_Overhead_Max_Size); Timeline converts it to time by dividing by Throughput.',
  'Packet overhead avg size': 'Average-case packet overhead in bits (Packet_Overhead_Avg_Size).',
  'Packet overhead min size': 'Best-case packet overhead in bits (Packet_Overhead_Min_Size).',
  'Network driver type': 'Driver class: Packet_Driver, Character_Packet_Driver or RTEP_Packet_Driver. List_of_Drivers is supported on both Fixed_Priority_Network and Packet_Based_Network.',
  'Message partitioning': 'Whether the driver supports message partitioning (Message_Partitioning => YES/NO).',
  'RTA overhead model': 'Driver response-time overhead model: COUPLED or DECOUPLED (RTA_Overhead_Model).',
  'Driver packet server': 'Scheduling server that runs this driver\'s packet send/receive operations (Packet_Server); Timeline charges those operations on its processor.',
  'Driver packet send operation': 'Operation executed when a packet is sent (Packet_Send_Operation).',
  'Driver packet receive operation': 'Operation executed when a packet is received (Packet_Receive_Operation).',
  'Driver character server': 'Scheduling server that runs character-level driver operations (Character_Server).',
  'Driver character send operation': 'Operation executed when a character is sent (Character_Send_Operation).',
  'Driver character receive operation': 'Operation executed when a character is received (Character_Receive_Operation).',
  'Driver character transmission time': 'Time to transmit one character (Character_Transmission_Time).',
  'Driver number of stations': 'Number of stations on an RTEP network (Number_Of_Stations).',
  'Driver token delay': 'Token delay of an RTEP driver (Token_Delay).',
  'Driver failure timeout': 'Failure timeout of an RTEP driver (Failure_Timeout).',
  'Driver token transmission retries': 'Maximum token transmission retries (Token_Transmission_Retries).',
  'Driver packet transmission retries': 'Maximum packet transmission retries (Packet_Transmission_Retries).',
  'Driver packet interrupt server': 'Server handling packet interrupts (Packet_Interrupt_Server).',
  'Driver packet ISR operation': 'ISR operation of the driver (Packet_ISR_Operation).',
  'Driver token check operation': 'RTEP token check operation (Token_Check_Operation).',
  'Driver token manage operation': 'RTEP token manage operation (Token_Manage_Operation).',
  'Driver packet discard operation': 'Packet discard operation (Packet_Discard_Operation).',
  'Driver token retransmission operation': 'Token retransmission operation (Token_Retransmission_Operation).',
  'Driver packet retransmission operation': 'Packet retransmission operation (Packet_Retransmission_Operation).',
  'Max message size': 'Worst-case message size in bits (Max_Message_Size) for a Message_Transmission operation; its network execution time is computed from network throughput.',
  'Avg message size': 'Average message size in bits (Avg_Message_Size).',
  'Min message size': 'Minimum message size in bits (Min_Message_Size).',
  'Max interrupt priority': 'Highest interrupt priority level available to ISRs on this processor; used when checking interrupt blocking and overheads.',
  'Min interrupt priority': 'Lowest interrupt priority level available to ISRs on this processor; interrupt priorities must lie within Min/Max_Interrupt_Priority.',
  'ISR switch worst': 'Worst-case interrupt-switch overhead (Worst_ISR_Switch); the Timeline simulator charges this worst-case value (divided by processor speed factor) on each interrupt dispatch.',
  'ISR switch avg': 'Average-case context-switch overhead for an interrupt service routine (Avg_Case_ISR_Switch), in model time units.',
  'ISR switch best': 'Best-case context-switch overhead for an interrupt service routine (Best_Case_ISR_Switch), in model time units.',
  'Host processor': 'Processing resource that hosts this scheduler; execution and context-switch costs of its servers are charged to this processor.',
  'Secondary scheduler server': 'Scheduling server whose execution context hosts this Secondary_Scheduler (Server => ...); servers attached to the secondary scheduler execute within that parent server priority/deadline under the secondary policy.',
  'Scheduling policy': 'Scheduler policy: Fixed Priority (preemptive fixed-priority) or EDF (Earliest Deadline First). Changing policy converts attached servers and derives EDF deadlines from transactions.',
  'Context switch worst': 'Worst-case scheduler context-switch overhead (Worst_Context_Switch); the Timeline simulator charges this worst-case value (divided by processor speed factor) on each dispatch/preemption of a different job.',
  'Context switch avg': 'Average-case scheduler context-switch overhead (Avg_Context_Switch), in model time units.',
  'Context switch best': 'Best-case scheduler context-switch overhead (Best_Context_Switch), in model time units.',
  'Max priority': 'Highest fixed priority number available to servers on this scheduler (higher number means higher priority in MAST).',
  'Min priority': 'Lowest fixed priority number available to servers on this scheduler (higher number means higher priority in MAST).',
  'Server name': 'Identifier of this Scheduling_Server, referenced by transaction Event_Handlers as Activity_Server.',
  'Server type': 'MAST Scheduling_Server type (Regular, Interrupt, etc.) derived from its scheduling parameters; shown read-only here.',
  'Scheduler': 'Primary scheduler, Secondary_Scheduler or network resource this server is attached to. Servers attached to a secondary scheduler run inside its parent server priority/deadline; network servers execute non-preemptively.',
  'Policy type': 'Scheduling policy served by this server: Fixed Priority, Non-Preemptible FP, EDF, Interrupt FP, Polling, or Sporadic Server.',
  'Deadline': 'Relative deadline of the timing requirement or EDF server (Deadline), used for dynamic priority/eligibility and schedulability checks (T <= D).',
  'Priority': 'Fixed priority assigned to this server jobs or interrupt thread (The_Priority); larger value means higher priority on fixed-priority processors.',
  'Interrupt priority': 'Interrupt request priority of this interrupt server; must lie within the hosting processor interrupt priority range.',
  'Normal priority': 'Priority of the sporadic server thread (Normal_Priority); its capacity/replenishment behavior is tracked separately.',
  'Preassigned deadline': 'Preassigned => YES fixes the EDF deadline; NO lets MAST priority/parameter assignment tools compute it.',
  'Preassigned priority': 'Preassigned => YES fixes the server fixed priority; NO lets MAST priority/parameter assignment tools compute it.',
  'Polling period': 'Period of the Polling_Server (Polling_Period); the server wakes periodically to serve pending jobs.',
  'Worst overhead': 'Worst-case Polling_Server execution overhead charged per job, in model time units.',
  'Avg overhead': 'Average-case Polling_Server execution overhead, in model time units.',
  'Best overhead': 'Best-case Polling_Server execution overhead, in model time units.',
  'Background priority': 'Priority of the Sporadic_Server background thread used for replenishment accounting.',
  'Initial capacity': 'Initial execution budget of a Sporadic_Server in the first replenishment interval (Initial_Capacity).',
  'Replenishment period': 'Period at which a Sporadic_Server replenishes its execution capacity (Replenishment_Period).',
  'Max pending replenishments': 'Maximum number of queued Sporadic_Server replenishments (Max_Pending_Replenishments) before capacity accounting saturates.',
  'Resource name': 'Identifier of the shared resource referenced by operations (Shared_Resource / SRP_Resource).',
  'Resource type': 'Resource sharing protocol: Immediate_Ceiling_Resource (priority ceiling), Priority_Inheritance_Resource (inheritance blocking), or SRP_Resource (Stack Resource Policy).',
  'Operation name': 'Identifier of the Operation executed by Activity event handlers.',
  'Operation type': 'Operation kind: Simple (single execution time), Composite (structural grouping of operations) or Enclosing (own execution time plus member operations).',
  'Scheduling override': 'Operation-level scheduling parameter override (New_Sched_Parameters). None emits no override. Overridden_Fixed_Priority sets The_Priority temporarily for this operation and restores the previous priority at the end of the operation. Overridden_Permanent_FP sets The_Priority without restoring it at the end, so the new priority persists for subsequent operations in the transaction segment (priority-change segments, used in varying-priority analysis); MAST tools restricted by No_Permanent_Overridden_Priorities reject it.',
  'Overridden priority (The_Priority)': 'Fixed priority applied by New_Sched_Parameters (The_Priority), an integer in the MAST Priority range 1..32767 (higher value means higher priority). It must be within the hosting fixed-priority scheduler Min_Priority..Max_Priority range; overridden priorities are consistent only with fixed-priority scheduling servers.',
  'Execution time C (worst)': 'Worst-case execution time C of the operation on its reference processor (Worst_Case_Execution_Time); response-time analysis uses this bound.',
  'Avg execution time': 'Average-case execution time (Avg_Case_Execution_Time), optional; not used by worst-case schedulability tests.',
  'Best execution time': 'Best-case execution time (Best_Case_Execution_Time), optional lower bound used for jitter/offset analysis.',
  'Shared resources used': 'Shared resources locked during this Simple operation; MAST checks blocking and priority ceilings under the selected resource protocol.',
  'Shared resources to lock': 'Resources acquired before executing this Simple operation (Shared_Resources_To_Lock). Leaves acquired resources held until a matching unlock list releases them; MAST verifies each transaction path balances every lock.',
  'Shared resources to unlock': 'Resources released after executing this Simple operation (Shared_Resources_To_Unlock). Every resource must have been locked earlier on the same transaction path.',
  'Member operations': 'Operations contained in this Composite or Enclosing operation; both render their members as boxes inside their canvas container.',
  'SRP synchronization parameters': 'Adds Synchronization_Parameters => (Type => SRP_Parameters) to the server, enabling Stack Resource Policy synchronization/ceiling parameters.',
  'Transaction name': 'Identifier of this Regular transaction; results and analysis refer to transactions by this name.',
  'Event name': 'Identifier of this transaction event used by Event_Handlers Input_Event/Output_Event and timing requirements.',
  'Event type': 'External event arrival pattern: Periodic (Period), Sporadic (Min_Interarrival), Unbounded (Avg_Interarrival), Bursty (Avg_Interarrival + Bound_Interval + Max_Arrivals) or Singular (one activation at Phase).',
  'Period': 'Periodic event activation period (Period). Worst-case analysis assumes simultaneous release at offset Phase.',
  'Max jitter': 'Maximum release jitter (Max_Jitter) around the nominal period/interarrival; jitter increases worst-case response times.',
  'Phase': 'Event release phase (Phase) relative to time zero; for a Singular event it is the time of its single activation.',
  'Min interarrival': 'Minimum time between two Sporadic event arrivals (Min_Interarrival), giving the worst-case arrival rate.',
  'Avg interarrival': 'Mean interarrival time (Avg_Interarrival) for Unbounded or Bursty external event arrivals.',
  'Bound interval': 'Length in time units of the bounded arrival window (Bound_Interval) for a Bursty external event.',
  'Max arrivals': 'Maximum number of event arrivals allowed within Bound_Interval for a Bursty external event.',
  'Timing requirement': 'Internal event Timing_Requirements kind: Hard/Soft Global/Local Deadline, Global/Local Max Miss Ratio, Max Output Jitter Req, or Composite (a list of nested simple requirements evaluated together).',
  'Referenced event': 'Event whose activation starts this timing requirement deadline/jitter window (Referenced_Event); required by Global deadlines, Global_Max_Miss_Ratio and Max_Output_Jitter_Req.',
  'Ratio': 'Maximum miss ratio percentage (Ratio) for Global_Max_Miss_Ratio or Local_Max_Miss_Ratio; must be between 0 and 100 (MAST Percentage).',
  'Max output jitter': 'Maximum allowed output jitter (Max_Output_Jitter) for Max_Output_Jitter_Req, measured relative to Referenced_Event.',
  'Composite requirements': 'Nested Requirements_List of simple timing requirements evaluated together (all must hold). Allowed items are deadlines, max miss ratios and max output jitter requirements; MAST does not allow a Composite inside another Composite.',
  'Handler type': 'MAST Event_Handler type selecting graph and timing semantics: Activity, System_Timed_Activity, Concentrator, Barrier, Delivery_Server, Query_Server, Multicast, Rate_Divisor, Delay, Offset.',
  'Input event': 'Event consumed by this handler; must be declared in the transaction External_Events or Internal_Events.',
  'Output event': 'Event produced by this handler; must be declared in the transaction Internal_Events.',
  'Operation': 'Operation executed by this Activity handler (Activity_Operation).',
  'Server': 'Scheduling server that executes this Activity handler operation (Activity_Server).',
  'Delivery policy': 'Delivery_Server output selection policy: SCAN (ordered scan) or RANDOM among ready output events.',
  'Request policy': 'Query_Server request ordering policy: PRIORITY, FIFO, LIFO or SCAN.',
  'Rate factor (positive integer)': 'Rate_Divisor positive integer factor relating input and output event rates (Rate_Factor).',
  'Delay min interval': 'Minimum Delay or Offset interval inserted between input and output event (Delay_Min_Interval), in model time units.',
  'Delay max interval': 'Maximum Delay or Offset interval inserted between input and output event (Delay_Max_Interval), in model time units.',
  'Input events (merge/join)': 'Input_Events_List consumed by a Concentrator or Barrier; these events are merged into the single Output_Event.',
  'Output events (fork/branch)': 'Output_Events_List produced by a Multicast, Delivery_Server or Query_Server; each event gets its own clickable output arrow from the handler box.',
  'Interrupt priorities': 'Available processor interrupt priority range (Min_Interrupt_Priority..Max_Interrupt_Priority) used when validating interrupt servers.',
  'Priority range': 'Fixed-priority range available on the host processor/scheduler (Min_Priority..Max_Priority).',
};

function visualFieldHelp(label: string): string | undefined {
  return VISUAL_FIELD_HELP[label];
}

function eventDataHelp(label: string): string | undefined {
  if (label === 'Kind') return 'MAST event category: external trigger event or internal event produced/consumed inside the transaction.';
  if (label === 'Transaction') return VISUAL_FIELD_HELP['Transaction name'];
  if (label === 'Name') return VISUAL_FIELD_HELP['Event name'];
  if (label === 'Type') return VISUAL_FIELD_HELP['Event type'];
  if (/^Requirement \d+$/.test(label)) {
    return VISUAL_FIELD_HELP['Composite requirements'];
  }
  return visualFieldHelp(label);
}

const TIMING_TYPE_LABELS: Record<TimingRequirementType, string> = {
  Hard_Global_Deadline: 'Hard Global Deadline',
  Soft_Global_Deadline: 'Soft Global Deadline',
  Hard_Local_Deadline: 'Hard Local Deadline',
  Soft_Local_Deadline: 'Soft Local Deadline',
  Global_Max_Miss_Ratio: 'Global Max Miss Ratio',
  Local_Max_Miss_Ratio: 'Local Max Miss Ratio',
  Max_Output_Jitter_Req: 'Max Output Jitter Req',
  Composite: 'Composite',
};

function timingRequirementUsesDeadline(type: SimpleTimingRequirementType): boolean {
  return (
    type === 'Hard_Global_Deadline' ||
    type === 'Soft_Global_Deadline' ||
    type === 'Hard_Local_Deadline' ||
    type === 'Soft_Local_Deadline' ||
    type === 'Global_Max_Miss_Ratio' ||
    type === 'Local_Max_Miss_Ratio'
  );
}

function timingRequirementUsesReference(type: SimpleTimingRequirementType): boolean {
  return (
    type === 'Hard_Global_Deadline' ||
    type === 'Soft_Global_Deadline' ||
    type === 'Global_Max_Miss_Ratio' ||
    type === 'Max_Output_Jitter_Req'
  );
}

function timingRequirementUsesRatio(type: SimpleTimingRequirementType): boolean {
  return (
    type === 'Global_Max_Miss_Ratio' || type === 'Local_Max_Miss_Ratio'
  );
}

function timingRequirementUsesJitter(type: SimpleTimingRequirementType): boolean {
  return type === 'Max_Output_Jitter_Req';
}

function timingRequirementSummary(
  requirement: Pick<
    VisualSimpleTimingRequirement,
    'type' | 'deadline' | 'referencedEvent' | 'ratio' | 'maxOutputJitter'
  >,
): string {
  const parts = [TIMING_TYPE_LABELS[requirement.type]];
  if (timingRequirementUsesDeadline(requirement.type)) {
    parts.push(`D=${requirement.deadline || '—'}`);
  }
  if (timingRequirementUsesReference(requirement.type)) {
    parts.push(`ref=${requirement.referencedEvent || '—'}`);
  }
  if (timingRequirementUsesRatio(requirement.type)) {
    parts.push(`ratio=${requirement.ratio || '—'}%`);
  }
  if (timingRequirementUsesJitter(requirement.type)) {
    parts.push(`jitter=${requirement.maxOutputJitter || '—'}`);
  }
  return parts.join(' · ');
}

function retargetTimingRequirementReferences(
  event: VisualInternalEvent,
  oldName: string,
  newName: string,
): VisualInternalEvent {
  const retarget = (value: string) => (value === oldName ? newName : value);
  return {
    ...event,
    referencedEvent: retarget(event.referencedEvent),
    compositeRequirements: event.compositeRequirements.map((requirement) => ({
      ...requirement,
      referencedEvent: retarget(requirement.referencedEvent),
    })),
  };
}

function clearInternalTimingReferences(
  event: VisualInternalEvent,
  eventName: string,
): VisualInternalEvent {
  const clear = (value: string) => (value === eventName ? '' : value);
  return {
    ...event,
    referencedEvent: clear(event.referencedEvent),
    compositeRequirements: event.compositeRequirements.map((requirement) => ({
      ...requirement,
      referencedEvent: clear(requirement.referencedEvent),
    })),
  };
}

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const help = visualFieldHelp(label);
  return (
    <label className="field visual-field">
      <span className="field-label">
        <span>{label}</span>
        {help && <HelpTip text={help} label={label} />}
      </span>
      {children}
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}

interface TxEventRef {
  source: 'external' | 'internal' | 'unknown';
  id: string;
  name: string;
  external?: VisualExternalEvent;
  internal?: VisualInternalEvent;
}

interface TxHandlerPlacement {
  handler: VisualEventHandler;
  handlerIndex: number;
  depth: number;
  top: number;
  bottom: number;
}

interface TxEventArrowPlacement {
  key: string;
  ref: TxEventRef;
  col: number;
  row: number;
}

interface TxGraphLayout {
  handlers: TxHandlerPlacement[];
  arrows: TxEventArrowPlacement[];
  columns: number;
  rows: number;
}

function txEventRef(tx: VisualTransaction, rawName: string): TxEventRef | null {
  const name = rawName.trim();
  if (!name) return null;
  const lower = name.toLowerCase();
  const external = tx.externalEvents.find(
    (event) => event.name.trim().toLowerCase() === lower,
  );
  if (external) {
    return { source: 'external', id: external.id, name: external.name, external };
  }
  const internal = tx.internalEvents.find(
    (event) => event.name.trim().toLowerCase() === lower,
  );
  if (internal) {
    return { source: 'internal', id: internal.id, name: internal.name, internal };
  }
  return { source: 'unknown', id: `unknown:${name}`, name };
}

function findModelItemByName<T extends { name: string }>(
  items: T[],
  name: string,
): T | undefined {
  const key = name.trim().toLowerCase();
  if (!key) return undefined;
  return items.find((item) => item.name.trim().toLowerCase() === key);
}

function handlerInputNames(handler: VisualEventHandler): string[] {
  if (handler.type === 'Concentrator' || handler.type === 'Barrier') {
    return handler.inputEvents.filter((name) => name.trim() !== '');
  }
  return handler.inputEvent.trim() !== '' ? [handler.inputEvent] : [];
}

function handlerOutputNames(handler: VisualEventHandler): string[] {
  if (
    handler.type === 'Multicast' ||
    handler.type === 'Delivery_Server' ||
    handler.type === 'Query_Server'
  ) {
    return handler.outputEvents.filter((name) => name.trim() !== '');
  }
  return handler.outputEvent.trim() !== '' ? [handler.outputEvent] : [];
}

function handlerBoxContent(
  handler: VisualEventHandler,
  operation?: VisualOperation,
  server?: VisualServer,
): {
  title: string;
  subtitle: string;
  meta?: string;
  badge?: string;
} {
  if (handler.type === 'Activity' || handler.type === 'System_Timed_Activity') {
    const metaParts = [
      `C=${operation?.worstExecution.trim() || '—'}`,
      ...(server ? [serverSchedulingParameterSummary(server)] : []),
    ];
    return {
      title: handler.operation || '(no operation)',
      subtitle:
        handler.type === 'System_Timed_Activity'
          ? 'System Timed Activity'
          : 'Activity',
      meta: metaParts.join(' · '),
    };
  }
  if (handler.type === 'Concentrator' || handler.type === 'Barrier') {
    return {
      title: handler.type,
      subtitle: `${handler.inputEvents.join(', ') || '?'} → ${
        handler.outputEvent || '?'
      }`,
    };
  }
  if (handler.type === 'Delivery_Server') {
    return {
      title: handler.type,
      subtitle: `${handler.inputEvent || '?'} → ${
        handler.outputEvents.join(', ') || '?'
      }`,
      badge: handler.deliveryPolicy,
    };
  }
  if (handler.type === 'Query_Server') {
    return {
      title: handler.type,
      subtitle: `${handler.inputEvent || '?'} → ${
        handler.outputEvents.join(', ') || '?'
      }`,
      badge: handler.requestPolicy,
    };
  }
  if (handler.type === 'Multicast') {
    return {
      title: handler.type,
      subtitle: `${handler.inputEvent || '?'} → ${
        handler.outputEvents.join(', ') || '?'
      }`,
    };
  }
  if (handler.type === 'Rate_Divisor') {
    return {
      title: handler.type,
      subtitle: `${handler.inputEvent || '?'} → ${
        handler.outputEvent || '?'
      } · ×${handler.rateFactor || '?'}`,
    };
  }
  if (handler.type === 'Delay') {
    return {
      title: handler.type,
      subtitle: `${handler.inputEvent || '?'} → ${
        handler.outputEvent || '?'
      } · ${handler.delayMinInterval || '0'}..${
        handler.delayMaxInterval || '0'
      }`,
    };
  }
  return {
    title: handler.type,
    subtitle: `${handler.inputEvent || '?'} → ${
      handler.outputEvent || '?'
    } · ref ${handler.referencedEvent || '?'}`,
  };
}

/**
 * Lay out a transaction as a small grid graph so every event handler is drawn
 * exactly once. Multi-output handlers (Multicast, Delivery_Server,
 * Query_Server) span one grid row per output event, with all output arrows
 * stacked at the right edge of the same box. Multi-input handlers
 * (Concentrator, Barrier) likewise span the rows of their incoming branches.
 */
function buildTransactionLayout(tx: VisualTransaction): TxGraphLayout {
  const handlerIndexById = new Map(tx.handlers.map((handler, index) => [handler.id, index]));
  const producerByEvent = new Map<string, VisualEventHandler>();
  for (const handler of tx.handlers) {
    for (const outputName of handlerOutputNames(handler)) {
      const key = outputName.trim().toLowerCase();
      if (key && !producerByEvent.has(key)) producerByEvent.set(key, handler);
    }
  }
  const consumersByEvent = new Map<string, VisualEventHandler[]>();
  for (const handler of tx.handlers) {
    for (const inputName of handlerInputNames(handler)) {
      const key = inputName.trim().toLowerCase();
      const list = consumersByEvent.get(key) ?? [];
      if (!list.some((item) => item.id === handler.id)) list.push(handler);
      consumersByEvent.set(key, list);
    }
  }

  // Longest-path depth determines the handler column (arrows sit between).
  const depthById = new Map<string, number>();
  for (const handler of tx.handlers) depthById.set(handler.id, 0);
  for (let pass = 0; pass < tx.handlers.length; pass += 1) {
    let changed = false;
    for (const handler of tx.handlers) {
      const current = depthById.get(handler.id) ?? 0;
      let next = current;
      for (const inputName of handlerInputNames(handler)) {
        const producer = producerByEvent.get(inputName.trim().toLowerCase());
        if (producer && producer.id !== handler.id) {
          next = Math.max(next, (depthById.get(producer.id) ?? 0) + 1);
        }
      }
      if (next !== current) {
        depthById.set(handler.id, next);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const placements = new Map<string, TxHandlerPlacement>();
  const arrows: TxEventArrowPlacement[] = [];
  const shownEvents = new Set<string>();
  let nextRow = 0;
  let arrowSeq = 0;

  const unknownRef = (name: string): TxEventRef => ({
    source: 'unknown',
    id: `unknown:${name}`,
    name,
  });

  const addArrow = (ref: TxEventRef, col: number, row: number) => {
    shownEvents.add(`${ref.source}:${ref.id}`);
    arrows.push({
      key: `arrow:${arrowSeq}:${ref.source}:${ref.id}:${col}:${row}`,
      ref,
      col,
      row,
    });
    arrowSeq += 1;
  };

  const placeHandler = (
    handler: VisualEventHandler,
    startRow: number,
    forcedBottom?: number,
  ): TxHandlerPlacement => {
    const existing = placements.get(handler.id);
    if (existing) {
      existing.top = Math.min(existing.top, startRow);
      existing.bottom = Math.max(existing.bottom, startRow);
      nextRow = Math.max(nextRow, existing.bottom + 1);
      return existing;
    }
    const depth = depthById.get(handler.id) ?? 0;
    const top = startRow;
    const outNames = handlerOutputNames(handler);
    const branchRows: number[] = [];
    if (outNames.length === 1) {
      branchRows.push(top);
    } else if (outNames.length > 1) {
      branchRows.push(top);
      for (let index = 1; index < outNames.length; index += 1) {
        const row = Math.max(nextRow, top + index);
        branchRows.push(row);
        nextRow = row + 1;
      }
    }
    const bottom = Math.max(top, forcedBottom ?? top, ...branchRows);
    const placement: TxHandlerPlacement = {
      handler,
      handlerIndex: handlerIndexById.get(handler.id) ?? 0,
      depth,
      top,
      bottom,
    };
    placements.set(handler.id, placement);
    nextRow = Math.max(nextRow, bottom + 1);

    outNames.forEach((outputName, index) => {
      const row = branchRows[index];
      const ref = txEventRef(tx, outputName) ?? unknownRef(outputName);
      addArrow(ref, 2 * depth + 2, row);
      const consumers = consumersByEvent.get(outputName.trim().toLowerCase()) ?? [];
      for (const consumer of consumers) {
        if (consumer.id === handler.id) continue;
        placeHandler(consumer, row);
      }
    });
    return placement;
  };

  const rootHandlers = tx.handlers.filter((handler) => {
    const inputs = handlerInputNames(handler);
    return (
      inputs.length === 0 ||
      inputs.some(
        (name) => !producerByEvent.has(name.trim().toLowerCase()),
      )
    );
  });

  for (const handler of rootHandlers) {
    if (placements.has(handler.id)) continue;
    const inputs = handlerInputNames(handler);
    const rootInputs = inputs.filter(
      (name) => !producerByEvent.has(name.trim().toLowerCase()),
    );
    if (rootInputs.length === 0) {
      const row = nextRow;
      nextRow += 1;
      placeHandler(handler, row);
      continue;
    }
    const rows: number[] = [];
    for (let index = 0; index < rootInputs.length; index += 1) {
      rows.push(nextRow);
      nextRow += 1;
    }
    const top = Math.min(...rows);
    const bottom = Math.max(...rows);
    rootInputs.forEach((name, index) => {
      addArrow(txEventRef(tx, name) ?? unknownRef(name), 0, rows[index]);
    });
    placeHandler(handler, top, bottom);
  }

  // Defensive fallback for cyclic or otherwise unreachable handlers.
  for (const handler of tx.handlers) {
    if (placements.has(handler.id)) continue;
    const row = nextRow;
    nextRow += 1;
    placeHandler(handler, row);
  }

  // Events that are not rendered as a root or handler output stay visible.
  for (const external of tx.externalEvents) {
    if (shownEvents.has(`external:${external.id}`)) continue;
    const row = nextRow;
    nextRow += 1;
    addArrow(
      { source: 'external', id: external.id, name: external.name, external },
      0,
      row,
    );
  }
  for (const internal of tx.internalEvents) {
    const key = `internal:${internal.id}`;
    if (shownEvents.has(key)) continue;
    const row = nextRow;
    nextRow += 1;
    addArrow(
      { source: 'internal', id: internal.id, name: internal.name, internal },
      0,
      row,
    );
  }

  let maxCol = -1;
  let maxRow = -1;
  for (const placement of placements.values()) {
    maxCol = Math.max(maxCol, 2 * placement.depth + 1);
    maxRow = Math.max(maxRow, placement.bottom);
  }
  for (const arrow of arrows) {
    maxCol = Math.max(maxCol, arrow.col);
    maxRow = Math.max(maxRow, arrow.row);
  }

  return {
    handlers: [...placements.values()],
    arrows,
    columns: maxCol + 1,
    rows: maxRow + 1,
  };
}

function transactionFlowWidth(layout: TxGraphLayout): number {
  if (layout.columns <= 0) return TX_FLOW_PAD * 2;
  let width = TX_FLOW_PAD * 2;
  for (let col = 0; col < layout.columns; col += 1) {
    width += col % 2 === 0 ? TX_EVENT_W : TX_ACTIVITY_W;
  }
  width += Math.max(0, layout.columns - 1) * TX_FLOW_GAP;
  return width;
}

function transactionGridColumns(columns: number): string {
  return Array.from({ length: columns }, (_, col) =>
    col % 2 === 0 ? `${TX_EVENT_W}px` : `${TX_ACTIVITY_W}px`,
  ).join(' ');
}

function transactionGridRows(rows: number): string {
  return Array.from({ length: rows }, () => `${TX_ROW_H}px`).join(' ');
}

function transactionFlowHeight(rows: number): number {
  const effectiveRows = Math.max(1, rows);
  return Math.max(
    96,
    TX_HEADER_H +
      TX_FLOW_PAD * 2 +
      effectiveRows * TX_ROW_H +
      Math.max(0, effectiveRows - 1) * TX_ROW_GAP +
      2,
  );
}

function externalEventSummary(event: VisualExternalEvent): string {
  if (event.type === 'Periodic') return `Periodic · ${event.period || '—'}`;
  if (event.type === 'Sporadic') {
    return `Sporadic · ${event.minInterarrival || '—'}`;
  }
  if (event.type === 'Unbounded') return 'Unbounded';
  if (event.type === 'Singular') return `Singular · ${event.phase || '—'}`;
  return `Bursty · ${event.avgInterarrival || '—'}`;
}

function formatTimingType(timingType: string): string {
  return timingType.replace(/_/g, ' ');
}

function formatElementType(raw: string): string {
  return raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

function internalEventSummary(event: VisualInternalEvent): string {
  if (!event.timingType) return 'No timing req.';
  if (event.timingType === 'Composite') {
    const count = event.compositeRequirements.length;
    return `Composite · ${count} req${count === 1 ? '' : 's'}`;
  }
  if (event.timingType === 'Max_Output_Jitter_Req') {
    return `J≤${event.maxOutputJitter || '—'}`;
  }
  if (
    event.timingType === 'Global_Max_Miss_Ratio' ||
    event.timingType === 'Local_Max_Miss_Ratio'
  ) {
    return `D=${event.deadline || '—'} · R=${event.ratio || '—'}%`;
  }
  if (event.deadline) return `D=${event.deadline}`;
  return formatTimingType(event.timingType).replace(/ Deadline$/, '');
}

type TxTarget =
  | { kind: 'transaction' }
  | { kind: 'external-event'; id: string }
  | { kind: 'internal-event'; id: string }
  | { kind: 'handler'; id: string };

type TxElementKind = 'external-event' | 'internal-event' | 'handler';
type TxInsertPosition = 'before' | 'after';

interface TxCreatedRef {
  kind: TxElementKind;
  id: string;
}

interface TxMenuItem {
  label: string;
  testId: string;
  icon?: IconName;
  danger?: boolean;
  separatorBefore?: boolean;
  disabled?: boolean;
  title?: string;
  action: () => void;
}

interface CanvasContextMenuState {
  x: number;
  y: number;
  page: VisualPage;
}

interface TxContextMenuState {
  x: number;
  y: number;
  txId: string;
  target: TxTarget;
}

function insertAt<T>(list: T[], item: T, index: number): T[] {
  const next = [...list];
  const at = Math.max(0, Math.min(index, next.length));
  next.splice(at, 0, item);
  return next;
}

function makeTxExternalEvent(tx: VisualTransaction): VisualExternalEvent {
  return createVisualExternalEvent(
    uniqueName(
      tx.externalEvents.map((event) => event.name),
      `e_${tx.name || 'event'}`,
    ),
    { period: '100.00' },
  );
}

function makeTxInternalEvent(tx: VisualTransaction): VisualInternalEvent {
  return createVisualInternalEvent(
    uniqueName(
      tx.internalEvents.map((event) => event.name),
      `o_${tx.name || 'event'}`,
    ),
    { timingType: '', referencedEvent: '' },
  );
}

function makeTxHandler(
  state: VisualModel,
  inputEvent: string,
  outputEvent: string,
): VisualEventHandler {
  return createVisualEventHandler({
    inputEvent,
    outputEvent,
    operation: state.operations[0]?.name ?? '',
    server: state.servers[0]?.name ?? '',
  });
}

function insertTransactionElement(
  state: VisualModel,
  txId: string,
  target: TxTarget,
  element: TxElementKind,
  position: TxInsertPosition,
): { model: VisualModel; created: TxCreatedRef | null } {
  const tx = state.transactions.find((item) => item.id === txId);
  if (!tx) return { model: state, created: null };
  // Events cannot follow events directly: an event-to-event insertion would
  // create a disconnected, dangling event. Transaction-level additions (no
  // specific event target) and handlers after events remain allowed.
  if (
    (element === 'external-event' || element === 'internal-event') &&
    (target.kind === 'external-event' || target.kind === 'internal-event')
  ) {
    return { model: state, created: null };
  }
  const targetHandler =
    target.kind === 'handler'
      ? tx.handlers.find((handler) => handler.id === target.id)
      : undefined;
  const targetExternal =
    target.kind === 'external-event'
      ? tx.externalEvents.find((event) => event.id === target.id)
      : undefined;
  const targetInternal =
    target.kind === 'internal-event'
      ? tx.internalEvents.find((event) => event.id === target.id)
      : undefined;
  let nextTx: VisualTransaction | null = null;
  let created: TxCreatedRef | null = null;

  if (element === 'external-event') {
    const event = makeTxExternalEvent(tx);
    let index = tx.externalEvents.length;
    if (targetExternal) {
      const at = tx.externalEvents.findIndex((item) => item.id === targetExternal.id);
      index = at + (position === 'after' ? 1 : 0);
    } else if (position === 'before' && target.kind === 'transaction') {
      index = 0;
    }
    nextTx = { ...tx, externalEvents: insertAt(tx.externalEvents, event, index) };
    created = { kind: 'external-event', id: event.id };
  } else if (element === 'internal-event') {
    const event = makeTxInternalEvent(tx);
    let index = tx.internalEvents.length;
    if (targetInternal) {
      const at = tx.internalEvents.findIndex((item) => item.id === targetInternal.id);
      index = at + (position === 'after' ? 1 : 0);
    } else if (target.kind === 'external-event' && position === 'after') {
      index = 0;
    } else if (targetHandler) {
      if (position === 'after') {
        const outIdx = tx.internalEvents.findIndex(
          (item) => item.name === targetHandler.outputEvent,
        );
        index = outIdx >= 0 ? outIdx + 1 : tx.internalEvents.length;
      } else {
        const inIdx = tx.internalEvents.findIndex(
          (item) => item.name === targetHandler.inputEvent,
        );
        index = inIdx >= 0 ? inIdx : 0;
      }
    }
    nextTx = { ...tx, internalEvents: insertAt(tx.internalEvents, event, index) };
    created = { kind: 'internal-event', id: event.id };
  } else if (targetHandler) {
    const handlerIndex = tx.handlers.findIndex((item) => item.id === targetHandler.id);
    if (position === 'after') {
      const outEvent = makeTxInternalEvent(tx);
      const outIdx = tx.internalEvents.findIndex(
        (item) => item.name === targetHandler.outputEvent,
      );
      const internalEvents = insertAt(
        tx.internalEvents,
        outEvent,
        outIdx >= 0 ? outIdx + 1 : tx.internalEvents.length,
      );
      const handler = makeTxHandler(state, targetHandler.outputEvent, outEvent.name);
      const outputKey = targetHandler.outputEvent.trim().toLowerCase();
      const consumers =
        outputKey === ''
          ? []
          : tx.handlers.filter(
              (item) =>
                item.id !== targetHandler.id &&
                item.inputEvent.trim().toLowerCase() === outputKey,
            );
      const handlers = insertAt(
        tx.handlers.map((item) =>
          consumers.some((consumer) => consumer.id === item.id)
            ? { ...item, inputEvent: outEvent.name }
            : item,
        ),
        handler,
        handlerIndex + 1,
      );
      nextTx = {
        ...tx,
        internalEvents,
        handlers,
      };
      created = { kind: 'handler', id: handler.id };
    } else {
      const betweenEvent = makeTxInternalEvent(tx);
      const inIdx = tx.internalEvents.findIndex(
        (item) => item.name === targetHandler.inputEvent,
      );
      const internalEvents = insertAt(
        tx.internalEvents,
        betweenEvent,
        inIdx >= 0 ? inIdx + 1 : 0,
      );
      const handler = makeTxHandler(state, targetHandler.inputEvent, betweenEvent.name);
      const handlers = tx.handlers.map((item) =>
        item.id === targetHandler.id
          ? { ...item, inputEvent: betweenEvent.name }
          : item,
      );
      nextTx = {
        ...tx,
        internalEvents,
        handlers: insertAt(handlers, handler, handlerIndex),
      };
      created = { kind: 'handler', id: handler.id };
    }
  } else if (targetInternal) {
    const mirror = targetInternal;
    const mirrorKey = mirror.name.trim().toLowerCase();
    const consumers = tx.handlers.filter(
      (handler) => handler.inputEvent.trim().toLowerCase() === mirrorKey,
    );
    const producer = tx.handlers.find(
      (handler) => handler.outputEvent.trim().toLowerCase() === mirrorKey,
    );
    if (position === 'after') {
      const outEvent = makeTxInternalEvent(tx);
      const evIdx = tx.internalEvents.findIndex((item) => item.id === mirror.id);
      const internalEvents = insertAt(tx.internalEvents, outEvent, evIdx + 1);
      const handler = makeTxHandler(state, mirror.name, outEvent.name);
      let handlers = tx.handlers.map((item) =>
        consumers.some((consumer) => consumer.id === item.id)
          ? { ...item, inputEvent: outEvent.name }
          : item,
      );
      let insertIndex = tx.handlers.length;
      if (consumers.length > 0) {
        insertIndex = tx.handlers.findIndex(
          (item) => item.id === consumers[0].id,
        );
      } else if (producer) {
        insertIndex =
          tx.handlers.findIndex((item) => item.id === producer.id) + 1;
      }
      handlers = insertAt(handlers, handler, insertIndex);
      nextTx = { ...tx, internalEvents, handlers };
      created = { kind: 'handler', id: handler.id };
    } else if (producer) {
      const betweenEvent = makeTxInternalEvent(tx);
      const evIdx = tx.internalEvents.findIndex((item) => item.id === mirror.id);
      const internalEvents = insertAt(tx.internalEvents, betweenEvent, evIdx);
      const handler = makeTxHandler(state, betweenEvent.name, mirror.name);
      const handlers = tx.handlers.map((item) =>
        item.id === producer.id
          ? { ...item, outputEvent: betweenEvent.name }
          : item,
      );
      const producerIndex = tx.handlers.findIndex(
        (item) => item.id === producer.id,
      );
      nextTx = {
        ...tx,
        internalEvents,
        handlers: insertAt(handlers, handler, producerIndex + 1),
      };
      created = { kind: 'handler', id: handler.id };
    }
  } else if (targetExternal) {
    const mirrorKey = targetExternal.name.trim().toLowerCase();
    if (position === 'after') {
      const consumers = tx.handlers.filter(
        (handler) => handler.inputEvent.trim().toLowerCase() === mirrorKey,
      );
      const outEvent = makeTxInternalEvent(tx);
      const internalEvents = insertAt(tx.internalEvents, outEvent, 0);
      const handler = makeTxHandler(state, targetExternal.name, outEvent.name);
      let handlers = tx.handlers.map((item) =>
        consumers.some((consumer) => consumer.id === item.id)
          ? { ...item, inputEvent: outEvent.name }
          : item,
      );
      const insertIndex =
        consumers.length > 0
          ? tx.handlers.findIndex((item) => item.id === consumers[0].id)
          : tx.handlers.length;
      handlers = insertAt(handlers, handler, insertIndex);
      nextTx = { ...tx, internalEvents, handlers };
      created = { kind: 'handler', id: handler.id };
    }
  } else if (target.kind === 'transaction') {
    const handler = makeTxHandler(
      state,
      tx.externalEvents[0]?.name ?? tx.internalEvents[0]?.name ?? '',
      tx.internalEvents[0]?.name ?? '',
    );
    nextTx = { ...tx, handlers: [...tx.handlers, handler] };
    created = { kind: 'handler', id: handler.id };
  }

  if (!nextTx) return { model: state, created: null };
  const updatedTx = nextTx;
  return {
    model: {
      ...state,
      transactions: state.transactions.map((item) =>
        item.id === txId ? updatedTx : item,
      ),
    },
    created,
  };
}

function deleteTransactionTarget(
  state: VisualModel,
  txId: string,
  target: TxTarget,
): VisualModel {
  if (target.kind === 'transaction') {
    return {
      ...state,
      transactions: state.transactions.filter((item) => item.id !== txId),
    };
  }
  return {
    ...state,
    transactions: state.transactions.map((tx) => {
      if (tx.id !== txId) return tx;
      if (target.kind === 'handler') {
        return {
          ...tx,
          handlers: tx.handlers.filter((handler) => handler.id !== target.id),
        };
      }
      if (target.kind === 'external-event') {
        const event = tx.externalEvents.find((item) => item.id === target.id);
        if (!event) return tx;
        return {
          ...tx,
          externalEvents: tx.externalEvents.filter((item) => item.id !== target.id),
          internalEvents: tx.internalEvents.map((internal) =>
            clearInternalTimingReferences(internal, event.name),
          ),
          handlers: tx.handlers.map((handler) =>
            handler.inputEvent === event.name
              ? { ...handler, inputEvent: '' }
              : handler,
          ),
        };
      }
      const event = tx.internalEvents.find((item) => item.id === target.id);
      if (!event) return tx;
      return {
        ...tx,
        internalEvents: tx.internalEvents
          .filter((item) => item.id !== target.id)
          .map((internal) => clearInternalTimingReferences(internal, event.name)),
        handlers: tx.handlers.map((handler) => ({
          ...handler,
          inputEvent:
            handler.inputEvent === event.name ? '' : handler.inputEvent,
          outputEvent:
            handler.outputEvent === event.name ? '' : handler.outputEvent,
        })),
      };
    }),
  };
}

function transactionEventNames(tx: VisualTransaction): string[] {
  return [
    ...tx.externalEvents.map((event) => event.name),
    ...tx.internalEvents.map((event) => event.name),
  ];
}

export function VisualEditor({
  model,
  onChange,
  onSave,
  onDiscard,
  onCopy,
  onDownload,
  dirty = false,
  saving = false,
  validation,
  readOnly = false,
  page: controlledPage,
  onPageChange,
  focusSelection = null,
  restoreSelection = null,
  onRestoreSelectionApplied,
  onSelectionChange,
  onVisualNavigate,
}: VisualEditorProps) {
  const [internalPage, setInternalPage] = useState<VisualPage>('resources');
  const page = controlledPage ?? internalPage;
  const setPage = (next: VisualPage) => {
    if (controlledPage === undefined) setInternalPage(next);
    onPageChange?.(next);
  };
  const [selection, setSelection] = useState<Selection | null>(null);
  const [txMenu, setTxMenu] = useState<TxContextMenuState | null>(null);
  const [canvasMenu, setCanvasMenu] = useState<CanvasContextMenuState | null>(null);
  const propertiesResizer = usePropertiesResizer();

  useEffect(() => {
    if (!focusSelection) return;
    const target = focusSelection;
    const lowerName = target.name.trim().toLowerCase();
    const pagesByKind: Record<VisualFocusTarget['kind'], VisualPage> = {
      processor: 'resources',
      scheduler: 'resources',
      server: 'servers',
      shared: 'shared',
      operation: 'operations',
      transaction: 'transactions',
      event: 'transactions',
    };
    setPage(pagesByKind[target.kind]);
    if (target.kind === 'processor') {
      const found = model.processors.find(
        (item) => item.name.trim().toLowerCase() === lowerName,
      );
      setSelection(found ? { kind: 'processor', id: found.id } : null);
    } else if (target.kind === 'scheduler') {
      const found = model.schedulers.find(
        (item) => item.name.trim().toLowerCase() === lowerName,
      );
      setSelection(found ? { kind: 'scheduler', id: found.id } : null);
    } else if (target.kind === 'server') {
      const found = model.servers.find(
        (item) => item.name.trim().toLowerCase() === lowerName,
      );
      setSelection(found ? { kind: 'server', id: found.id } : null);
    } else if (target.kind === 'shared') {
      const found = model.sharedResources.find(
        (item) => item.name.trim().toLowerCase() === lowerName,
      );
      setSelection(found ? { kind: 'shared', id: found.id } : null);
    } else if (target.kind === 'operation') {
      const found = model.operations.find(
        (item) => item.name.trim().toLowerCase() === lowerName,
      );
      setSelection(found ? { kind: 'operation', id: found.id } : null);
    } else if (target.kind === 'transaction') {
      const found = model.transactions.find(
        (item) => item.name.trim().toLowerCase() === lowerName,
      );
      setSelection(found ? { kind: 'transaction', id: found.id } : null);
    } else {
      let selected: Selection | null = null;
      for (const tx of model.transactions) {
        const external = tx.externalEvents.find(
          (event) => event.name.trim().toLowerCase() === lowerName,
        );
        if (external) {
          selected = {
            kind: 'transaction-event',
            id: external.id,
            transactionId: tx.id,
            eventSource: 'external',
          };
          break;
        }
        const internal = tx.internalEvents.find(
          (event) => event.name.trim().toLowerCase() === lowerName,
        );
        if (internal) {
          selected = {
            kind: 'transaction-event',
            id: internal.id,
            transactionId: tx.id,
            eventSource: 'internal',
          };
          break;
        }
      }
      setSelection(selected);
    }
    // Apply once per focus request token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSelection?.token]);

  useEffect(() => {
    if (!restoreSelection) return;
    setSelection(restoreSelection.selection);
    setTxMenu(null);
    setCanvasMenu(null);
    onRestoreSelectionApplied?.(restoreSelection.token);
    // Apply once per history restore request token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreSelection?.token]);

  useEffect(() => {
    onSelectionChange?.(selection);
    // Notify the host so history entries can preserve the current selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);

  useEffect(() => {
    if (!txMenu && !canvasMenu) return;
    const close = () => {
      setTxMenu(null);
      setCanvasMenu(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.tx-context-menu')) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', close, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('wheel', close);
    };
  }, [txMenu, canvasMenu]);

  const utilization = validation.utilization;
  const utilTone =
    utilization > 100 ? 'danger' : utilization > 80 ? 'warning' : 'ok';

  const updateModel = (updater: (current: VisualModel) => VisualModel) => {
    if (readOnly) return;
    onChange(updater(model));
  };

  const updateLayout = (key: string, x: number, y: number) => {
    updateModel((current) => ({
      ...current,
      layout: { ...(current.layout ?? {}), [key]: { x: Math.round(x), y: Math.round(y) } },
    }));
  };

  const select = (
    kind: SelectionKind,
    id: string,
    extra?: Pick<Selection, 'transactionId' | 'eventSource'>,
  ) => {
    setSelection({ kind, id, ...extra });
  };

  const openOperationFromHandler = (operationName: string) => {
    const operation = findModelItemByName(model.operations, operationName);
    if (!operation) return;
    const nextSelection: VisualSelectionState = {
      kind: 'operation',
      id: operation.id,
    };
    onVisualNavigate?.({ page: 'operations', selection: nextSelection });
    setTxMenu(null);
    setCanvasMenu(null);
    select('operation', operation.id);
    setPage('operations');
  };

  const openServerFromHandler = (serverName: string) => {
    const server = findModelItemByName(model.servers, serverName);
    if (!server) return;
    const nextSelection: VisualSelectionState = {
      kind: 'server',
      id: server.id,
    };
    onVisualNavigate?.({ page: 'servers', selection: nextSelection });
    setTxMenu(null);
    setCanvasMenu(null);
    select('server', server.id);
    setPage('servers');
  };

  const isSelected = (kind: SelectionKind, id: string) =>
    selection?.kind === kind && selection.id === id;

  const openTxContextMenu = (
    x: number,
    y: number,
    txId: string,
    target: TxTarget,
  ) => {
    const maxX = typeof window === 'undefined' ? x : window.innerWidth - 250;
    const maxY = typeof window === 'undefined' ? y : window.innerHeight - 320;
    setCanvasMenu(null);
    setTxMenu({
      x: Math.max(6, Math.min(x, maxX)),
      y: Math.max(6, Math.min(y, maxY)),
      txId,
      target,
    });
  };

  const openCanvasContextMenu = (
    x: number,
    y: number,
    targetPage: VisualPage,
  ) => {
    const maxX = typeof window === 'undefined' ? x : window.innerWidth - 260;
    const maxY = typeof window === 'undefined' ? y : window.innerHeight - 240;
    setTxMenu(null);
    setCanvasMenu({
      x: Math.max(6, Math.min(x, maxX)),
      y: Math.max(6, Math.min(y, maxY)),
      page: targetPage,
    });
  };

  const handleCanvasContextMenu = (
    event: MouseEvent<HTMLDivElement>,
    targetPage: VisualPage,
  ) => {
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        '.visual-node, button, a, input, select, textarea, .tx-context-menu, .visual-properties',
      )
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    openCanvasContextMenu(event.clientX, event.clientY, targetPage);
  };

  const handleTxInsert = (
    txId: string,
    target: TxTarget,
    element: TxElementKind,
    position: TxInsertPosition,
  ) => {
    if (readOnly) return;
    const keepTransactionSelected =
      selection?.kind === 'transaction' && selection.id === txId;
    let created: TxCreatedRef | null = null;
    updateModel((state) => {
      const result = insertTransactionElement(
        state,
        txId,
        target,
        element,
        position,
      );
      created = result.created;
      return result.model;
    });
    const result = created as TxCreatedRef | null;
    if (!result || keepTransactionSelected) return;
    if (result.kind === 'handler') {
      select('transaction-handler', result.id, { transactionId: txId });
    } else {
      select('transaction-event', result.id, {
        transactionId: txId,
        eventSource:
          result.kind === 'external-event' ? 'external' : 'internal',
      });
    }
  };

  const handleTxDelete = (txId: string, target: TxTarget) => {
    if (readOnly) return;
    updateModel((state) => deleteTransactionTarget(state, txId, target));
    setSelection(null);
  };

  /* ------------------------------ entity actions ------------------------- */

  const addProcessor = () => {
    const processor = createVisualProcessor({
      name: nextNumberedName(
        model.processors.map((item) => item.name),
        'cpu',
      ),
    });
    updateModel((current) => ({
      ...current,
      processors: [...current.processors, processor],
    }));
    select('processor', processor.id);
  };

  const addNetwork = () => {
    const network = createVisualNetwork({
      name: nextNumberedName(
        model.networks.map((item) => item.name),
        'network',
      ),
    });
    updateModel((current) => ({
      ...current,
      networks: [...current.networks, network],
    }));
    select('network', network.id);
  };

  const addScheduler = () => {
    const host = model.processors.find(
      (processor) => (processor.type || 'Regular_Processor') !== 'Fixed_Priority_Processor',
    );
    if (!host) return;
    const scheduler = createVisualScheduler(host.name, {
      name: uniqueName(
        model.schedulers.map((item) => item.name),
        `sched_${host.name}`,
      ),
    });
    updateModel((current) => ({
      ...current,
      schedulers: [...current.schedulers, scheduler],
    }));
    select('scheduler', scheduler.id);
  };

  const addSecondaryScheduler = () => {
    const parentServer = model.servers.find(
      (server) =>
        !model.schedulers.some(
          (scheduler) =>
            scheduler.type?.trim().toLowerCase() === 'secondary_scheduler' &&
            (scheduler.server ?? '').trim().toLowerCase() ===
              server.name.trim().toLowerCase(),
        ),
    );
    if (!parentServer) return;
    const scheduler = createVisualScheduler('', {
      name: uniqueName(
        model.schedulers.map((item) => item.name),
        `secondary_${parentServer.name}`,
      ),
      type: 'Secondary_Scheduler',
      server: parentServer.name,
      policy: 'edf',
    });
    updateModel((current) => ({
      ...current,
      schedulers: [...current.schedulers, scheduler],
    }));
    select('scheduler', scheduler.id);
  };

  const addServer = () => {
    if (model.schedulers.length === 0) return;
    const scheduler = model.schedulers[0];
    const server = createVisualServer(scheduler.name, {
      name: nextNumberedName(
        model.servers.map((item) => item.name),
        'server',
      ),
      type: scheduler.implicit ? 'Fixed_Priority' : 'Regular',
      policy: scheduler.policy === 'edf' ? 'edf' : 'fixed_priority',
      preassigned: scheduler.policy !== 'edf',
    });
    updateModel((current) => ({
      ...current,
      servers: [...current.servers, server],
    }));
    select('server', server.id);
  };

  const addSharedResource = () => {
    const resource = createVisualSharedResource({
      name: nextNumberedName(
        model.sharedResources.map((item) => item.name),
        'data',
      ),
    });
    updateModel((current) => ({
      ...current,
      sharedResources: [...current.sharedResources, resource],
    }));
    select('shared', resource.id);
  };

  const addOperation = (type: 'Simple' | 'Composite') => {
    const base = type === 'Simple' ? 'operation' : 'composite';
    const operation = createVisualOperation({
      name: nextNumberedName(
        model.operations.map((item) => item.name),
        base,
      ),
      type,
    });
    updateModel((current) => ({
      ...current,
      operations: [...current.operations, operation],
    }));
    select('operation', operation.id);
  };

  const addTransaction = () => {
    const name = nextNumberedName(
      model.transactions.map((item) => item.name),
      'transaction',
    );
    // A brand-new transaction starts empty; events and handlers are added
    // with the context menu or the Add buttons in Properties.
    const transaction = createVisualTransaction(name);
    updateModel((current) => ({
      ...current,
      transactions: [...current.transactions, transaction],
    }));
    select('transaction', transaction.id);
  };

  const deleteSelected = () => {
    if (!selection) return;
    const { kind, id } = selection;
    if (kind === 'transaction-event') {
      const txId = selection.transactionId;
      const source = selection.eventSource;
      if (txId && source) {
        updateModel((current) =>
          deleteTransactionTarget(current, txId, {
            kind: source === 'external' ? 'external-event' : 'internal-event',
            id,
          }),
        );
        setSelection(null);
      }
      return;
    }
    if (kind === 'transaction-handler') {
      const txId = selection.transactionId;
      if (txId) {
        updateModel((current) =>
          deleteTransactionTarget(current, txId, { kind: 'handler', id }),
        );
        setSelection(null);
      }
      return;
    }
    updateModel((current) => {
      if (kind === 'processor') {
        return { ...current, processors: current.processors.filter((item) => item.id !== id) };
      }
      if (kind === 'network') {
        return { ...current, networks: current.networks.filter((item) => item.id !== id) };
      }
      if (kind === 'scheduler') {
        return { ...current, schedulers: current.schedulers.filter((item) => item.id !== id) };
      }
      if (kind === 'server') {
        const removedServer = current.servers.find((item) => item.id === id);
        const removedSecondary = removedServer
          ? current.schedulers.filter(
              (scheduler) =>
                scheduler.type?.trim().toLowerCase() === 'secondary_scheduler' &&
                (scheduler.server ?? '').trim().toLowerCase() ===
                  removedServer.name.trim().toLowerCase(),
            )
          : [];
        const removedSchedulerNames = new Set(
          removedSecondary.map((scheduler) => scheduler.name),
        );
        return {
          ...current,
          schedulers: current.schedulers.filter(
            (scheduler) => !removedSchedulerNames.has(scheduler.name),
          ),
          servers: current.servers
            .filter((item) => item.id !== id)
            .map((item) =>
              removedServer && removedSchedulerNames.has(item.scheduler)
                ? { ...item, scheduler: removedServer.scheduler }
                : item,
            ),
        };
      }
      if (kind === 'shared') {
        const resource = current.sharedResources.find((item) => item.id === id);
        return {
          ...current,
          sharedResources: current.sharedResources.filter((item) => item.id !== id),
          operations: resource
            ? current.operations.map((operation) => ({
                ...operation,
                sharedResources: operation.sharedResources.filter(
                  (name) => name !== resource.name,
                ),
                sharedResourcesToLock: operation.sharedResourcesToLock.filter(
                  (name) => name !== resource.name,
                ),
                sharedResourcesToUnlock: operation.sharedResourcesToUnlock.filter(
                  (name) => name !== resource.name,
                ),
              }))
            : current.operations,
        };
      }
      if (kind === 'operation') {
        const operation = current.operations.find((item) => item.id === id);
        return {
          ...current,
          operations: current.operations
            .filter((item) => item.id !== id)
            .map((item) => ({
              ...item,
              compositeOperations: operation
                ? item.compositeOperations.filter((name) => name !== operation.name)
                : item.compositeOperations,
            })),
          transactions: operation
            ? current.transactions.map((tx) => ({
                ...tx,
                handlers: tx.handlers.map((handler) =>
                  handler.operation === operation.name
                    ? { ...handler, operation: '' }
                    : handler,
                ),
              }))
            : current.transactions,
        };
      }
      if (kind === 'transaction') {
        return {
          ...current,
          transactions: current.transactions.filter((item) => item.id !== id),
        };
      }
      return current;
    });
    setSelection(null);
  };

  /* ------------------------------ rename helpers ------------------------- */

  const updateProcessor = (id: string, patch: Partial<VisualProcessor>) => {
    const current = model.processors.find((item) => item.id === id);
    if (!current) return;
    const oldName = current.name;
    const newName = patch.name !== undefined ? patch.name : oldName;
    updateModel((state) => {
      const renamedImplicit = new Map<string, string>();
      const schedulers = state.schedulers.map((scheduler) => {
        if (oldName === newName || scheduler.hostProcessor !== oldName) {
          return scheduler;
        }
        if (scheduler.implicit && scheduler.name === oldName) {
          renamedImplicit.set(scheduler.name, newName);
          return { ...scheduler, hostProcessor: newName, name: newName };
        }
        return { ...scheduler, hostProcessor: newName };
      });
      return {
        ...state,
        processors: state.processors.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
        schedulers,
        servers:
          renamedImplicit.size > 0
            ? state.servers.map((server) =>
                renamedImplicit.has(server.scheduler)
                  ? {
                      ...server,
                      scheduler: renamedImplicit.get(server.scheduler) as string,
                    }
                  : server,
              )
            : state.servers,
      };
    });
  };

  const updateNetwork = (id: string, patch: Partial<VisualNetwork>) => {
    const current = model.networks.find((item) => item.id === id);
    if (!current) return;
    const oldName = current.name;
    const newName = patch.name !== undefined ? patch.name : oldName;
    updateModel((state) => ({
      ...state,
      networks: state.networks.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
      servers:
        oldName !== newName
          ? state.servers.map((server) =>
              server.scheduler === oldName
                ? { ...server, scheduler: newName }
                : server,
            )
          : state.servers,
    }));
  };

  const updateScheduler = (id: string, patch: Partial<VisualScheduler>) => {
    const current = model.schedulers.find((item) => item.id === id);
    if (!current) return;
    const oldName = current.name;
    const newName = patch.name !== undefined ? patch.name : oldName;
    updateModel((state) => {
      const policy = patch.policy ?? current.policy;
      return {
        ...state,
        schedulers: state.schedulers.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
        servers: state.servers.map((server) => {
          let next = server;
          if (oldName !== newName && server.scheduler === oldName) {
            next = { ...next, scheduler: newName };
          }
          if (next.scheduler === newName && patch.policy !== undefined) {
            if (policy === 'edf') {
              next = {
                ...next,
                policy: 'edf',
                preassigned: false,
                deadline:
                  next.deadline ||
                  findServerDeadline(state, next.name) ||
                  '10.00',
              };
            } else if (next.policy === 'edf') {
              next = { ...next, policy: 'fixed_priority', preassigned: true };
            }
          }
          return next;
        }),
      };
    });
  };

  const updateServer = (id: string, patch: Partial<VisualServer>) => {
    const current = model.servers.find((item) => item.id === id);
    if (!current) return;
    const oldName = current.name;
    const newName = patch.name !== undefined ? patch.name : oldName;
    updateModel((state) => ({
      ...state,
      servers: state.servers.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
      schedulers:
        oldName !== newName
          ? state.schedulers.map((scheduler) =>
              scheduler.type?.trim().toLowerCase() === 'secondary_scheduler' &&
              (scheduler.server ?? '') === oldName
                ? { ...scheduler, server: newName }
                : scheduler,
            )
          : state.schedulers,
      transactions:
        oldName !== newName
          ? state.transactions.map((tx) => ({
              ...tx,
              handlers: tx.handlers.map((handler) =>
                handler.server === oldName ? { ...handler, server: newName } : handler,
              ),
            }))
          : state.transactions,
    }));
  };

  const updateSharedResource = (id: string, patch: Partial<VisualSharedResource>) => {
    const current = model.sharedResources.find((item) => item.id === id);
    if (!current) return;
    const oldName = current.name;
    const newName = patch.name !== undefined ? patch.name : oldName;
    updateModel((state) => ({
      ...state,
      sharedResources: state.sharedResources.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
      operations:
        oldName !== newName
          ? state.operations.map((operation) => ({
              ...operation,
              sharedResources: operation.sharedResources.map((name) =>
                name === oldName ? newName : name,
              ),
              sharedResourcesToLock: operation.sharedResourcesToLock.map((name) =>
                name === oldName ? newName : name,
              ),
              sharedResourcesToUnlock: operation.sharedResourcesToUnlock.map(
                (name) => (name === oldName ? newName : name),
              ),
            }))
          : state.operations,
    }));
  };

  const updateOperation = (id: string, patch: Partial<VisualOperation>) => {
    const current = model.operations.find((item) => item.id === id);
    if (!current) return;
    const oldName = current.name;
    const newName = patch.name !== undefined ? patch.name : oldName;
    updateModel((state) => ({
      ...state,
      operations: state.operations.map((operation) => {
        let next = operation.id === id ? { ...operation, ...patch } : operation;
        if (oldName !== newName && operation.id !== id) {
          next = {
            ...next,
            compositeOperations: next.compositeOperations.map((name) =>
              name === oldName ? newName : name,
            ),
          };
        }
        return next;
      }),
      transactions:
        oldName !== newName
          ? state.transactions.map((tx) => ({
              ...tx,
              handlers: tx.handlers.map((handler) =>
                handler.operation === oldName
                  ? { ...handler, operation: newName }
                  : handler,
              ),
            }))
          : state.transactions,
    }));
  };

  const updateTransaction = (id: string, patch: Partial<VisualTransaction>) => {
    updateModel((state) => ({
      ...state,
      transactions: state.transactions.map((tx) =>
        tx.id === id ? { ...tx, ...patch } : tx,
      ),
    }));
  };

  const updateExternalEvent = (
    txId: string,
    eventId: string,
    patch: Partial<VisualExternalEvent>,
  ) => {
    updateModel((state) => ({
      ...state,
      transactions: state.transactions.map((tx) => {
        if (tx.id !== txId) return tx;
        const current = tx.externalEvents.find((item) => item.id === eventId);
        if (!current) return tx;
        const oldName = current.name;
        const newName = patch.name !== undefined ? patch.name : oldName;
        return {
          ...tx,
          externalEvents: tx.externalEvents.map((item) =>
            item.id === eventId ? { ...item, ...patch } : item,
          ),
          internalEvents:
            oldName !== newName
              ? tx.internalEvents.map((event) =>
                  retargetTimingRequirementReferences(event, oldName, newName),
                )
              : tx.internalEvents,
          handlers:
            oldName !== newName
              ? tx.handlers.map((handler) =>
                  handler.inputEvent === oldName
                    ? { ...handler, inputEvent: newName }
                    : handler,
                )
              : tx.handlers,
        };
      }),
    }));
  };

  const updateInternalEvent = (
    txId: string,
    eventId: string,
    patch: Partial<VisualInternalEvent>,
  ) => {
    updateModel((state) => ({
      ...state,
      transactions: state.transactions.map((tx) => {
        if (tx.id !== txId) return tx;
        const current = tx.internalEvents.find((item) => item.id === eventId);
        if (!current) return tx;
        const oldName = current.name;
        const newName = patch.name !== undefined ? patch.name : oldName;
        return {
          ...tx,
          internalEvents: tx.internalEvents.map((item) => {
            let next = item.id === eventId ? { ...item, ...patch } : item;
            if (oldName !== newName) {
              next = retargetTimingRequirementReferences(
                next,
                oldName,
                newName,
              );
            }
            return next;
          }),
          handlers:
            oldName !== newName
              ? tx.handlers.map((handler) => ({
                  ...handler,
                  inputEvent:
                    handler.inputEvent === oldName ? newName : handler.inputEvent,
                  outputEvent:
                    handler.outputEvent === oldName ? newName : handler.outputEvent,
                }))
              : tx.handlers,
        };
      }),
    }));
  };

  const updateCompositeRequirement = (
    txId: string,
    eventId: string,
    requirementId: string,
    patch: Partial<VisualSimpleTimingRequirement>,
  ) => {
    updateModel((state) => ({
      ...state,
      transactions: state.transactions.map((tx) => {
        if (tx.id !== txId) return tx;
        return {
          ...tx,
          internalEvents: tx.internalEvents.map((event) => {
            if (event.id !== eventId) return event;
            return {
              ...event,
              compositeRequirements: event.compositeRequirements.map(
                (requirement) =>
                  requirement.id === requirementId
                    ? { ...requirement, ...patch }
                    : requirement,
              ),
            };
          }),
        };
      }),
    }));
  };

  const updateHandler = (
    txId: string,
    handlerId: string,
    patch: Partial<VisualTransaction['handlers'][number]>,
  ) => {
    updateModel((state) => ({
      ...state,
      transactions: state.transactions.map((tx) =>
        tx.id === txId
          ? {
              ...tx,
              handlers: tx.handlers.map((handler) =>
                handler.id === handlerId ? { ...handler, ...patch } : handler,
              ),
            }
          : tx,
      ),
    }));
  };

  /* ------------------------------- canvas data --------------------------- */

  const resourceNodes: CanvasNode[] = [];
  const resourceLinks: CanvasLink[] = [];
  const processorSchedulers = new Map<string, VisualScheduler[]>();
  const attachedSchedulerIds = new Set<string>();
  for (const scheduler of model.schedulers) {
    if (scheduler.type?.trim().toLowerCase() === 'secondary_scheduler') {
      continue;
    }
    const processor = model.processors.find(
      (item) =>
        item.name.trim().toLowerCase() ===
        scheduler.hostProcessor.trim().toLowerCase(),
    );
    if (!processor) continue;
    attachedSchedulerIds.add(scheduler.id);
    const list = processorSchedulers.get(processor.id) ?? [];
    list.push(scheduler);
    processorSchedulers.set(processor.id, list);
  }
  const processorBoxSize = (schedulers: VisualScheduler[]) => {
    const cols = Math.max(1, Math.min(2, schedulers.length));
    const rows = Math.max(1, Math.ceil(schedulers.length / cols));
    return {
      width: Math.max(NODE_W + 12, cols * 160 + (cols - 1) * 6 + 18),
      height: 70 + rows * 62 + Math.max(0, rows - 1) * 6,
    };
  };
  let resourceCursorY = 26;
  model.processors.forEach((processor) => {
    const key = `resources:processor:${processor.id}`;
    const schedulers = processorSchedulers.get(processor.id) ?? [];
    const size = processorBoxSize(schedulers);
    const pos = positionOf(model, key, 24, resourceCursorY);
    resourceCursorY += size.height + 16;
    const cols = Math.max(1, Math.min(2, schedulers.length));
    resourceNodes.push({
      key,
      kind: 'processor',
      name: processor.name,
      title: processor.name,
      subtitle: processor.type || 'Regular_Processor',
      icon: 'cpu',
      accent: 'blue',
      className: 'visual-node-op-container visual-node-processor-container',
      width: size.width,
      height: size.height,
      ...pos,
      selected: isSelected('processor', processor.id),
      testId: `visual-node-processor-${processor.name}`,
      onSelect: () => select('processor', processor.id),
      customBody: (
        <div className="op-enclosure-body processor-container-body">
          <div className="op-enclosure-summary">
            <span>{processor.type || 'Regular_Processor'}</span>
            <span>Speed ×{processor.speedFactor}</span>
            <span>
              {schedulers.length} scheduler{schedulers.length === 1 ? '' : 's'}
            </span>
          </div>
          {schedulers.length === 0 ? (
            <p className="op-enclosure-empty">No schedulers.</p>
          ) : (
            <div
              className="op-enclosure-members scheduler-members-grid"
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              {schedulers.map((scheduler) => {
                const schedulerSelected = isSelected('scheduler', scheduler.id);
                const policyLabel =
                  scheduler.policy === 'edf' ? 'EDF' : 'Fixed_Priority';
                const typeLabel = `${scheduler.type || 'Primary_Scheduler'}${
                  scheduler.implicit ? ' (implicit)' : ''
                }`;
                return (
                  <button
                    type="button"
                    key={scheduler.id}
                    className={`op-member-box scheduler-member-box${
                      schedulerSelected ? ' selected' : ''
                    }`}
                    data-testid={`visual-node-scheduler-${scheduler.name}`}
                    data-node-kind="scheduler"
                    data-node-name={scheduler.name}
                    data-member-scheduler={scheduler.name}
                    title={`${scheduler.name}: ${typeLabel} · ${policyLabel} · host ${scheduler.hostProcessor}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      select('scheduler', scheduler.id);
                    }}
                  >
                    <span className="op-member-name">{scheduler.name}</span>
                    <span className="op-member-meta">{policyLabel}</span>
                    <span className="op-member-meta">{typeLabel}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ),
    });
  });
  model.networks.forEach((network) => {
    const key = `resources:network:${network.id}`;
    const pos = positionOf(model, key, 24, resourceCursorY);
    resourceCursorY += 118;
    const isPacketNetwork = network.type === 'Packet_Based_Network';
    resourceNodes.push({
      key,
      kind: 'network',
      name: network.name,
      title: network.name,
      subtitle: network.type || 'Fixed_Priority_Network',
      meta: isPacketNetwork
        ? [
            `Priority ${network.minPriority}..${network.maxPriority}`,
            `Throughput ${network.throughput}`,
            `Packets ${network.minPacketSize}..${network.maxPacketSize}`,
            `${network.drivers?.length ?? 0} driver${(network.drivers?.length ?? 0) === 1 ? '' : 's'}`,
          ]
        : [
            `Priority ${network.minPriority}..${network.maxPriority}`,
            `Packet overhead ${network.packetBestOverhead}/${network.packetAvgOverhead}/${network.packetWorstOverhead}`,
            `Transmission ${network.minPacketTransmissionTime}..${network.maxPacketTransmissionTime}`,
            `${network.drivers?.length ?? 0} driver${(network.drivers?.length ?? 0) === 1 ? '' : 's'}`,
          ],
      icon: 'diagram',
      accent: 'amber',
      width: NODE_W + 28,
      height: 104,
      ...pos,
      selected: isSelected('network', network.id),
      testId: `visual-node-network-${network.name}`,
      onSelect: () => select('network', network.id),
    });
  });
  let orphanSchedulerY = 26;
  model.schedulers.forEach((scheduler) => {
    if (attachedSchedulerIds.has(scheduler.id)) return;
    const key = `resources:scheduler:${scheduler.id}`;
    const pos = positionOf(model, key, 344, orphanSchedulerY);
    orphanSchedulerY += NODE_H + 14;
    resourceNodes.push({
      key,
      kind: 'scheduler',
      name: scheduler.name,
      title: scheduler.name,
      subtitle: `${scheduler.type || 'Primary_Scheduler'}${
        scheduler.implicit ? ' (implicit)' : ''
      }`,
      meta: [
        scheduler.policy === 'edf' ? 'EDF' : 'Fixed_Priority',
        scheduler.type?.trim().toLowerCase() === 'secondary_scheduler'
          ? `server ${scheduler.server ?? '(none)'}`
          : `host ${scheduler.hostProcessor}`,
      ],
      icon: 'sliders',
      accent: 'violet',
      width: NODE_W,
      height: NODE_H,
      ...pos,
      selected: isSelected('scheduler', scheduler.id),
      testId: `visual-node-scheduler-${scheduler.name}`,
      onSelect: () => select('scheduler', scheduler.id),
    });
  });

  const serverNodes: CanvasNode[] = [];
  const serverLinks: CanvasLink[] = [];
  const schedulerServers = new Map<string, VisualServer[]>();
  const networkServers = new Map<string, VisualServer[]>();
  const attachedServerIds = new Set<string>();
  for (const server of model.servers) {
    const scheduler = model.schedulers.find(
      (item) =>
        item.name.trim().toLowerCase() === server.scheduler.trim().toLowerCase(),
    );
    if (scheduler) {
      attachedServerIds.add(server.id);
      const list = schedulerServers.get(scheduler.id) ?? [];
      list.push(server);
      schedulerServers.set(scheduler.id, list);
      continue;
    }
    const network = model.networks.find(
      (item) =>
        item.name.trim().toLowerCase() === server.scheduler.trim().toLowerCase(),
    );
    if (network) {
      attachedServerIds.add(server.id);
      const list = networkServers.get(network.id) ?? [];
      list.push(server);
      networkServers.set(network.id, list);
    }
  }
  const renderServerMember = (server: VisualServer) => {
    const serverSelected = isSelected('server', server.id);
    const policyLabel = serverPolicyLabel(server);
    const preassignedLabel =
      server.policy === 'interrupt_fp'
        ? ''
        : server.preassigned
          ? 'Preassigned YES'
          : 'MAST assigns';
    return (
      <button
        type="button"
        key={server.id}
        className={`op-member-box server-member-box${
          serverSelected ? ' selected' : ''
        }`}
        data-testid={`visual-node-server-${server.name}`}
        data-node-kind="server"
        data-node-name={server.name}
        data-member-server={server.name}
        title={`${server.name}: Scheduling_Server · ${
          server.type || 'Regular'
        } · ${policyLabel}${
          preassignedLabel ? ` · ${preassignedLabel}` : ''
        }`}
        onClick={(event) => {
          event.stopPropagation();
          select('server', server.id);
        }}
      >
        <span className="op-member-name">{server.name}</span>
        <span className="op-member-meta">{policyLabel}</span>
        <span className="op-member-meta">
          {server.type || 'Regular'}
          {preassignedLabel ? ` · ${preassignedLabel}` : ''}
        </span>
      </button>
    );
  };
  const schedulerBoxSize = (servers: VisualServer[]) => {
    const cols = Math.max(1, Math.min(2, servers.length));
    const rows = Math.max(1, Math.ceil(servers.length / cols));
    return {
      width: Math.max(CONTEXT_W + 12, cols * 160 + (cols - 1) * 6 + 18),
      height: 70 + rows * 62 + Math.max(0, rows - 1) * 6,
    };
  };
  let serverCursorY = 26;
  model.schedulers.forEach((scheduler) => {
    const key = `servers:scheduler:${scheduler.id}`;
    const servers = schedulerServers.get(scheduler.id) ?? [];
    const size = schedulerBoxSize(servers);
    const pos = positionOf(model, key, 22, serverCursorY);
    serverCursorY += size.height + 16;
    const cols = Math.max(1, Math.min(2, servers.length));
    serverNodes.push({
      key,
      kind: 'context-scheduler',
      name: scheduler.name,
      title: scheduler.name,
      subtitle: `${scheduler.type || 'Primary_Scheduler'} · ${
        scheduler.policy === 'edf' ? 'EDF' : 'Fixed priority'
      }`,
      icon: 'sliders',
      accent: 'violet',
      className: 'visual-node-op-container visual-node-server-container',
      width: size.width,
      height: size.height,
      ...pos,
      selected: isSelected('scheduler', scheduler.id),
      testId: `visual-node-server-scheduler-${scheduler.name}`,
      onSelect: () => select('scheduler', scheduler.id),
      draggable: false,
      customBody: (
        <div className="op-enclosure-body server-container-body">
          <div className="op-enclosure-summary">
            <span>{scheduler.type || 'Primary_Scheduler'}</span>
            <span>
              {scheduler.policy === 'edf' ? 'EDF' : 'Fixed priority'}
            </span>
            <span>
              {scheduler.type?.trim().toLowerCase() === 'secondary_scheduler'
                ? `server ${scheduler.server ?? '(none)'}`
                : `host ${scheduler.hostProcessor}`}
            </span>
            <span>
              {servers.length} server{servers.length === 1 ? '' : 's'}
            </span>
          </div>
          {servers.length === 0 ? (
            <p className="op-enclosure-empty">No scheduling servers.</p>
          ) : (
            <div
              className="op-enclosure-members server-members-grid"
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              {servers.map((server) => renderServerMember(server))}
            </div>
          )}
        </div>
      ),
    });
  });
  model.networks.forEach((network) => {
    const key = `servers:network:${network.id}`;
    const servers = networkServers.get(network.id) ?? [];
    const size = schedulerBoxSize(servers);
    const pos = positionOf(model, key, 22, serverCursorY);
    serverCursorY += size.height + 16;
    const cols = Math.max(1, Math.min(2, servers.length));
    serverNodes.push({
      key,
      kind: 'context-network',
      name: network.name,
      title: network.name,
      subtitle: 'Fixed_Priority_Network · non-preemptive FP',
      icon: 'diagram',
      accent: 'amber',
      className: 'visual-node-op-container visual-node-server-container',
      width: size.width,
      height: size.height,
      ...pos,
      selected: isSelected('network', network.id),
      testId: `visual-node-server-network-${network.name}`,
      onSelect: () => select('network', network.id),
      draggable: false,
      customBody: (
        <div className="op-enclosure-body server-container-body">
          <div className="op-enclosure-summary">
            <span>Fixed_Priority_Network</span>
            <span>non-preemptive FP</span>
            <span>
              P {network.minPriority}..{network.maxPriority}
            </span>
            <span>
              {servers.length} server{servers.length === 1 ? '' : 's'}
            </span>
          </div>
          {servers.length === 0 ? (
            <p className="op-enclosure-empty">No scheduling servers.</p>
          ) : (
            <div
              className="op-enclosure-members server-members-grid"
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              {servers.map((server) => renderServerMember(server))}
            </div>
          )}
        </div>
      ),
    });
  });
  // Keep orphan servers visible as standalone nodes when no scheduler matches.
  model.servers.forEach((server) => {
    if (attachedServerIds.has(server.id)) return;
    const key = `servers:server:${server.id}`;
    const pos = positionOf(model, key, 304, serverCursorY);
    serverCursorY += NODE_H + 14;
    const policyLabel = serverPolicyLabel(server);
    serverNodes.push({
      key,
      kind: 'server',
      name: server.name,
      title: server.name,
      subtitle: `Scheduling_Server · ${server.type || 'Regular'}`,
      meta: [
        policyLabel,
        ...(server.policy === 'interrupt_fp'
          ? []
          : [server.preassigned ? 'Preassigned YES' : 'MAST assigns']),
      ],
      icon: 'fileText',
      accent: 'amber',
      width: NODE_W + 8,
      height: NODE_H + 4,
      ...pos,
      selected: isSelected('server', server.id),
      testId: `visual-node-server-${server.name}`,
      onSelect: () => select('server', server.id),
    });
  });

  const sharedNodes: CanvasNode[] = model.sharedResources.map((resource, index) => {
    const key = `shared:shared:${resource.id}`;
    const pos = positionOf(
      model,
      key,
      26 + (index % 3) * 214,
      26 + Math.floor(index / 3) * 104,
    );
    return {
      key,
      kind: 'shared',
      name: resource.name,
      title: resource.name,
      subtitle: resource.type,
      icon: 'database',
      accent: 'green',
      width: NODE_W,
      height: NODE_H,
      ...pos,
      selected: isSelected('shared', resource.id),
      testId: `visual-node-shared-${resource.name}`,
      onSelect: () => select('shared', resource.id),
    };
  });

  const operationLookup = new Map(
    model.operations.map((operation) => [
      operation.name.trim().toLowerCase(),
      operation,
    ]),
  );
  const operationContainerParents = new Map<string, string[]>();
  for (const operation of model.operations) {
    if (operation.type !== 'Enclosing' && operation.type !== 'Composite') continue;
    for (const memberName of operation.compositeOperations) {
      const target = operationLookup.get(memberName.trim().toLowerCase());
      if (!target || target.id === operation.id) continue;
      const parents = operationContainerParents.get(target.id) ?? [];
      parents.push(operation.id);
      operationContainerParents.set(target.id, parents);
    }
  }
  const operationMembers = (operation: VisualOperation): VisualOperation[] =>
    operation.compositeOperations
      .map((name) => operationLookup.get(name.trim().toLowerCase()))
      .filter(
        (item): item is VisualOperation =>
          Boolean(item && item.id !== operation.id),
      );
  const topLevelOperations = model.operations.filter(
    (operation) => !(operationContainerParents.get(operation.id)?.length),
  );
  const operationBoxSize = (operation: VisualOperation) => {
    if (operation.type !== 'Enclosing' && operation.type !== 'Composite') {
      return { width: NODE_W + 12, height: NODE_H + 2 };
    }
    const members = operationMembers(operation);
    const cols = Math.max(1, Math.min(3, members.length));
    const rows = Math.max(1, Math.ceil(members.length / cols));
    return {
      width: Math.max(NODE_W + 12, cols * 160 + (cols - 1) * 6 + 18),
      height: 70 + rows * 52 + Math.max(0, rows - 1) * 6,
    };
  };
  let opCursorX = 24;
  let opCursorY = 24;
  let opRowHeight = 0;
  const operationNodes: CanvasNode[] = topLevelOperations.map((operation) => {
    const key = `operations:operation:${operation.id}`;
    const size = operationBoxSize(operation);
    if (opCursorX > 24 && opCursorX + size.width > 984) {
      opCursorX = 24;
      opCursorY += opRowHeight + 16;
      opRowHeight = 0;
    }
    const pos = positionOf(model, key, opCursorX, opCursorY);
    opCursorX += size.width + 18;
    opRowHeight = Math.max(opRowHeight, size.height);
    if (operation.type === 'Enclosing' || operation.type === 'Composite') {
      const members = operationMembers(operation);
      const cols = Math.max(1, Math.min(3, members.length));
      const isEnclosing = operation.type === 'Enclosing';
      return {
        key,
        kind: 'operation',
        name: operation.name,
        title: operation.name,
        subtitle: `${operation.type} operation`,
        icon: 'code',
        accent: isEnclosing ? 'violet' : 'slate',
        className: `visual-node-op-container ${
          isEnclosing ? 'visual-node-op-enclosure' : 'visual-node-op-composite'
        }`,
        width: size.width,
        height: size.height,
        ...pos,
        selected: isSelected('operation', operation.id),
        testId: `visual-node-operation-${operation.name}`,
        onSelect: () => select('operation', operation.id),
        customBody: (
          <div className="op-enclosure-body">
            <div className="op-enclosure-summary">
              <span>{isEnclosing ? 'Enclosing operation' : 'Composite operation'}</span>
              {isEnclosing && <span>C={operation.worstExecution}</span>}
              <span>
                {members.length} member{members.length === 1 ? '' : 's'}
              </span>
            </div>
            {members.length === 0 ? (
              <p className="op-enclosure-empty">No member operations.</p>
            ) : (
              <div
                className="op-enclosure-members"
                style={{
                  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                }}
              >
                {members.map((member) => {
                  const memberSelected = isSelected('operation', member.id);
                  const memberMeta =
                    member.type === 'Simple'
                      ? `Simple · C=${member.worstExecution}`
                      : member.type === 'Message_Transmission'
                        ? `Message_Transmission · max=${member.maxMessageSize}`
                        : member.type === 'Composite'
                          ? `Composite · ${member.compositeOperations.length} members`
                          : `Enclosing · C=${member.worstExecution} · ${member.compositeOperations.length} members`;
                  return (
                    <button
                      type="button"
                      key={member.id}
                      className={`op-member-box ${
                        memberSelected ? 'selected' : ''
                      }`}
                      data-testid={`op-member-${operation.name}-${member.name}`}
                      data-member-operation={member.name}
                      title={`${member.name}: ${memberMeta}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        select('operation', member.id);
                      }}
                    >
                      <span className="op-member-name">{member.name}</span>
                      <span className="op-member-meta">{memberMeta}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ),
      };
    }
    return {
      key,
      kind: 'operation',
      name: operation.name,
      title: operation.name,
      subtitle: `${operation.type} operation`,
      meta:
        operation.type === 'Simple'
          ? [
              `C=${operation.worstExecution}`,
              ...(operation.sharedResources.length > 0 ||
              operation.sharedResourcesToLock.length > 0 ||
              operation.sharedResourcesToUnlock.length > 0
                ? [
                    `locks ${operationLockResources(operation).length}/unlocks ${
                      operationUnlockResources(operation).length
                    }`,
                  ]
                : []),
            ]
          : operation.type === 'Message_Transmission'
            ? [`max=${operation.maxMessageSize} bits`]
            : [`${operation.compositeOperations.length} members`],
      icon: 'code',
      accent: 'slate',
      width: size.width,
      height: size.height,
      ...pos,
      selected: isSelected('operation', operation.id),
      testId: `visual-node-operation-${operation.name}`,
      onSelect: () => select('operation', operation.id),
    };
  });
  const topLevelOperationIds = new Set(
    topLevelOperations.map((operation) => operation.id),
  );
  const operationLinks: CanvasLink[] = [];
  for (const operation of model.operations) {
    if (operation.type !== 'Composite') continue;
    for (const member of operation.compositeOperations) {
      const target = operationLookup.get(member.trim().toLowerCase());
      if (
        !target ||
        target.id === operation.id ||
        !topLevelOperationIds.has(target.id)
      ) {
        continue;
      }
      operationLinks.push({
        key: `link:${operation.id}:${target.id}`,
        from: `operations:operation:${operation.id}`,
        to: `operations:operation:${target.id}`,
        dashed: true,
        label: 'uses',
      });
    }
  }

  const renderTransactionEventArrow = (
    transaction: VisualTransaction,
    ref: TxEventRef,
    col: number,
    row: number,
  ) => {
    const placementStyle: CSSProperties = {
      gridColumn: col + 1,
      gridRow: row + 1,
    };
    if (ref.source === 'unknown') {
      return (
        <span
          className="tx-event-unknown"
          style={placementStyle}
          title="Event is referenced but not declared in this transaction"
        >
          {ref.name || '(none)'}
        </span>
      );
    }
    const source = ref.source;
    const selected =
      selection?.kind === 'transaction-event' &&
      selection.transactionId === transaction.id &&
      selection.eventSource === source &&
      selection.id === ref.id;
    const summary =
      source === 'external' && ref.external
        ? externalEventSummary(ref.external)
        : ref.internal
          ? internalEventSummary(ref.internal)
          : '';
    const selectEvent = () =>
      select('transaction-event', ref.id, {
        transactionId: transaction.id,
        eventSource: source,
      });
    return (
      <button
        type="button"
        className={`tx-event-arrow ${selected ? 'selected' : ''}`}
        style={placementStyle}
        data-testid={`tx-event-${transaction.name}-${ref.name}`}
        data-event-kind={source}
        aria-label={`View ${source} event ${ref.name}`}
        aria-pressed={selected}
        title={`${ref.name} · ${summary} (right-click for actions)`}
        onClick={(domEvent) => {
          domEvent.stopPropagation();
          selectEvent();
        }}
        onContextMenu={(domEvent) => {
          domEvent.preventDefault();
          domEvent.stopPropagation();
          selectEvent();
          openTxContextMenu(domEvent.clientX, domEvent.clientY, transaction.id, {
            kind: source === 'external' ? 'external-event' : 'internal-event',
            id: ref.id,
          });
        }}
      >
        <span className="tx-event-label">{ref.name || '(unnamed)'}</span>
        <span className="tx-event-shaft" aria-hidden="true" />
        <span className="tx-event-meta">{summary}</span>
      </button>
    );
  };

  let txCursorY = 24;
  const transactionNodes: CanvasNode[] = model.transactions.map((transaction) => {
    const key = `transactions:transaction:${transaction.id}`;
    const layout = buildTransactionLayout(transaction);
    const width = Math.max(TX_W, transactionFlowWidth(layout));
    const height = transactionFlowHeight(layout.rows);
    const pos = positionOf(model, key, 24, txCursorY);
    txCursorY = pos.y + height + 16;
    return {
      key,
      kind: 'transaction',
      name: transaction.name,
      title: transaction.name,
      subtitle: 'Regular transaction',
      icon: 'arrowRight',
      accent: 'blue',
      width,
      height,
      ...pos,
      selected: isSelected('transaction', transaction.id),
      testId: `visual-node-transaction-${transaction.name}`,
      onSelect: () => select('transaction', transaction.id),
      onContextMenu: (x, y) => {
        select('transaction', transaction.id);
        openTxContextMenu(x, y, transaction.id, { kind: 'transaction' });
      },
      customBody: (
        <div
          className="tx-flow"
          data-testid={`tx-flow-${transaction.name}`}
          style={
            layout.rows > 0 && layout.columns > 0
              ? {
                  gridTemplateColumns: transactionGridColumns(layout.columns),
                  gridTemplateRows: transactionGridRows(layout.rows),
                }
              : undefined
          }
        >
          {layout.rows === 0 ? (
            <p className="tx-flow-empty">
              Empty transaction. Right-click here to add events or event
              handlers.
            </p>
          ) : (
            <>
              {layout.handlers.map((placement) => {
                const handler = placement.handler;
                const activitySelected =
                  selection?.kind === 'transaction-handler' &&
                  selection.transactionId === transaction.id &&
                  selection.id === handler.id;
                const handlerOperation = findModelItemByName(
                  model.operations,
                  handler.operation,
                );
                const handlerServer = findModelItemByName(
                  model.servers,
                  handler.server,
                );
                const box = handlerBoxContent(handler, handlerOperation, handlerServer);
                return (
                  <button
                    type="button"
                    key={handler.id}
                    className={`tx-activity-box ${
                      activitySelected ? 'selected' : ''
                    }`}
                    style={{
                      gridColumn: 2 * placement.depth + 2,
                      gridRow: `${placement.top + 1} / ${placement.bottom + 2}`,
                    }}
                    data-testid={`tx-activity-${transaction.name}-${placement.handlerIndex}`}
                    data-handler-type={handler.type}
                    title={
                      box.meta
                        ? `${handler.type}: ${box.title}${
                            handler.server ? ` @ ${handler.server}` : ''
                          } · ${box.meta} (right-click for actions)`
                        : `${handler.type}: ${box.subtitle} (right-click for actions)`
                    }
                    onClick={(domEvent) => {
                      domEvent.stopPropagation();
                      select('transaction-handler', handler.id, {
                        transactionId: transaction.id,
                      });
                    }}
                    onContextMenu={(domEvent) => {
                      domEvent.preventDefault();
                      domEvent.stopPropagation();
                      select('transaction-handler', handler.id, {
                        transactionId: transaction.id,
                      });
                      openTxContextMenu(
                        domEvent.clientX,
                        domEvent.clientY,
                        transaction.id,
                        { kind: 'handler', id: handler.id },
                      );
                    }}
                  >
                    <span className="tx-activity-title">{box.title}</span>
                    <span className="tx-activity-server">{box.subtitle}</span>
                    {box.meta && (
                      <span className="tx-activity-meta">{box.meta}</span>
                    )}
                    {box.badge && (
                      <span className="tx-activity-badge">{box.badge}</span>
                    )}
                  </button>
                );
              })}
              {layout.arrows.map((arrow) => (
                <Fragment key={arrow.key}>
                  {renderTransactionEventArrow(
                    transaction,
                    arrow.ref,
                    arrow.col,
                    arrow.row,
                  )}
                </Fragment>
              ))}
            </>
          )}
        </div>
      ),
    };
  });

  const selectedProcessor =
    selection?.kind === 'processor'
      ? model.processors.find((item) => item.id === selection.id)
      : undefined;
  const selectedNetwork =
    selection?.kind === 'network'
      ? model.networks.find((item) => item.id === selection.id)
      : undefined;
  const selectedScheduler =
    selection?.kind === 'scheduler'
      ? model.schedulers.find((item) => item.id === selection.id)
      : undefined;
  const selectedServer =
    selection?.kind === 'server'
      ? model.servers.find((item) => item.id === selection.id)
      : undefined;
  const selectedShared =
    selection?.kind === 'shared'
      ? model.sharedResources.find((item) => item.id === selection.id)
      : undefined;
  const selectedOperation =
    selection?.kind === 'operation'
      ? model.operations.find((item) => item.id === selection.id)
      : undefined;
  const selectedTransaction =
    selection?.kind === 'transaction'
      ? model.transactions.find((item) => item.id === selection.id)
      : undefined;
  const selectedTransactionEvent:
    | {
        tx: VisualTransaction;
        source: 'external' | 'internal';
        event: VisualExternalEvent | VisualInternalEvent;
      }
    | undefined = (() => {
    if (selection?.kind !== 'transaction-event') return undefined;
    const tx = model.transactions.find(
      (item) => item.id === selection.transactionId,
    );
    if (!tx) return undefined;
    if (selection.eventSource === 'external') {
      const event = tx.externalEvents.find((item) => item.id === selection.id);
      return event ? { tx, source: 'external', event } : undefined;
    }
    const event = tx.internalEvents.find((item) => item.id === selection.id);
    return event ? { tx, source: 'internal', event } : undefined;
  })();

  const selectedTransactionHandler:
    | { tx: VisualTransaction; handler: VisualEventHandler }
    | undefined = (() => {
    if (selection?.kind !== 'transaction-handler') return undefined;
    const tx = model.transactions.find(
      (item) => item.id === selection.transactionId,
    );
    if (!tx) return undefined;
    const handler = tx.handlers.find((item) => item.id === selection.id);
    return handler ? { tx, handler } : undefined;
  })();

  const selectedLabel = selectedTransactionEvent
    ? selectedTransactionEvent.event.name || '(unnamed event)'
    : selectedTransactionHandler
      ? selectedTransactionHandler.handler.operation || '(unnamed handler)'
      : selectedProcessor?.name ??
      selectedNetwork?.name ??
      selectedScheduler?.name ??
      selectedServer?.name ??
      selectedShared?.name ??
      selectedOperation?.name ??
        selectedTransaction?.name ??
        '';

  const selectedTypeLabel = selectedTransactionEvent
    ? selectedTransactionEvent.source === 'external'
      ? `${formatElementType(
          (selectedTransactionEvent.event as VisualExternalEvent).type,
        )} External Event`
      : 'Internal Event'
    : selectedTransactionHandler
      ? `${formatElementType(selectedTransactionHandler.handler.type)} Event Handler`
      : selectedProcessor
        ? formatElementType(selectedProcessor.type || 'Regular_Processor')
        : selectedNetwork
          ? formatElementType(selectedNetwork.type)
          : selectedScheduler
            ? formatElementType(selectedScheduler.type || 'Primary_Scheduler')
            : selectedServer
              ? `${formatElementType(selectedServer.type || 'Regular')} Scheduling Server`
              : selectedShared
                ? formatElementType(selectedShared.type)
                : selectedOperation
                  ? `${formatElementType(selectedOperation.type)} Operation`
                  : selectedTransaction
                    ? `${formatElementType(selectedTransaction.type)} Transaction`
                    : '';

  let eventDataRows: Array<[string, string]> = [];
  if (selectedTransactionEvent) {
    const { tx, source, event } = selectedTransactionEvent;
    if (source === 'external') {
      const ext = event as VisualExternalEvent;
      eventDataRows = [
        ['Kind', 'External event'],
        ['Transaction', tx.name],
        ['Name', ext.name],
        ['Type', ext.type],
      ];
      if (ext.type === 'Periodic') {
        eventDataRows.push(
          ['Period', ext.period],
          ['Max jitter', ext.maxJitter],
          ['Phase', ext.phase],
        );
      } else if (ext.type === 'Sporadic') {
        eventDataRows.push(
          ['Min interarrival', ext.minInterarrival],
          ['Avg interarrival', ext.avgInterarrival],
          ['Max jitter', ext.maxJitter],
          ['Phase', ext.phase],
        );
      } else if (ext.type === 'Unbounded') {
        eventDataRows.push(['Avg interarrival', ext.avgInterarrival]);
      } else if (ext.type === 'Singular') {
        eventDataRows.push(['Phase', ext.phase]);
      } else {
        eventDataRows.push(
          ['Avg interarrival', ext.avgInterarrival],
          ['Bound interval', ext.boundInterval],
          ['Max arrivals', ext.maxArrivals],
        );
      }
    } else {
      const int = event as VisualInternalEvent;
      eventDataRows = [
        ['Kind', 'Internal event'],
        ['Transaction', tx.name],
        ['Name', int.name],
        [
          'Timing requirement',
          int.timingType ? formatTimingType(int.timingType) : 'None (optional)',
        ],
      ];
      if (int.timingType === 'Composite') {
        if (int.compositeRequirements.length === 0) {
          eventDataRows.push(['Requirements', '(none)']);
        } else {
          int.compositeRequirements.forEach((requirement, reqIndex) => {
            eventDataRows.push([
              `Requirement ${reqIndex + 1}`,
              timingRequirementSummary(requirement),
            ]);
          });
        }
      } else if (int.timingType) {
        if (timingRequirementUsesDeadline(int.timingType)) {
          eventDataRows.push(['Deadline', int.deadline]);
        }
        if (timingRequirementUsesReference(int.timingType)) {
          eventDataRows.push([
            'Referenced event',
            int.referencedEvent || '(none)',
          ]);
        }
        if (timingRequirementUsesRatio(int.timingType)) {
          eventDataRows.push(['Ratio', int.ratio]);
        }
        if (timingRequirementUsesJitter(int.timingType)) {
          eventDataRows.push(['Max output jitter', int.maxOutputJitter]);
        }
      }
    }
  }

  const renderHandlerFields = (
    tx: VisualTransaction,
    handler: VisualEventHandler,
    handlerIndex: number,
    eventNames: string[],
  ) => {
    const internalNames = tx.internalEvents.map((event) => event.name);
    const isActivity =
      handler.type === 'Activity' || handler.type === 'System_Timed_Activity';
    const isMultiInput =
      handler.type === 'Concentrator' || handler.type === 'Barrier';
    const isMultiOutput =
      handler.type === 'Delivery_Server' ||
      handler.type === 'Query_Server' ||
      handler.type === 'Multicast';
    const isRate = handler.type === 'Rate_Divisor';
    const isDelay = handler.type === 'Delay' || handler.type === 'Offset';
    const toggleList = (
      field: 'inputEvents' | 'outputEvents',
      name: string,
      checked: boolean,
    ) => {
      const current = handler[field];
      const next = checked
        ? current.includes(name)
          ? current
          : [...current, name]
        : current.filter((item) => item !== name);
      updateHandler(tx.id, handler.id, { [field]: next });
    };
    const eventSelect = (
      label: string,
      value: string,
      options: string[],
      testId: string,
      onSelect: (next: string) => void,
    ) => (
      <Field label={label}>
        <select
          value={value}
          onChange={(input) => onSelect(input.target.value)}
          data-testid={testId}
        >
          <option value="">(none)</option>
          {withCurrent(options, value)
            .filter(Boolean)
            .map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
        </select>
      </Field>
    );
    const eventChecklist = (
      label: string,
      selected: string[],
      options: string[],
      field: 'inputEvents' | 'outputEvents',
      testPrefix: string,
    ) => {
      const checkboxOptions = [
        ...options,
        ...selected.filter(
          (name) => name.trim() !== '' && !options.includes(name),
        ),
      ];
      return (
        <div className="visual-checkbox-group">
          <span className="visual-group-label field-label">
            <span>{label}</span>
            {visualFieldHelp(label) && (
              <HelpTip text={visualFieldHelp(label)!} label={label} />
            )}
          </span>
          {checkboxOptions.length === 0 ? (
            <p className="field-hint">No events defined yet.</p>
          ) : (
            checkboxOptions.map((name) => (
              <label className="option-row" key={name}>
                <input
                  type="checkbox"
                  checked={selected.includes(name)}
                  onChange={(event) =>
                    toggleList(field, name, event.target.checked)
                  }
                  data-testid={`${testPrefix}-${name}`}
                />
                <span>
                  <strong>{name}</strong>
                </span>
              </label>
            ))
          )}
        </div>
      );
    };

    return (
      <>
        <Field label="Handler type">
          <select
            value={handler.type}
            onChange={(input) => {
              const nextType = input.target.value as VisualEventHandlerType;
              const patch: Partial<VisualEventHandler> = { type: nextType };
              if (
                (nextType === 'Multicast' ||
                  nextType === 'Delivery_Server' ||
                  nextType === 'Query_Server') &&
                handler.outputEvents.length === 0 &&
                handler.outputEvent.trim() !== ''
              ) {
                patch.outputEvents = [handler.outputEvent];
              }
              if (
                (nextType === 'Concentrator' || nextType === 'Barrier') &&
                handler.inputEvents.length === 0 &&
                handler.inputEvent.trim() !== ''
              ) {
                patch.inputEvents = [handler.inputEvent];
              }
              if (
                (nextType === 'Activity' ||
                  nextType === 'System_Timed_Activity') &&
                handler.inputEvent.trim() === '' &&
                handler.inputEvents.length > 0
              ) {
                patch.inputEvent = handler.inputEvents[0];
              }
              if (
                (nextType === 'Activity' ||
                  nextType === 'System_Timed_Activity') &&
                handler.outputEvent.trim() === '' &&
                handler.outputEvents.length > 0
              ) {
                patch.outputEvent = handler.outputEvents[0];
              }
              updateHandler(tx.id, handler.id, patch);
            }}
            data-testid={`tx-handler-type-${handlerIndex}`}
          >
            {VISUAL_EVENT_HANDLER_TYPES.map((type) => (
              <option key={type} value={type}>
                {type === 'System_Timed_Activity'
                  ? 'System Timed Activity'
                  : type.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </Field>

        {isActivity && (
          <>
            <div className="visual-field-grid">
              {eventSelect(
                'Input event',
                handler.inputEvent,
                eventNames,
                `tx-handler-input-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { inputEvent: next }),
              )}
              {eventSelect(
                'Output event',
                handler.outputEvent,
                internalNames,
                `tx-handler-output-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { outputEvent: next }),
              )}
            </div>
            <div className="visual-field-grid">
              <div className="visual-field-with-action">
                <Field label="Operation">
                  <select
                    value={handler.operation}
                    onChange={(input) =>
                      updateHandler(tx.id, handler.id, {
                        operation: input.target.value,
                      })
                    }
                    data-testid={`tx-handler-operation-${handlerIndex}`}
                  >
                    <option value="">(none)</option>
                    {withCurrent(
                      model.operations.map((operation) => operation.name),
                      handler.operation,
                    )
                      .filter(Boolean)
                      .map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                  </select>
                </Field>
                {(() => {
                  const operation = findModelItemByName(
                    model.operations,
                    handler.operation,
                  );
                  return (
                    <button
                      type="button"
                      className="visual-field-link-button"
                      onClick={() => openOperationFromHandler(handler.operation)}
                      disabled={!operation}
                      title={
                        operation
                          ? `Open operation ${operation.name} in Operations`
                          : 'No matching operation to open'
                      }
                      aria-label={
                        operation
                          ? `Open operation ${operation.name}`
                          : 'Open operation'
                      }
                      data-testid={`tx-handler-open-operation-${handlerIndex}`}
                    >
                      <Icon name="arrowRight" size={12} />
                    </button>
                  );
                })()}
              </div>
              <div className="visual-field-with-action">
                <Field label="Server">
                  <select
                    value={handler.server}
                    onChange={(input) =>
                      updateHandler(tx.id, handler.id, {
                        server: input.target.value,
                      })
                    }
                    data-testid={`tx-handler-server-${handlerIndex}`}
                  >
                    <option value="">(none)</option>
                    {withCurrent(
                      model.servers.map((server) => server.name),
                      handler.server,
                    )
                      .filter(Boolean)
                      .map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                  </select>
                </Field>
                {(() => {
                  const server = findModelItemByName(
                    model.servers,
                    handler.server,
                  );
                  return (
                    <button
                      type="button"
                      className="visual-field-link-button"
                      onClick={() => openServerFromHandler(handler.server)}
                      disabled={!server}
                      title={
                        server
                          ? `Open server ${server.name} in Servers`
                          : 'No matching server to open'
                      }
                      aria-label={
                        server ? `Open server ${server.name}` : 'Open server'
                      }
                      data-testid={`tx-handler-open-server-${handlerIndex}`}
                    >
                      <Icon name="arrowRight" size={12} />
                    </button>
                  );
                })()}
              </div>
            </div>
          </>
        )}

        {isMultiInput && (
          <>
            {eventSelect(
              'Output event',
              handler.outputEvent,
              internalNames,
              `tx-handler-output-${handlerIndex}`,
              (next) => updateHandler(tx.id, handler.id, { outputEvent: next }),
            )}
            {eventChecklist(
              'Input events (merge/join)',
              handler.inputEvents,
              eventNames,
              'inputEvents',
              `tx-handler-input-list-${handlerIndex}`,
            )}
          </>
        )}

        {isMultiOutput && (
          <>
            <div className="visual-field-grid">
              {eventSelect(
                'Input event',
                handler.inputEvent,
                eventNames,
                `tx-handler-input-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { inputEvent: next }),
              )}
              {handler.type === 'Delivery_Server' && (
                <Field label="Delivery policy">
                  <select
                    value={handler.deliveryPolicy}
                    onChange={(input) =>
                      updateHandler(tx.id, handler.id, {
                        deliveryPolicy: input.target.value as DeliveryPolicy,
                      })
                    }
                    data-testid={`tx-handler-delivery-policy-${handlerIndex}`}
                  >
                    <option value="SCAN">SCAN</option>
                    <option value="RANDOM">RANDOM</option>
                  </select>
                </Field>
              )}
              {handler.type === 'Query_Server' && (
                <Field label="Request policy">
                  <select
                    value={handler.requestPolicy}
                    onChange={(input) =>
                      updateHandler(tx.id, handler.id, {
                        requestPolicy: input.target.value as RequestPolicy,
                      })
                    }
                    data-testid={`tx-handler-request-policy-${handlerIndex}`}
                  >
                    <option value="PRIORITY">PRIORITY</option>
                    <option value="FIFO">FIFO</option>
                    <option value="LIFO">LIFO</option>
                    <option value="SCAN">SCAN</option>
                  </select>
                </Field>
              )}
            </div>
            {eventChecklist(
              'Output events (fork/branch)',
              handler.outputEvents,
              internalNames,
              'outputEvents',
              `tx-handler-output-list-${handlerIndex}`,
            )}
          </>
        )}

        {isRate && (
          <>
            <div className="visual-field-grid">
              {eventSelect(
                'Input event',
                handler.inputEvent,
                eventNames,
                `tx-handler-input-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { inputEvent: next }),
              )}
              {eventSelect(
                'Output event',
                handler.outputEvent,
                internalNames,
                `tx-handler-output-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { outputEvent: next }),
              )}
            </div>
            <Field label="Rate factor (positive integer)">
              <input
                type="number"
                step="1"
                min="1"
                value={handler.rateFactor}
                onChange={(input) =>
                  updateHandler(tx.id, handler.id, {
                    rateFactor: input.target.value,
                  })
                }
                data-testid={`tx-handler-rate-factor-${handlerIndex}`}
              />
            </Field>
          </>
        )}

        {isDelay && (
          <>
            <div className="visual-field-grid">
              {eventSelect(
                'Input event',
                handler.inputEvent,
                eventNames,
                `tx-handler-input-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { inputEvent: next }),
              )}
              {eventSelect(
                'Output event',
                handler.outputEvent,
                internalNames,
                `tx-handler-output-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { outputEvent: next }),
              )}
            </div>
            <div className="visual-field-grid">
              <Field label="Delay min interval">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={handler.delayMinInterval}
                  onChange={(input) =>
                    updateHandler(tx.id, handler.id, {
                      delayMinInterval: input.target.value,
                    })
                  }
                  data-testid={`tx-handler-delay-min-${handlerIndex}`}
                />
              </Field>
              <Field label="Delay max interval">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={handler.delayMaxInterval}
                  onChange={(input) =>
                    updateHandler(tx.id, handler.id, {
                      delayMaxInterval: input.target.value,
                    })
                  }
                  data-testid={`tx-handler-delay-max-${handlerIndex}`}
                />
              </Field>
            </div>
            {handler.type === 'Offset' &&
              eventSelect(
                'Referenced event',
                handler.referencedEvent,
                eventNames,
                `tx-handler-referenced-${handlerIndex}`,
                (next) => updateHandler(tx.id, handler.id, { referencedEvent: next }),
              )}
          </>
        )}
      </>
    );
  };

  const renderTxInsertActions = (tx: VisualTransaction, target: TxTarget) => {
    const eventTarget =
      target.kind === 'external-event' || target.kind === 'internal-event';
    return (
      <div className="visual-subsection">
        <div className="visual-subsection-head">
          <h4>Add after selected</h4>
        </div>
        <div className="tx-insert-actions">
          {!eventTarget && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => handleTxInsert(tx.id, target, 'internal-event', 'after')}
              data-testid="add-internal-event-button"
            >
              <Icon name="plus" size={13} />
              Add internal event
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => handleTxInsert(tx.id, target, 'handler', 'after')}
            data-testid="add-handler-button"
          >
            <Icon name="plus" size={13} />
            Add handler
          </button>
        </div>
        <p className="field-hint">
          {eventTarget
            ? 'A new event handler is inserted after the selected event. Events are added from the transaction.'
            : 'New handlers or internal events are inserted after the selected handler. Events are added from the transaction.'}
        </p>
      </div>
    );
  };

  /* ------------------------------ inspector ------------------------------ */

  const renderInspector = () => {
    if (!selection || !selectedLabel) {
      return (
        <div className="visual-inspector-empty">
          <Icon name="sliders" size={22} />
          <p>
            Select an object on the canvas to edit its parameters. Drag objects
            to arrange the diagram; right-click also selects.
          </p>
        </div>
      );
    }

    let body: ReactNode = null;
    if (selectedTransactionEvent) {
      const tx = selectedTransactionEvent.tx;
      body = (
        <>
          <p className="field-hint">
            Event data from this transaction. Click “Edit in transaction” to
            change its fields in the transaction inspector.
          </p>
          <dl className="tx-event-data" data-testid="tx-event-data">
            {eventDataRows.map(([label, value]) => {
              const help = eventDataHelp(label);
              return (
                <div key={label}>
                  <dt>
                    <span>{label}</span>
                    {help && <HelpTip text={help} label={label} />}
                  </dt>
                  <dd>{value.trim() !== '' ? value : '—'}</dd>
                </div>
              );
            })}
          </dl>
          <div className="tx-focused-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => select('transaction', tx.id)}
              data-testid="tx-event-open-transaction"
            >
              <Icon name="arrowRight" size={13} />
              Edit in transaction
            </button>
          </div>
          {renderTxInsertActions(tx, {
            kind:
              selectedTransactionEvent.source === 'external'
                ? 'external-event'
                : 'internal-event',
            id: selectedTransactionEvent.event.id,
          })}
        </>
      );
    } else if (selectedTransactionHandler) {
      const { tx, handler } = selectedTransactionHandler;
      const handlerIndex = tx.handlers.findIndex((item) => item.id === handler.id);
      body = (
        <>
          {renderHandlerFields(
            tx,
            handler,
            handlerIndex,
            transactionEventNames(tx),
          )}
          <div className="tx-focused-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => select('transaction', tx.id)}
              data-testid="tx-handler-open-transaction"
            >
              <Icon name="arrowRight" size={13} />
              Edit in transaction
            </button>
          </div>
          {renderTxInsertActions(tx, { kind: 'handler', id: handler.id })}
        </>
      );
    } else if (selectedProcessor) {
      body = (
        <>
          <Field label="Name">
            <input
              type="text"
              value={selectedProcessor.name}
              onChange={(event) =>
                updateProcessor(selectedProcessor.id, { name: event.target.value })
              }
              data-testid="prop-processor-name"
              spellCheck={false}
            />
          </Field>
          <Field label="Type">
            <input type="text" value={selectedProcessor.type || 'Regular_Processor'} readOnly />
          </Field>
          <div className="visual-field-grid">
            <Field label="Speed factor">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedProcessor.speedFactor}
                onChange={(event) =>
                  updateProcessor(selectedProcessor.id, {
                    speedFactor: event.target.value,
                  })
                }
                data-testid="prop-speed-factor"
              />
            </Field>
            <Field label="Max interrupt priority">
              <input
                type="number"
                step="1"
                value={selectedProcessor.maxInterruptPriority}
                onChange={(event) =>
                  updateProcessor(selectedProcessor.id, {
                    maxInterruptPriority: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="Min interrupt priority">
              <input
                type="number"
                step="1"
                value={selectedProcessor.minInterruptPriority}
                onChange={(event) =>
                  updateProcessor(selectedProcessor.id, {
                    minInterruptPriority: event.target.value,
                  })
                }
              />
            </Field>
          </div>
          <div className="visual-field-grid visual-field-grid-3">
            <Field label="ISR switch worst">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedProcessor.worstIsrSwitch}
                onChange={(event) =>
                  updateProcessor(selectedProcessor.id, {
                    worstIsrSwitch: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="ISR switch avg">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedProcessor.avgIsrSwitch}
                onChange={(event) =>
                  updateProcessor(selectedProcessor.id, {
                    avgIsrSwitch: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="ISR switch best">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedProcessor.bestIsrSwitch}
                onChange={(event) =>
                  updateProcessor(selectedProcessor.id, {
                    bestIsrSwitch: event.target.value,
                  })
                }
              />
            </Field>
          </div>
          <div
            className="visual-subsection"
            data-testid="prop-system-timer-section"
          >
            <div className="visual-subsection-head">
              <h4>System timer</h4>
              {selectedProcessor.systemTimer ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() =>
                    updateProcessor(selectedProcessor.id, {
                      systemTimer: undefined,
                    })
                  }
                  title="Remove system timer"
                  aria-label="Remove system timer"
                  data-testid="prop-system-timer-remove"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() =>
                    updateProcessor(selectedProcessor.id, {
                      systemTimer: {
                        type: 'Ticker',
                        worstOverhead: '0.00',
                        period: '10.00',
                      },
                    })
                  }
                  title="Add a Ticker system timer to this processor"
                  data-testid="prop-system-timer-add"
                >
                  <Icon name="plus" size={13} />
                  Add system timer
                </button>
              )}
            </div>
            {selectedProcessor.systemTimer ? (
              <div className="visual-field-grid visual-field-grid-3">
                <Field label="System timer type">
                  <select
                    value={selectedProcessor.systemTimer.type}
                    onChange={(event) =>
                      updateProcessor(selectedProcessor.id, {
                        systemTimer: {
                          ...selectedProcessor.systemTimer!,
                          type: event.target.value,
                        },
                      })
                    }
                    data-testid="prop-system-timer-type"
                  >
                    {withCurrent(
                      ['Ticker'],
                      selectedProcessor.systemTimer.type,
                    ).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="System timer worst overhead">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedProcessor.systemTimer.worstOverhead}
                    onChange={(event) =>
                      updateProcessor(selectedProcessor.id, {
                        systemTimer: {
                          ...selectedProcessor.systemTimer!,
                          worstOverhead: event.target.value,
                        },
                      })
                    }
                    data-testid="prop-system-timer-worst-overhead"
                  />
                </Field>
                <Field label="System timer period">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedProcessor.systemTimer.period}
                    onChange={(event) =>
                      updateProcessor(selectedProcessor.id, {
                        systemTimer: {
                          ...selectedProcessor.systemTimer!,
                          period: event.target.value,
                        },
                      })
                    }
                    data-testid="prop-system-timer-period"
                  />
                </Field>
              </div>
            ) : (
              <p className="field-hint">
                No system timer configured. Add one to model periodic timer
                interrupts on this processor.
              </p>
            )}
          </div>
        </>
      );
    } else if (selectedNetwork) {
      const isPacketNetwork = selectedNetwork.type === 'Packet_Based_Network';
      const networkErrors = validation.errors.filter(
        (error) =>
          error.startsWith(`Network "${selectedNetwork.name}"`) ||
          error.startsWith('Network resource:'),
      );
      const updateDriver = (
        index: number,
        patch: Partial<VisualNetwork['drivers'][number]>,
      ) => {
        updateNetwork(selectedNetwork.id, {
          drivers: (selectedNetwork.drivers ?? []).map((driver, i) =>
            i === index ? { ...driver, ...patch } : driver,
          ),
        });
      };
      const addDriver = () => {
        updateNetwork(selectedNetwork.id, {
          drivers: [
            ...(selectedNetwork.drivers ?? []),
            createVisualNetworkDriver({
              packetServer: model.servers[0]?.name ?? '',
              packetSendOperation:
                model.operations.find((op) => op.type === 'Simple')?.name ?? '',
              packetReceiveOperation:
                model.operations.find((op) => op.type === 'Simple')?.name ?? '',
            }),
          ],
        });
      };
      const operationNames = model.operations.map((op) => op.name);
      const serverNames = model.servers.map((server) => server.name);
      body = (
        <>
          <Field label="Name">
            <input
              type="text"
              value={selectedNetwork.name}
              onChange={(event) =>
                updateNetwork(selectedNetwork.id, { name: event.target.value })
              }
              data-testid="prop-network-name"
              spellCheck={false}
            />
          </Field>
          <Field label="Network type">
            <select
              value={selectedNetwork.type || 'Fixed_Priority_Network'}
              onChange={(event) => {
                const nextType = event.target.value as VisualNetwork['type'];
                updateNetwork(selectedNetwork.id, {
                  type: nextType,
                  ...(nextType === 'Packet_Based_Network' &&
                  !selectedNetwork.schedulerName.trim()
                    ? {
                        schedulerName: `${selectedNetwork.name.trim()}_scheduler`,
                      }
                    : {}),
                });
              }}
              data-testid="prop-network-type"
            >
              <option value="Fixed_Priority_Network">
                Fixed_Priority_Network
              </option>
              <option value="Packet_Based_Network">Packet_Based_Network</option>
            </select>
          </Field>
          {networkErrors.length > 0 && (
            <p
              className="field-hint field-error"
              role="alert"
              data-testid="prop-network-errors"
            >
              {networkErrors.join(' ')}
            </p>
          )}
          <div className="visual-field-grid">
            <Field label="Max priority">
              <input
                type="number"
                step="1"
                value={selectedNetwork.maxPriority}
                onChange={(event) =>
                  updateNetwork(selectedNetwork.id, {
                    maxPriority: event.target.value,
                  })
                }
                data-testid="prop-network-max-priority"
              />
            </Field>
            <Field label="Min priority">
              <input
                type="number"
                step="1"
                value={selectedNetwork.minPriority}
                onChange={(event) =>
                  updateNetwork(selectedNetwork.id, {
                    minPriority: event.target.value,
                  })
                }
                data-testid="prop-network-min-priority"
              />
            </Field>
          </div>
          {isPacketNetwork ? (
            <>
              <div className="visual-field-grid visual-field-grid-3">
                <Field label="Transmission">
                  <select
                    value={selectedNetwork.transmission || 'HALF_DUPLEX'}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        transmission:
                          event.target.value === 'FULL_DUPLEX'
                            ? 'FULL_DUPLEX'
                            : 'HALF_DUPLEX',
                      })
                    }
                    data-testid="prop-network-transmission"
                  >
                    <option value="HALF_DUPLEX">HALF_DUPLEX</option>
                    <option value="FULL_DUPLEX">FULL_DUPLEX</option>
                  </select>
                </Field>
                <Field label="Throughput">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.throughput}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        throughput: event.target.value,
                      })
                    }
                    data-testid="prop-network-throughput"
                  />
                </Field>
                <Field label="Network speed factor">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.speedFactor}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        speedFactor: event.target.value,
                      })
                    }
                    data-testid="prop-network-speed-factor"
                  />
                </Field>
              </div>
              <div className="visual-field-grid visual-field-grid-3">
                <Field label="Max blocking">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.maxBlocking}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        maxBlocking: event.target.value,
                      })
                    }
                    data-testid="prop-network-max-blocking"
                  />
                </Field>
                <Field label="Max packet size">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.maxPacketSize}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        maxPacketSize: event.target.value,
                      })
                    }
                    data-testid="prop-network-max-packet-size"
                  />
                </Field>
                <Field label="Min packet size">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.minPacketSize}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        minPacketSize: event.target.value,
                      })
                    }
                    data-testid="prop-network-min-packet-size"
                  />
                </Field>
              </div>
              <div className="visual-field-grid visual-field-grid-3">
                <Field label="Packet overhead max size">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.packetOverheadMaxSize}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        packetOverheadMaxSize: event.target.value,
                      })
                    }
                    data-testid="prop-network-packet-overhead-max-size"
                  />
                </Field>
                <Field label="Packet overhead avg size">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.packetOverheadAvgSize}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        packetOverheadAvgSize: event.target.value,
                      })
                    }
                    data-testid="prop-network-packet-overhead-avg-size"
                  />
                </Field>
                <Field label="Packet overhead min size">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.packetOverheadMinSize}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        packetOverheadMinSize: event.target.value,
                      })
                    }
                    data-testid="prop-network-packet-overhead-min-size"
                  />
                </Field>
              </div>
              <Field label="Network scheduler name">
                <input
                  type="text"
                  value={selectedNetwork.schedulerName}
                  onChange={(event) =>
                    updateNetwork(selectedNetwork.id, {
                      schedulerName: event.target.value,
                    })
                  }
                  data-testid="prop-network-scheduler-name"
                  spellCheck={false}
                />
              </Field>
            </>
          ) : (
            <>
              <div className="visual-field-grid visual-field-grid-3">
                <Field label="Packet worst overhead">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.packetWorstOverhead}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        packetWorstOverhead: event.target.value,
                      })
                    }
                    data-testid="prop-network-packet-worst-overhead"
                  />
                </Field>
                <Field label="Packet avg overhead">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.packetAvgOverhead}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        packetAvgOverhead: event.target.value,
                      })
                    }
                    data-testid="prop-network-packet-avg-overhead"
                  />
                </Field>
                <Field label="Packet best overhead">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.packetBestOverhead}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        packetBestOverhead: event.target.value,
                      })
                    }
                    data-testid="prop-network-packet-best-overhead"
                  />
                </Field>
              </div>
              <div className="visual-field-grid visual-field-grid-3">
                <Field label="Transmission">
                  <select
                    value={selectedNetwork.transmission || 'HALF_DUPLEX'}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        transmission:
                          event.target.value === 'FULL_DUPLEX'
                            ? 'FULL_DUPLEX'
                            : 'HALF_DUPLEX',
                      })
                    }
                    data-testid="prop-network-transmission"
                  >
                    <option value="HALF_DUPLEX">HALF_DUPLEX</option>
                    <option value="FULL_DUPLEX">FULL_DUPLEX</option>
                  </select>
                </Field>
                <Field label="Max blocking">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.maxBlocking}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        maxBlocking: event.target.value,
                      })
                    }
                    data-testid="prop-network-max-blocking"
                  />
                </Field>
                <Field label="Network speed factor">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={selectedNetwork.speedFactor}
                    onChange={(event) =>
                      updateNetwork(selectedNetwork.id, {
                        speedFactor: event.target.value,
                      })
                    }
                    data-testid="prop-network-speed-factor"
                  />
                </Field>
              </div>
            </>
          )}
          <div className="visual-field-grid">
            <Field label="Max packet transmission time">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedNetwork.maxPacketTransmissionTime}
                placeholder={isPacketNetwork ? 'derived from max packet size' : undefined}
                onChange={(event) =>
                  updateNetwork(selectedNetwork.id, {
                    maxPacketTransmissionTime: event.target.value,
                  })
                }
                data-testid="prop-network-max-packet-transmission-time"
              />
            </Field>
            <Field label="Min packet transmission time">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedNetwork.minPacketTransmissionTime}
                placeholder={isPacketNetwork ? 'derived from min packet size' : undefined}
                onChange={(event) =>
                  updateNetwork(selectedNetwork.id, {
                    minPacketTransmissionTime: event.target.value,
                  })
                }
                data-testid="prop-network-min-packet-transmission-time"
              />
            </Field>
          </div>
          <div className="visual-subsection" data-testid="network-drivers-section">
              <div className="visual-subsection-head">
                <h4>Drivers</h4>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={addDriver}
                  data-testid="prop-network-add-driver"
                >
                  <Icon name="plus" size={13} />
                  Add driver
                </button>
              </div>
              <p className="field-hint">
                List_of_Drivers is supported for both Fixed_Priority_Network and
                Packet_Based_Network.
              </p>
              {(selectedNetwork.drivers ?? []).length === 0 ? (
                <p className="field-hint">No drivers configured.</p>
              ) : (
                (selectedNetwork.drivers ?? []).map((driver, index) => (
                  <div
                    className="visual-subsection"
                    key={driver.id}
                    data-testid={`network-driver-${index}`}
                  >
                    <div className="visual-subsection-head">
                      <h4>Driver {index + 1}</h4>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={() =>
                          updateNetwork(selectedNetwork.id, {
                            drivers: (selectedNetwork.drivers ?? []).filter(
                              (item) => item.id !== driver.id,
                            ),
                          })
                        }
                        data-testid={`prop-network-remove-driver-${index}`}
                      >
                        Delete
                      </button>
                    </div>
                    <Field label="Network driver type">
                      <select
                        value={driver.type}
                        onChange={(event) =>
                          updateDriver(index, {
                            type: event.target
                              .value as VisualNetwork['drivers'][number]['type'],
                          })
                        }
                        data-testid={`prop-network-driver-type-${index}`}
                      >
                        <option value="Packet_Driver">Packet_Driver</option>
                        <option value="Character_Packet_Driver">
                          Character_Packet_Driver
                        </option>
                        <option value="RTEP_Packet_Driver">
                          RTEP_Packet_Driver
                        </option>
                      </select>
                    </Field>
                    <label className="option-row">
                      <input
                        type="checkbox"
                        checked={driver.messagePartitioning}
                        onChange={(event) =>
                          updateDriver(index, {
                            messagePartitioning: event.target.checked,
                          })
                        }
                        data-testid={`prop-network-driver-partitioning-${index}`}
                      />
                      <span>
                        <span className="option-title-row">
                          <strong>Message partitioning</strong>
                          <HelpTip
                            text={visualFieldHelp('Message partitioning')!}
                            label="Message partitioning"
                          />
                        </span>
                      </span>
                    </label>
                    <Field label="RTA overhead model">
                      <select
                        value={driver.rtaOverheadModel}
                        onChange={(event) =>
                          updateDriver(index, {
                            rtaOverheadModel:
                              event.target.value === 'DECOUPLED'
                                ? 'DECOUPLED'
                                : 'COUPLED',
                          })
                        }
                        data-testid={`prop-network-driver-rta-model-${index}`}
                      >
                        <option value="COUPLED">COUPLED</option>
                        <option value="DECOUPLED">DECOUPLED</option>
                      </select>
                    </Field>
                    <Field label="Driver packet server">
                      <select
                        value={driver.packetServer}
                        onChange={(event) =>
                          updateDriver(index, {
                            packetServer: event.target.value,
                          })
                        }
                        data-testid={`prop-network-driver-packet-server-${index}`}
                      >
                        {withCurrent(serverNames, driver.packetServer).map(
                          (name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ),
                        )}
                      </select>
                    </Field>
                    <div className="visual-field-grid">
                      <Field label="Driver packet send operation">
                        <select
                          value={driver.packetSendOperation}
                          onChange={(event) =>
                            updateDriver(index, {
                              packetSendOperation: event.target.value,
                            })
                          }
                          data-testid={`prop-network-driver-packet-send-${index}`}
                        >
                          {withCurrent(
                            operationNames,
                            driver.packetSendOperation,
                          ).map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Driver packet receive operation">
                        <select
                          value={driver.packetReceiveOperation}
                          onChange={(event) =>
                            updateDriver(index, {
                              packetReceiveOperation: event.target.value,
                            })
                          }
                          data-testid={`prop-network-driver-packet-receive-${index}`}
                        >
                          {withCurrent(
                            operationNames,
                            driver.packetReceiveOperation,
                          ).map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    {driver.type === 'Character_Packet_Driver' && (
                      <>
                        <Field label="Driver character server">
                          <select
                            value={driver.characterServer ?? ''}
                            onChange={(event) =>
                              updateDriver(index, {
                                characterServer: event.target.value,
                              })
                            }
                            data-testid={`prop-network-driver-character-server-${index}`}
                          >
                            {withCurrent(
                              serverNames,
                              driver.characterServer ?? '',
                            ).map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <div className="visual-field-grid">
                          <Field label="Driver character send operation">
                            <select
                              value={driver.characterSendOperation ?? ''}
                              onChange={(event) =>
                                updateDriver(index, {
                                  characterSendOperation: event.target.value,
                                })
                              }
                              data-testid={`prop-network-driver-character-send-${index}`}
                            >
                              {withCurrent(
                                operationNames,
                                driver.characterSendOperation ?? '',
                              ).map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="Driver character receive operation">
                            <select
                              value={driver.characterReceiveOperation ?? ''}
                              onChange={(event) =>
                                updateDriver(index, {
                                  characterReceiveOperation:
                                    event.target.value,
                                })
                              }
                              data-testid={`prop-network-driver-character-receive-${index}`}
                            >
                              {withCurrent(
                                operationNames,
                                driver.characterReceiveOperation ?? '',
                              ).map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                            </select>
                          </Field>
                        </div>
                        <Field label="Driver character transmission time">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={driver.characterTransmissionTime ?? ''}
                            onChange={(event) =>
                              updateDriver(index, {
                                characterTransmissionTime: event.target.value,
                              })
                            }
                            data-testid={`prop-network-driver-character-transmission-${index}`}
                          />
                        </Field>
                      </>
                    )}
                    {driver.type === 'RTEP_Packet_Driver' && (
                      <div className="visual-field-grid">
                        <Field label="Driver number of stations">
                          <input
                            type="number"
                            step="1"
                            min="1"
                            value={driver.numberOfStations ?? ''}
                            onChange={(event) =>
                              updateDriver(index, {
                                numberOfStations: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="Driver token delay">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={driver.tokenDelay ?? ''}
                            onChange={(event) =>
                              updateDriver(index, {
                                tokenDelay: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="Driver failure timeout">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={driver.failureTimeout ?? ''}
                            onChange={(event) =>
                              updateDriver(index, {
                                failureTimeout: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="Driver token transmission retries">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={driver.tokenTransmissionRetries ?? ''}
                            onChange={(event) =>
                              updateDriver(index, {
                                tokenTransmissionRetries: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="Driver packet transmission retries">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={driver.packetTransmissionRetries ?? ''}
                            onChange={(event) =>
                              updateDriver(index, {
                                packetTransmissionRetries: event.target.value,
                              })
                            }
                          />
                        </Field>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
        </>
      );
    } else if (selectedScheduler) {
      const isEdf = selectedScheduler.policy === 'edf';
      const isSecondaryScheduler =
        selectedScheduler.type?.trim().toLowerCase() === 'secondary_scheduler';
      const hostProcessor = isSecondaryScheduler
        ? undefined
        : model.processors.find(
            (item) =>
              item.name.trim().toLowerCase() ===
              selectedScheduler.hostProcessor.trim().toLowerCase(),
          );
      body = (
        <>
          <Field
            label="Name"
            hint={
              selectedScheduler.implicit
                ? 'Matches the Fixed_Priority_Processor name.'
                : undefined
            }
          >
            <input
              type="text"
              value={selectedScheduler.name}
              onChange={(event) =>
                updateScheduler(selectedScheduler.id, { name: event.target.value })
              }
              disabled={selectedScheduler.implicit}
              data-testid="prop-scheduler-name"
              spellCheck={false}
            />
          </Field>
          {isSecondaryScheduler ? (
            <Field label="Secondary scheduler server">
              <select
                value={selectedScheduler.server ?? ''}
                onChange={(event) =>
                  updateScheduler(selectedScheduler.id, {
                    server: event.target.value,
                  })
                }
                data-testid="prop-scheduler-server"
              >
                {withCurrent(
                  model.servers.map((item) => item.name),
                  selectedScheduler.server ?? '',
                ).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Host processor">
              <select
                value={selectedScheduler.hostProcessor}
                disabled={selectedScheduler.implicit}
                onChange={(event) =>
                  updateScheduler(selectedScheduler.id, {
                    hostProcessor: event.target.value,
                  })
                }
                data-testid="prop-scheduler-host"
              >
                {withCurrent(
                  model.processors.map((item) => item.name),
                  selectedScheduler.hostProcessor,
                ).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {isSecondaryScheduler && (
            <p className="field-hint" data-testid="secondary-scheduler-hint">
              Secondary scheduler hosted by a scheduling server; its servers
              execute inside the parent server&apos;s priority/deadline using
              this scheduler&apos;s policy.
            </p>
          )}
          <Field
            label="Scheduling policy"
            hint={
              selectedScheduler.implicit
                ? 'Legacy Fixed_Priority_Processor schedulers are always Fixed Priority.'
                : !isEdf
                  ? 'Switching to EDF converts fixed-priority servers on this scheduler to EDF.'
                  : 'Switching to Fixed Priority converts EDF servers on this scheduler back to fixed priority.'
            }
          >
            <select
              value={selectedScheduler.policy}
              disabled={selectedScheduler.implicit}
              onChange={(event) =>
                updateScheduler(selectedScheduler.id, {
                  policy: event.target.value as SchedulerPolicy,
                })
              }
              data-testid="prop-scheduler-policy"
            >
              <option value="fixed_priority">Fixed Priority</option>
              <option value="edf">Earliest Deadline First (EDF)</option>
            </select>
          </Field>
          {selectedScheduler.implicit && (
            <p className="field-hint">
              Implicit scheduler of a legacy Fixed_Priority_Processor. No
              Scheduler block is emitted for it.
            </p>
          )}
          <div className="visual-field-grid visual-field-grid-3">
            <Field label="Context switch worst">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedScheduler.worstContextSwitch}
                onChange={(event) =>
                  updateScheduler(selectedScheduler.id, {
                    worstContextSwitch: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="Context switch avg">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedScheduler.avgContextSwitch}
                onChange={(event) =>
                  updateScheduler(selectedScheduler.id, {
                    avgContextSwitch: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="Context switch best">
              <input
                type="number"
                step="any"
                min="0"
                value={selectedScheduler.bestContextSwitch}
                onChange={(event) =>
                  updateScheduler(selectedScheduler.id, {
                    bestContextSwitch: event.target.value,
                  })
                }
              />
            </Field>
          </div>
          {!isEdf && (
            <div className="visual-field-grid">
              <Field label="Max priority">
                <input
                  type="number"
                  step="1"
                  value={selectedScheduler.maxPriority}
                  onChange={(event) =>
                    updateScheduler(selectedScheduler.id, {
                      maxPriority: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Min priority">
                <input
                  type="number"
                  step="1"
                  value={selectedScheduler.minPriority}
                  onChange={(event) =>
                    updateScheduler(selectedScheduler.id, {
                      minPriority: event.target.value,
                    })
                  }
                />
              </Field>
            </div>
          )}
          {hostProcessor && (
            <div className="visual-subsection">
              <div className="visual-subsection-head">
                <h4>Host processor</h4>
              </div>
              <dl
                className="tx-event-data"
                data-testid="scheduler-host-info"
              >
                {(
                  [
                    ['Name', hostProcessor.name],
                    ['Type', hostProcessor.type || 'Regular_Processor'],
                    ['Speed factor', hostProcessor.speedFactor],
                    [
                      'Interrupt priorities',
                      `${hostProcessor.minInterruptPriority}..${hostProcessor.maxInterruptPriority}`,
                    ],
                    [
                      'Priority range',
                      `${hostProcessor.minPriority}..${hostProcessor.maxPriority}`,
                    ],
                  ] as Array<[string, string]>
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>
                      <span>{label}</span>
                      {visualFieldHelp(label) && (
                        <HelpTip text={visualFieldHelp(label)!} label={label} />
                      )}
                    </dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </>
      );
    } else if (selectedServer) {
      const policy = selectedServer.policy;
      const isEdf = policy === 'edf';
      const isInterrupt = policy === 'interrupt_fp';
      const isPolling = policy === 'polling';
      const isSporadic = policy === 'sporadic_server';
      body = (
        <>
          <Field label="Server name">
            <input
              type="text"
              value={selectedServer.name}
              onChange={(event) =>
                updateServer(selectedServer.id, { name: event.target.value })
              }
              data-testid="prop-server-name"
              spellCheck={false}
            />
          </Field>
          <Field label="Server type">
            <input type="text" value={selectedServer.type || 'Regular'} readOnly />
          </Field>
          <Field label="Scheduler">
            <select
              value={selectedServer.scheduler}
              onChange={(event) =>
                updateServer(selectedServer.id, { scheduler: event.target.value })
              }
              data-testid="prop-server-scheduler"
            >
              {withCurrent(
                [
                  ...model.schedulers.map((item) => item.name),
                  ...model.networks.map((item) => item.name),
                ],
                selectedServer.scheduler,
              ).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Policy type">
            <select
              value={policy}
              onChange={(event) => {
                const nextPolicy = event.target.value as ServerPolicy;
                updateServer(selectedServer.id, {
                  policy: nextPolicy,
                  preassigned: nextPolicy === 'edf' ? false : selectedServer.preassigned,
                });
              }}
              data-testid="prop-server-policy"
            >
              <option value="fixed_priority">Fixed Priority</option>
              <option value="non_preemptible_fp">Non Preemptible Fixed Priority</option>
              <option value="edf">Earliest Deadline First (EDF)</option>
              <option value="interrupt_fp">Interrupt Fixed Priority</option>
              <option value="polling">Polling</option>
              <option value="sporadic_server">Sporadic Server</option>
            </select>
          </Field>
          <div className="visual-field-grid">
            {isEdf && (
              <Field label="Deadline" hint="Optional for EDF servers in MAST">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedServer.deadline}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      deadline: event.target.value,
                    })
                  }
                  data-testid="prop-server-deadline"
                />
              </Field>
            )}
            {!isEdf && !isSporadic && (
              <Field label={isInterrupt ? 'Interrupt priority' : 'Priority'}>
                <input
                  type="number"
                  step="1"
                  value={selectedServer.priority}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      priority: event.target.value,
                    })
                  }
                  data-testid="prop-server-priority"
                />
              </Field>
            )}
            {isSporadic && (
              <Field label="Normal priority">
                <input
                  type="number"
                  step="1"
                  value={selectedServer.normalPriority ?? selectedServer.priority}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      priority: event.target.value,
                      normalPriority: event.target.value,
                    })
                  }
                  data-testid="prop-server-priority"
                />
              </Field>
            )}
            {!isInterrupt && (
              <Field
                label={isEdf ? 'Preassigned deadline' : 'Preassigned priority'}
              >
                <select
                  value={selectedServer.preassigned ? 'yes' : 'no'}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      preassigned: event.target.value === 'yes',
                    })
                  }
                  data-testid="prop-server-preassigned"
                >
                  <option value="yes">YES (Fixed)</option>
                  <option value="no">NO (Let MAST assign)</option>
                </select>
              </Field>
            )}
          </div>
          {isPolling && (
            <div className="visual-field-grid">
              <Field label="Polling period">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedServer.pollingPeriod ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      pollingPeriod: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Worst overhead">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedServer.pollingWorstOverhead ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      pollingWorstOverhead: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Avg overhead">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedServer.pollingAvgOverhead ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      pollingAvgOverhead: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Best overhead">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedServer.pollingBestOverhead ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      pollingBestOverhead: event.target.value,
                    })
                  }
                />
              </Field>
            </div>
          )}
          {isSporadic && (
            <div className="visual-field-grid">
              <Field label="Background priority">
                <input
                  type="number"
                  step="1"
                  value={selectedServer.backgroundPriority ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      backgroundPriority: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Initial capacity">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedServer.initialCapacity ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      initialCapacity: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Replenishment period">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedServer.replenishmentPeriod ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      replenishmentPeriod: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Max pending replenishments">
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={selectedServer.maxPendingReplenishments ?? ''}
                  onChange={(event) =>
                    updateServer(selectedServer.id, {
                      maxPendingReplenishments: event.target.value,
                    })
                  }
                />
              </Field>
            </div>
          )}
          <label className="option-row">
            <input
              type="checkbox"
              checked={selectedServer.synchronizationType === 'SRP_Parameters'}
              onChange={(event) =>
                updateServer(selectedServer.id, {
                  synchronizationType: event.target.checked
                    ? 'SRP_Parameters'
                    : undefined,
                  synchronizationPreassigned: event.target.checked
                    ? (selectedServer.synchronizationPreassigned ?? false)
                    : undefined,
                })
              }
            />
            <span>
              <span className="option-title-row">
                <strong>SRP synchronization parameters</strong>
                <HelpTip
                  text={visualFieldHelp('SRP synchronization parameters')!}
                  label="SRP synchronization parameters"
                />
              </span>
              <small>Synchronization_Parameters =&gt; (Type =&gt; SRP_Parameters)</small>
            </span>
          </label>
        </>
      );
    } else if (selectedShared) {
      body = (
        <>
          <Field label="Resource name">
            <input
              type="text"
              value={selectedShared.name}
              onChange={(event) =>
                updateSharedResource(selectedShared.id, {
                  name: event.target.value,
                })
              }
              data-testid="prop-shared-name"
              spellCheck={false}
            />
          </Field>
          <Field label="Resource type">
            <select
              value={selectedShared.type}
              onChange={(event) =>
                updateSharedResource(selectedShared.id, {
                  type: event.target.value as SharedResourceType,
                })
              }
              data-testid="prop-shared-type"
            >
              <option value="Immediate_Ceiling_Resource">
                Immediate Ceiling Resource
              </option>
              <option value="Priority_Inheritance_Resource">
                Priority Inheritance Resource
              </option>
              <option value="SRP_Resource">Stack Resource Policy (SRP)</option>
            </select>
          </Field>
          <p className="field-hint">
            Use the Ceilings option (-c) in the analysis inspector to calculate
            resource ceilings.
          </p>
        </>
      );
    } else if (selectedOperation) {
      const opType = selectedOperation.type;
      const showsExecution = opType === 'Simple' || opType === 'Enclosing';
      const showsMessage = opType === 'Message_Transmission';
      const showsMembers = opType === 'Composite' || opType === 'Enclosing';
      const overrideErrors = validation.errors.filter(
        (error) =>
          error.startsWith(`Operation "${selectedOperation.name}":`) &&
          (error.includes('New_Sched_Parameters') ||
            error.includes('The_Priority') ||
            error.includes('overridden priority')),
      );
      body = (
        <>
          <Field label="Operation name">
            <input
              type="text"
              value={selectedOperation.name}
              onChange={(event) =>
                updateOperation(selectedOperation.id, {
                  name: event.target.value,
                })
              }
              data-testid="prop-operation-name"
              spellCheck={false}
            />
          </Field>
          <Field label="Operation type">
            <select
              value={opType}
              onChange={(event) =>
                updateOperation(selectedOperation.id, {
                  type: event.target.value as VisualOperation['type'],
                })
              }
            >
              <option value="Simple">Simple</option>
              <option value="Composite">Composite</option>
              <option value="Enclosing">Enclosing (with execution time)</option>
              <option value="Message_Transmission">
                Message Transmission (sizes)
              </option>
            </select>
          </Field>
          <Field
            label="Scheduling override"
            hint="Overrides this operation's scheduling priority via New_Sched_Parameters."
          >
            <select
              value={selectedOperation.newSchedParametersType}
              onChange={(event) =>
                updateOperation(selectedOperation.id, {
                  newSchedParametersType: event.target
                    .value as VisualOperation['newSchedParametersType'],
                })
              }
              data-testid="prop-operation-new-sched-type"
            >
              <option value="">None</option>
              <option value="Overridden_Fixed_Priority">
                Overridden_Fixed_Priority
              </option>
              <option value="Overridden_Permanent_FP">
                Overridden_Permanent_FP
              </option>
            </select>
          </Field>
          {selectedOperation.newSchedParametersType !== '' && (
            <Field label="Overridden priority (The_Priority)">
              <input
                type="number"
                step="1"
                min="1"
                max="32767"
                value={selectedOperation.newSchedParametersPriority}
                onChange={(event) =>
                  updateOperation(selectedOperation.id, {
                    newSchedParametersPriority: event.target.value,
                  })
                }
                data-testid="prop-operation-new-sched-priority"
              />
            </Field>
          )}
          {overrideErrors.length > 0 && (
            <p
              className="field-hint field-error"
              role="alert"
              data-testid="prop-operation-new-sched-error"
            >
              {overrideErrors.join(' ')}
            </p>
          )}
          {showsMessage && (
            <div className="visual-field-grid visual-field-grid-3">
              <Field label="Max message size">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedOperation.maxMessageSize}
                  onChange={(event) =>
                    updateOperation(selectedOperation.id, {
                      maxMessageSize: event.target.value,
                    })
                  }
                  data-testid="prop-operation-max-message-size"
                />
              </Field>
              <Field label="Avg message size">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedOperation.avgMessageSize}
                  placeholder="optional"
                  onChange={(event) =>
                    updateOperation(selectedOperation.id, {
                      avgMessageSize: event.target.value,
                    })
                  }
                  data-testid="prop-operation-avg-message-size"
                />
              </Field>
              <Field label="Min message size">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedOperation.minMessageSize}
                  placeholder="optional"
                  onChange={(event) =>
                    updateOperation(selectedOperation.id, {
                      minMessageSize: event.target.value,
                    })
                  }
                  data-testid="prop-operation-min-message-size"
                />
              </Field>
            </div>
          )}
          {showsExecution && (
            <div className="visual-field-grid">
              <Field label="Execution time C (worst)">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedOperation.worstExecution}
                  onChange={(event) =>
                    updateOperation(selectedOperation.id, {
                      worstExecution: event.target.value,
                    })
                  }
                  data-testid="prop-operation-execution"
                />
              </Field>
              <Field label="Avg execution time">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedOperation.avgExecution}
                  placeholder="optional"
                  onChange={(event) =>
                    updateOperation(selectedOperation.id, {
                      avgExecution: event.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Best execution time">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={selectedOperation.bestExecution}
                  placeholder="optional"
                  onChange={(event) =>
                    updateOperation(selectedOperation.id, {
                      bestExecution: event.target.value,
                    })
                  }
                />
              </Field>
            </div>
          )}
          {opType === 'Simple' && (
            <>
              <div className="visual-checkbox-group">
                <span className="visual-group-label field-label">
                  <span>Shared resources to lock</span>
                  <HelpTip
                    text={visualFieldHelp('Shared resources to lock')!}
                    label="Shared resources to lock"
                  />
                </span>
                {model.sharedResources.length === 0 ? (
                  <p className="field-hint">No shared resources defined yet.</p>
                ) : (
                  model.sharedResources.map((resource) => {
                    const lockList =
                      operationLockResources(selectedOperation);
                    const unlockList =
                      operationUnlockResources(selectedOperation);
                    return (
                      <label className="option-row" key={resource.id}>
                        <input
                          type="checkbox"
                          checked={lockList.includes(resource.name)}
                          data-testid={`prop-operation-lock-${resource.name}`}
                          onChange={(event) => {
                            const nextLock = event.target.checked
                              ? [...lockList, resource.name]
                              : lockList.filter(
                                  (name) => name !== resource.name,
                                );
                            updateOperation(selectedOperation.id, {
                              sharedResourcesToLock: nextLock,
                              sharedResourcesToUnlock: unlockList,
                              sharedResources: [],
                            });
                          }}
                        />
                        <span>
                          <strong>{resource.name}</strong>
                          <small>{resource.type}</small>
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              <div className="visual-checkbox-group">
                <span className="visual-group-label field-label">
                  <span>Shared resources to unlock</span>
                  <HelpTip
                    text={visualFieldHelp('Shared resources to unlock')!}
                    label="Shared resources to unlock"
                  />
                </span>
                {model.sharedResources.length === 0 ? (
                  <p className="field-hint">No shared resources defined yet.</p>
                ) : (
                  model.sharedResources.map((resource) => {
                    const lockList =
                      operationLockResources(selectedOperation);
                    const unlockList =
                      operationUnlockResources(selectedOperation);
                    return (
                      <label className="option-row" key={resource.id}>
                        <input
                          type="checkbox"
                          checked={unlockList.includes(resource.name)}
                          data-testid={`prop-operation-unlock-${resource.name}`}
                          onChange={(event) => {
                            const nextUnlock = event.target.checked
                              ? [...unlockList, resource.name]
                              : unlockList.filter(
                                  (name) => name !== resource.name,
                                );
                            updateOperation(selectedOperation.id, {
                              sharedResourcesToLock: lockList,
                              sharedResourcesToUnlock: nextUnlock,
                              sharedResources: [],
                            });
                          }}
                        />
                        <span>
                          <strong>{resource.name}</strong>
                          <small>{resource.type}</small>
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </>
          )}
          {showsMembers && (
            <div className="visual-checkbox-group">
              <span className="visual-group-label field-label">
                <span>Member operations</span>
                <HelpTip
                  text={visualFieldHelp('Member operations')!}
                  label="Member operations"
                />
              </span>
              {model.operations.filter(
                (operation) => operation.id !== selectedOperation.id,
              ).length === 0 ? (
                <p className="field-hint">Add more operations first.</p>
              ) : (
                model.operations
                  .filter((operation) => operation.id !== selectedOperation.id)
                  .map((operation) => (
                    <label className="option-row" key={operation.id}>
                      <input
                        type="checkbox"
                        checked={selectedOperation.compositeOperations.includes(
                          operation.name,
                        )}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...selectedOperation.compositeOperations, operation.name]
                            : selectedOperation.compositeOperations.filter(
                                (name) => name !== operation.name,
                              );
                          updateOperation(selectedOperation.id, {
                            compositeOperations: next,
                          });
                        }}
                      />
                      <span>
                        <strong>{operation.name}</strong>
                        <small>{operation.type}</small>
                      </span>
                    </label>
                  ))
              )}
            </div>
          )}
        </>
      );
    } else if (selectedTransaction) {
      const tx = selectedTransaction;
      const eventNames = [
        ...tx.externalEvents.map((event) => event.name),
        ...tx.internalEvents.map((event) => event.name),
      ];
      type TimingFieldPatch = Partial<
        Pick<
          VisualSimpleTimingRequirement,
          'deadline' | 'referencedEvent' | 'ratio' | 'maxOutputJitter'
        >
      >;
      const renderTimingFieldInputs = (
        type: SimpleTimingRequirementType,
        values: Pick<
          VisualSimpleTimingRequirement,
          'deadline' | 'referencedEvent' | 'ratio' | 'maxOutputJitter'
        >,
        update: (patch: TimingFieldPatch) => void,
        testId: (
          field: 'deadline' | 'referenced' | 'ratio' | 'max-output-jitter',
        ) => string,
      ) => (
        <div className="visual-field-grid">
          {timingRequirementUsesDeadline(type) && (
            <Field label="Deadline">
              <input
                type="number"
                step="any"
                min="0"
                value={values.deadline}
                onChange={(input) => update({ deadline: input.target.value })}
                data-testid={testId('deadline')}
              />
            </Field>
          )}
          {timingRequirementUsesReference(type) && (
            <Field label="Referenced event">
              <select
                value={values.referencedEvent}
                onChange={(input) =>
                  update({ referencedEvent: input.target.value })
                }
                data-testid={testId('referenced')}
              >
                <option value="">(none)</option>
                {withCurrent(eventNames, values.referencedEvent)
                  .filter(Boolean)
                  .map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          {timingRequirementUsesRatio(type) && (
            <Field label="Ratio">
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={values.ratio}
                onChange={(input) => update({ ratio: input.target.value })}
                data-testid={testId('ratio')}
              />
            </Field>
          )}
          {timingRequirementUsesJitter(type) && (
            <Field label="Max output jitter">
              <input
                type="number"
                step="any"
                min="0"
                value={values.maxOutputJitter}
                onChange={(input) =>
                  update({ maxOutputJitter: input.target.value })
                }
                data-testid={testId('max-output-jitter')}
              />
            </Field>
          )}
        </div>
      );
      body = (
        <>
          <Field label="Transaction name">
            <input
              type="text"
              value={tx.name}
              onChange={(event) =>
                updateTransaction(tx.id, { name: event.target.value })
              }
              data-testid="prop-transaction-name"
              spellCheck={false}
            />
          </Field>
          <div className="visual-subsection">
            <div className="visual-subsection-head">
              <h4>External events</h4>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() =>
                  handleTxInsert(
                    tx.id,
                    { kind: 'transaction' },
                    'external-event',
                    'after',
                  )
                }
                data-testid="add-external-event-button"
              >
                <Icon name="plus" size={13} />
                Add event
              </button>
            </div>
            {tx.externalEvents.length === 0 && (
              <p className="field-hint">No external events yet.</p>
            )}
            {tx.externalEvents.map((event, index) => (
              <div className="visual-subcard" key={event.id}>
                <div className="visual-subcard-head">
                  <strong>Event {index + 1}</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-small"
                    aria-label={`Remove external event ${event.name}`}
                    onClick={() =>
                      updateTransaction(tx.id, {
                        externalEvents: tx.externalEvents.filter(
                          (item) => item.id !== event.id,
                        ),
                        internalEvents: tx.internalEvents.map((internal) =>
                          clearInternalTimingReferences(internal, event.name),
                        ),
                        handlers: tx.handlers.map((handler) =>
                          handler.inputEvent === event.name
                            ? { ...handler, inputEvent: '' }
                            : handler,
                        ),
                      })
                    }
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
                <div className="visual-field-grid">
                  <Field label="Event name">
                    <input
                      type="text"
                      value={event.name}
                      onChange={(input) =>
                        updateExternalEvent(tx.id, event.id, {
                          name: input.target.value,
                        })
                      }
                      data-testid={`tx-external-name-${index}`}
                    />
                  </Field>
                  <Field label="Event type">
                    <select
                      value={event.type}
                      onChange={(input) =>
                        updateExternalEvent(tx.id, event.id, {
                          type: input.target.value as ExternalEventType,
                        })
                      }
                      data-testid={`tx-external-type-${index}`}
                    >
                      <option value="Periodic">Periodic</option>
                      <option value="Sporadic">Sporadic</option>
                      <option value="Unbounded">Unbounded</option>
                      <option value="Bursty">Bursty</option>
                      <option value="Singular">Singular</option>
                    </select>
                  </Field>
                </div>
                {event.type === 'Periodic' && (
                  <div className="visual-field-grid visual-field-grid-3">
                    <Field label="Period">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.period}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            period: input.target.value,
                          })
                        }
                        data-testid={`tx-external-period-${index}`}
                      />
                    </Field>
                    <Field label="Max jitter">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.maxJitter}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            maxJitter: input.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Phase">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.phase}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            phase: input.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                )}
                {event.type === 'Sporadic' && (
                  <div className="visual-field-grid visual-field-grid-3">
                    <Field label="Min interarrival">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.minInterarrival}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            minInterarrival: input.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Max jitter">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.maxJitter}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            maxJitter: input.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Phase">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.phase}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            phase: input.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                )}
                {event.type === 'Unbounded' && (
                  <Field label="Avg interarrival">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={event.avgInterarrival}
                      onChange={(input) =>
                        updateExternalEvent(tx.id, event.id, {
                          avgInterarrival: input.target.value,
                        })
                      }
                    />
                  </Field>
                )}
                {event.type === 'Singular' && (
                  <Field label="Phase">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={event.phase}
                      onChange={(input) =>
                        updateExternalEvent(tx.id, event.id, {
                          phase: input.target.value,
                        })
                      }
                      data-testid={`tx-external-phase-${index}`}
                    />
                  </Field>
                )}
                {event.type === 'Bursty' && (
                  <div className="visual-field-grid visual-field-grid-3">
                    <Field label="Avg interarrival">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.avgInterarrival}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            avgInterarrival: input.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Bound interval">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={event.boundInterval}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            boundInterval: input.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Max arrivals">
                      <input
                        type="number"
                        step="1"
                        min="1"
                        value={event.maxArrivals}
                        onChange={(input) =>
                          updateExternalEvent(tx.id, event.id, {
                            maxArrivals: input.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="visual-subsection">
            <div className="visual-subsection-head">
              <h4>Internal events</h4>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() =>
                  handleTxInsert(
                    tx.id,
                    { kind: 'transaction' },
                    'internal-event',
                    'after',
                  )
                }
                data-testid="add-internal-event-button"
              >
                <Icon name="plus" size={13} />
                Add event
              </button>
            </div>
            {tx.internalEvents.length === 0 && (
              <p className="field-hint">No internal events yet.</p>
            )}
            {tx.internalEvents.map((event, index) => (
              <div className="visual-subcard" key={event.id}>
                <div className="visual-subcard-head">
                  <strong>Internal event {index + 1}</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-small"
                    aria-label={`Remove internal event ${event.name}`}
                    onClick={() =>
                      updateTransaction(tx.id, {
                        internalEvents: tx.internalEvents
                          .filter((item) => item.id !== event.id)
                          .map((internal) =>
                            clearInternalTimingReferences(internal, event.name),
                          ),
                        handlers: tx.handlers.map((handler) => ({
                          ...handler,
                          inputEvent:
                            handler.inputEvent === event.name ? '' : handler.inputEvent,
                          outputEvent:
                            handler.outputEvent === event.name ? '' : handler.outputEvent,
                        })),
                      })
                    }
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
                <div className="visual-field-grid">
                  <Field label="Event name">
                    <input
                      type="text"
                      value={event.name}
                      onChange={(input) =>
                        updateInternalEvent(tx.id, event.id, {
                          name: input.target.value,
                        })
                      }
                      data-testid={`tx-internal-name-${index}`}
                    />
                  </Field>
                  <Field label="Timing requirement">
                    <select
                      value={event.timingType}
                      onChange={(input) =>
                        updateInternalEvent(tx.id, event.id, {
                          timingType: input.target.value as TimingRequirementType | '',
                        })
                      }
                      data-testid={`tx-internal-timing-${index}`}
                    >
                      <option value="">None (optional)</option>
                      {TIMING_REQUIREMENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {TIMING_TYPE_LABELS[type]}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                {event.timingType !== '' && event.timingType !== 'Composite' &&
                  renderTimingFieldInputs(
                    event.timingType,
                    event,
                    (patch) => updateInternalEvent(tx.id, event.id, patch),
                    (field) => `tx-internal-${field}-${index}`,
                  )}
                {event.timingType === 'Composite' && (
                  <div className="visual-subsection">
                    <div className="visual-subsection-head">
                      <h4>
                        <span className="field-label">
                          <span>Composite requirements</span>
                          <HelpTip
                            text={VISUAL_FIELD_HELP['Composite requirements']}
                            label="Composite requirements"
                          />
                        </span>
                      </h4>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={() =>
                          updateInternalEvent(tx.id, event.id, {
                            compositeRequirements: [
                              ...event.compositeRequirements,
                              createVisualSimpleTimingRequirement({
                                referencedEvent:
                                  tx.externalEvents[0]?.name ?? '',
                              }),
                            ],
                          })
                        }
                        data-testid={`tx-internal-add-composite-req-${index}`}
                      >
                        <Icon name="plus" size={13} />
                        Add requirement
                      </button>
                    </div>
                    {event.compositeRequirements.length === 0 && (
                      <p className="field-hint">
                        No nested requirements yet. Add at least one.
                      </p>
                    )}
                    {event.compositeRequirements.map((requirement, reqIndex) => (
                      <div className="visual-subcard" key={requirement.id}>
                        <div className="visual-subcard-head">
                          <strong>Requirement {reqIndex + 1}</strong>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-small"
                            aria-label={`Remove composite requirement ${
                              reqIndex + 1
                            }`}
                            onClick={() =>
                              updateInternalEvent(tx.id, event.id, {
                                compositeRequirements:
                                  event.compositeRequirements.filter(
                                    (item) => item.id !== requirement.id,
                                  ),
                              })
                            }
                            data-testid={`tx-internal-remove-composite-req-${index}-${reqIndex}`}
                          >
                            <Icon name="trash" size={13} />
                          </button>
                        </div>
                        <Field label="Timing requirement">
                          <select
                            value={requirement.type}
                            onChange={(input) =>
                              updateCompositeRequirement(
                                tx.id,
                                event.id,
                                requirement.id,
                                {
                                  type: input.target
                                    .value as SimpleTimingRequirementType,
                                },
                              )
                            }
                            data-testid={`tx-internal-composite-type-${index}-${reqIndex}`}
                          >
                            {SIMPLE_TIMING_REQUIREMENT_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {TIMING_TYPE_LABELS[type]}
                              </option>
                            ))}
                          </select>
                        </Field>
                        {renderTimingFieldInputs(
                          requirement.type,
                          requirement,
                          (patch) =>
                            updateCompositeRequirement(
                              tx.id,
                              event.id,
                              requirement.id,
                              patch,
                            ),
                          (field) =>
                            `tx-internal-composite-${field}-${index}-${reqIndex}`,
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="visual-subsection">
            <div className="visual-subsection-head">
              <h4>Event handlers</h4>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() =>
                  handleTxInsert(
                    tx.id,
                    { kind: 'transaction' },
                    'handler',
                    'after',
                  )
                }
                data-testid="add-handler-button"
              >
                <Icon name="plus" size={13} />
                Add handler
              </button>
            </div>
            {tx.handlers.length === 0 && (
              <p className="field-hint">No event handlers yet.</p>
            )}
            {tx.handlers.map((handler, index) => (
              <div className="visual-subcard" key={handler.id}>
                <div className="visual-subcard-head">
                  <strong>Event handler {index + 1}</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-small"
                    aria-label={`Remove handler ${index + 1}`}
                    onClick={() =>
                      updateTransaction(tx.id, {
                        handlers: tx.handlers.filter((item) => item.id !== handler.id),
                      })
                    }
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
                {renderHandlerFields(tx, handler, index, eventNames)}
              </div>
            ))}
          </div>
        </>
      );
    }

    return (
      <>
        <div className="visual-properties-head">
          <div>
            <p className="eyebrow">Properties</p>
            <h3>{selectedLabel}</h3>
            {selectedTypeLabel && (
              <p className="visual-properties-type" data-testid="prop-element-type">
                {selectedTypeLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-small visual-properties-delete"
            onClick={deleteSelected}
            disabled={readOnly}
            title="Delete selected object"
            aria-label={`Delete ${selectedLabel}`}
            data-testid="prop-delete-button"
          >
            <Icon name="trash" size={21} />
          </button>
        </div>
        <div className="visual-properties-body">
          <fieldset className="visual-properties-fieldset" disabled={readOnly}>
            {body}
          </fieldset>
        </div>
      </>
    );
  };

  /* --------------------------------- pages ------------------------------- */

  const pages = [
    {
      id: 'resources' as const,
      label: 'Resources',
      icon: <Icon name="cpu" size={14} />,
      count:
        model.processors.length + model.networks.length + model.schedulers.length,
      testId: 'visual-tab-resources',
    },
    {
      id: 'servers' as const,
      label: 'Servers',
      icon: <Icon name="fileText" size={14} />,
      count: model.servers.length,
      testId: 'visual-tab-servers',
    },
    {
      id: 'shared' as const,
      label: 'Shared',
      icon: <Icon name="database" size={14} />,
      count: model.sharedResources.length,
      testId: 'visual-tab-shared',
    },
    {
      id: 'operations' as const,
      label: 'Operations',
      icon: <Icon name="code" size={14} />,
      count: model.operations.length,
      testId: 'visual-tab-operations',
    },
    {
      id: 'transactions' as const,
      label: 'Transactions',
      icon: <Icon name="arrowRight" size={14} />,
      count: model.transactions.length,
      testId: 'visual-tab-transactions',
    },
  ];

  const txMenuItems: TxMenuItem[] = [];
  if (txMenu) {
    const { txId, target } = txMenu;
    const tx = model.transactions.find((item) => item.id === txId);
    if (tx) {
      const add = (
        label: string,
        testId: string,
        element: TxElementKind,
        position: TxInsertPosition,
      ) => {
        txMenuItems.push({
          label,
          testId,
          action: () => handleTxInsert(txId, target, element, position),
        });
      };
      const remove = (label: string) => {
        txMenuItems.push({
          label,
          testId: 'tx-menu-delete',
          danger: true,
          separatorBefore: true,
          action: () => handleTxDelete(txId, target),
        });
      };
      if (target.kind === 'transaction') {
        add('Add external event', 'tx-menu-add-external-event', 'external-event', 'after');
        add('Add internal event', 'tx-menu-add-internal-event', 'internal-event', 'after');
        add('Add event handler', 'tx-menu-add-handler', 'handler', 'after');
        remove('Delete transaction');
      } else if (target.kind === 'handler') {
        add('Add event handler after', 'tx-menu-add-handler-after', 'handler', 'after');
        add('Add internal event after', 'tx-menu-add-internal-event-after', 'internal-event', 'after');
        const handler = tx.handlers.find((item) => item.id === target.id);
        if (
          handler &&
          (handler.type === 'Activity' ||
            handler.type === 'System_Timed_Activity')
        ) {
          const operation = findModelItemByName(
            model.operations,
            handler.operation,
          );
          const server = findModelItemByName(model.servers, handler.server);
          txMenuItems.push({
            label: 'Open operation',
            testId: 'tx-menu-open-operation',
            icon: 'arrowRight',
            separatorBefore: true,
            disabled: !operation,
            title: operation
              ? `Open operation ${operation.name} in Operations`
              : 'No matching operation to open',
            action: () => openOperationFromHandler(handler.operation),
          });
          txMenuItems.push({
            label: 'Open server',
            testId: 'tx-menu-open-server',
            icon: 'arrowRight',
            disabled: !server,
            title: server
              ? `Open server ${server.name} in Servers`
              : 'No matching server to open',
            action: () => openServerFromHandler(handler.server),
          });
        }
        remove('Delete event handler');
      } else if (target.kind === 'external-event') {
        add('Add event handler after', 'tx-menu-add-handler-after', 'handler', 'after');
        remove('Delete external event');
      } else {
        add('Add event handler after', 'tx-menu-add-handler-after', 'handler', 'after');
        remove('Delete internal event');
      }
    }
  }

  const hasRegularProcessor = model.processors.some(
    (processor) =>
      (processor.type || 'Regular_Processor') !== 'Fixed_Priority_Processor',
  );
  const canvasMenuItems: TxMenuItem[] = [];
  if (canvasMenu) {
    const addCanvasItem = (
      label: string,
      testId: string,
      action: () => void,
      disabled = false,
      title?: string,
    ) => {
      canvasMenuItems.push({ label, testId, action, disabled, title });
    };
    if (canvasMenu.page === 'resources') {
      addCanvasItem('New Processor', 'canvas-menu-new-processor', addProcessor, readOnly);
      addCanvasItem(
        'New Fixed Priority Network',
        'canvas-menu-new-network',
        addNetwork,
        readOnly,
      );
      addCanvasItem(
        'New Primary Scheduler',
        'canvas-menu-new-scheduler',
        addScheduler,
        readOnly || !hasRegularProcessor,
        model.processors.length === 0
          ? 'Create a processor first'
          : 'Add a primary scheduler hosted by the first processor',
      );
      addCanvasItem(
        'New Secondary Scheduler',
        'canvas-menu-new-secondary-scheduler',
        addSecondaryScheduler,
        readOnly ||
          !model.servers.some(
            (server) =>
              !model.schedulers.some(
                (scheduler) =>
                  scheduler.type?.trim().toLowerCase() ===
                    'secondary_scheduler' &&
                  (scheduler.server ?? '').trim().toLowerCase() ===
                    server.name.trim().toLowerCase(),
              ),
          ),
        model.servers.length === 0
          ? 'Create a scheduling server first'
          : 'Add a secondary scheduler hosted by an available server',
      );
    } else if (canvasMenu.page === 'servers') {
      addCanvasItem(
        'New Scheduling Server',
        'canvas-menu-new-server',
        addServer,
        readOnly || model.schedulers.length === 0,
        model.schedulers.length === 0
          ? 'Create a scheduler first'
          : 'Add a regular scheduling server',
      );
    } else if (canvasMenu.page === 'shared') {
      addCanvasItem(
        'New Shared Resource',
        'canvas-menu-new-shared',
        addSharedResource,
        readOnly,
      );
    } else if (canvasMenu.page === 'operations') {
      addCanvasItem(
        'New Simple Operation',
        'canvas-menu-new-simple-operation',
        () => addOperation('Simple'),
        readOnly,
      );
      addCanvasItem(
        'New Composite Operation',
        'canvas-menu-new-composite-operation',
        () => addOperation('Composite'),
        readOnly,
      );
    } else if (canvasMenu.page === 'transactions') {
      addCanvasItem(
        'New Transaction',
        'canvas-menu-new-transaction',
        addTransaction,
        readOnly,
      );
    }
  }

  const renderVisualEditorToolbar = () => {
    const toolbarActions =
      onCopy || onDownload ? (
        <div className="toolbar-group editor-toolbar-actions">
          {onCopy && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onCopy}
              title="Copy the MAST model text to the clipboard"
              data-testid="copy-mast-button"
            >
              <Icon name="copy" size={14} />
              Copy MAST
            </button>
          )}
          {onDownload && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onDownload}
              title="Download the current MAST model as a .txt file"
              data-testid="download-mast-button"
            >
              <Icon name="download" size={14} />
              Download .txt
            </button>
          )}
        </div>
      ) : null;
    return (
      <div
        className="editor-toolbar visual-editor-toolbar"
        data-testid="visual-editor-toolbar"
      >
        <div className="toolbar-group">
          {readOnly && (
            <span className="editor-hint">Read-only visual preview.</span>
          )}
          {!readOnly && onSave && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={onSave}
              disabled={saving || !dirty}
              title="Save the current visual system"
              data-testid="save-visual-button"
            >
              <Icon name="save" size={16} />
              {saving ? 'Saving…' : 'Save'}
            </button>
          )}
          {!readOnly && onDiscard && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onDiscard}
              disabled={saving || !dirty}
              title="Discard unsaved changes and restore the last saved system"
              data-testid="discard-visual-button"
            >
              <Icon name="x" size={14} />
              Discard unsaved changes
            </button>
          )}
          {!readOnly && dirty && (
            <span className="editor-dirty-label" data-testid="visual-dirty-label">
              Unsaved changes
            </span>
          )}
        </div>
        {toolbarActions}
      </div>
    );
  };

  const renderPropertiesResizer = () => (
    <div
      className={`visual-properties-resizer${
        propertiesResizer.resizing ? ' resizing' : ''
      }`}
      data-testid="visual-properties-resizer"
      {...propertiesResizer.resizerProps}
    />
  );

  const pageForId = page;

  return (
    <div
      className={`visual-editor ${readOnly ? 'visual-readonly' : ''}`}
      data-testid="visual-editor"
    >
      {renderVisualEditorToolbar()}
      {readOnly && (
        <div className="visual-readonly-banner" role="status">
          <Icon name="info" size={14} />
          Visual view is read-only because the text contains constructs not supported by
          the graphical editor. Edit the text in the Text page.
        </div>
      )}
      <div className="visual-notebook">
        <div className="visual-notebook-head">
          <Tabs
            tabs={pages}
            active={page}
            onChange={(next) => {
              setPage(next);
              setSelection(null);
              setTxMenu(null);
              setCanvasMenu(null);
            }}
            ariaLabel="Visual editor notebooks"
            idPrefix="visual-page"
            className="visual-notebook-tabs"
            tabClassName="visual-notebook-tab"
            activeClassName="active"
          />
          <div className="visual-summary-line">
            <span className="visual-summary-chip">
              <Icon name="cpu" size={12} />
              {model.processors.length} processor{model.processors.length === 1 ? '' : 's'}
            </span>
            {model.networks.length > 0 && (
              <span className="visual-summary-chip" data-testid="visual-network-count">
                <Icon name="diagram" size={12} />
                {model.networks.length} network{model.networks.length === 1 ? '' : 's'}
              </span>
            )}
            <span className="visual-summary-chip" data-testid="visual-utilization">
              Utilization <strong className={`utilization-value tone-${utilTone}`}>{Number.isFinite(utilization) ? `${utilization.toFixed(2)} %` : '—'}</strong>
            </span>
          </div>
        </div>

        <div
          className="visual-page"
          id={`visual-page-panel-${pageForId}`}
          role="tabpanel"
          aria-labelledby={`visual-page-tab-${pageForId}`}
          data-testid={`visual-page-${pageForId}`}
        >
          {page === 'resources' && (
            <>
              <div className="visual-page-toolbar">
                <div className="visual-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addProcessor}
                    disabled={readOnly}
                    data-testid="add-processor-button"
                  >
                    <Icon name="plus" size={13} />
                    New Processor
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addNetwork}
                    disabled={readOnly}
                    data-testid="add-network-button"
                  >
                    <Icon name="plus" size={13} />
                    New Network
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addScheduler}
                    disabled={
                      readOnly ||
                      !model.processors.some(
                        (processor) =>
                          (processor.type || 'Regular_Processor') !==
                          'Fixed_Priority_Processor',
                      )
                    }
                    title={
                      model.processors.length === 0
                        ? 'Create a processor first'
                        : 'Add a primary scheduler hosted by the first processor'
                    }
                    data-testid="add-scheduler-button"
                  >
                    <Icon name="plus" size={13} />
                    New Primary Scheduler
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addSecondaryScheduler}
                    disabled={
                      readOnly ||
                      !model.servers.some(
                        (server) =>
                          !model.schedulers.some(
                            (scheduler) =>
                              scheduler.type?.trim().toLowerCase() ===
                                'secondary_scheduler' &&
                              (scheduler.server ?? '')
                                .trim()
                                .toLowerCase() ===
                                server.name.trim().toLowerCase(),
                          ),
                      )
                    }
                    title={
                      model.servers.length === 0
                        ? 'Create a scheduling server first'
                        : 'Add a secondary scheduler hosted by an available server'
                    }
                    data-testid="add-secondary-scheduler-button"
                  >
                    <Icon name="plus" size={13} />
                    New Secondary Scheduler
                  </button>
                </div>
                  <ScreenHelp title="Resources" icon="cpu" testId="visual-help-resources">
                    <p>
                      This screen defines the computing platform of your system:
                      processors (CPUs), their associated schedulers, and
                      fixed-priority networks.
                    </p>
                    <p>
                      Add processors and networks here, then create primary or
                      secondary schedulers and attach them to a processor. A
                      secondary scheduler is hosted by a scheduling server, so
                      create the server first on the Servers screen.
                    </p>
                    <ul>
                      <li>Select a node to edit its properties in the Properties panel.</li>
                      <li>Drag nodes to arrange the diagram, or right-click the canvas for quick actions.</li>
                    </ul>
                  </ScreenHelp>
              </div>
              <div className="visual-page-body" style={propertiesResizer.paneStyle}>
                <div
                  className="visual-canvas-pane"
                  onContextMenu={(event) => handleCanvasContextMenu(event, page)}
                >
                  <VisualCanvasBoard
                    nodes={resourceNodes}
                    links={resourceLinks}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Processing resources and schedulers diagram"
                  />
                </div>
                {renderPropertiesResizer()}
                <aside className="visual-properties" data-testid="visual-properties">
                  {renderInspector()}
                </aside>
              </div>
            </>
          )}

          {page === 'servers' && (
            <>
              <div className="visual-page-toolbar">
                <div className="visual-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addServer}
                    disabled={readOnly || model.schedulers.length === 0}
                    title={
                      model.schedulers.length === 0
                        ? 'Create a scheduler first'
                        : 'Add a regular scheduling server'
                    }
                    data-testid="add-server-button"
                  >
                    <Icon name="plus" size={13} />
                    New Scheduling Server
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => {
                      updateModel((current) => assignRateMonotonicPriorities(current));
                    }}
                    disabled={
                      readOnly ||
                      model.servers.length === 0 ||
                      !model.servers.some((server) => server.policy !== 'edf')
                    }
                    title="Assign priorities by period: shorter period, higher priority number"
                    data-testid="rm-priorities-button"
                  >
                    <Icon name="sparkles" size={13} />
                    RM priorities
                  </button>
                </div>
                  <ScreenHelp title="Servers" icon="fileText" testId="visual-help-servers">
                    <p>
                      This screen defines the scheduling servers (tasks) that
                      run on your schedulers. Servers are grouped inside their
                      scheduler container.
                    </p>
                    <p>
                      Each server sets the scheduling policy and its parameters,
                      such as fixed priority, EDF deadline, polling or sporadic
                      server settings, and preemption behavior.
                    </p>
                    <ul>
                      <li>Select a server to edit its policy and priority in the Properties panel.</li>
                      <li>Use RM priorities to assign rate-monotonic priorities automatically.</li>
                    </ul>
                  </ScreenHelp>
              </div>
              <div className="visual-page-body" style={propertiesResizer.paneStyle}>
                <div
                  className="visual-canvas-pane"
                  onContextMenu={(event) => handleCanvasContextMenu(event, page)}
                >
                  <VisualCanvasBoard
                    nodes={serverNodes}
                    links={serverLinks}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Scheduling servers diagram"
                  />
                </div>
                {renderPropertiesResizer()}
                <aside className="visual-properties" data-testid="visual-properties">
                  {renderInspector()}
                </aside>
              </div>
            </>
          )}

          {page === 'shared' && (
            <>
              <div className="visual-page-toolbar">
                <div className="visual-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addSharedResource}
                    disabled={readOnly}
                    data-testid="add-shared-button"
                  >
                    <Icon name="plus" size={13} />
                    New Shared Resource
                  </button>
                </div>
                  <ScreenHelp title="Shared resources" icon="database" testId="visual-help-shared">
                    <p>
                      This screen defines the shared resources that operations
                      lock and unlock to protect critical sections and access to
                      shared devices.
                    </p>
                    <p>
                      Choose a resource type to model priority inheritance,
                      immediate ceiling, or SRP (Stack Resource Policy)
                      synchronization.
                    </p>
                    <ul>
                      <li>Select a resource to edit its name, type and ceiling or priority settings in Properties.</li>
                      <li>Operations reference shared resources when they lock or unlock them.</li>
                    </ul>
                  </ScreenHelp>
              </div>
              <div className="visual-page-body" style={propertiesResizer.paneStyle}>
                <div
                  className="visual-canvas-pane"
                  onContextMenu={(event) => handleCanvasContextMenu(event, page)}
                >
                  {sharedNodes.length === 0 ? (
                    <div className="visual-empty-canvas" data-testid="visual-empty-shared">
                      <Icon name="database" size={24} />
                      <p>No shared resources yet. Click “New Shared Resource”.</p>
                    </div>
                  ) : (
                    <VisualCanvasBoard
                      nodes={sharedNodes}
                      links={[]}
                      onMoveNode={readOnly ? undefined : updateLayout}
                      ariaLabel="Shared resources diagram"
                    />
                  )}
                </div>
                {renderPropertiesResizer()}
                <aside className="visual-properties" data-testid="visual-properties">
                  {renderInspector()}
                </aside>
              </div>
            </>
          )}

          {page === 'operations' && (
            <>
              <div className="visual-page-toolbar">
                <div className="visual-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => addOperation('Simple')}
                    disabled={readOnly}
                    data-testid="add-simple-operation-button"
                  >
                    <Icon name="plus" size={13} />
                    New Simple Operation
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => addOperation('Composite')}
                    disabled={readOnly}
                    data-testid="add-composite-operation-button"
                  >
                    <Icon name="plus" size={13} />
                    New Composite Operation
                  </button>
                </div>
                  <ScreenHelp title="Operations" icon="code" testId="visual-help-operations">
                    <p>
                      This screen defines the operations performed by event
                      handlers, including their execution times and resource
                      usage.
                    </p>
                    <p>
                      Simple operations have a worst-case execution time and can
                      lock and unlock shared resources. Composite and enclosing
                      operations may reference other operations to build
                      execution hierarchies.
                    </p>
                    <ul>
                      <li>Select an operation to edit its type, timing and shared resources in Properties.</li>
                      <li>Execution times and resource usage are used by the schedulability analysis.</li>
                    </ul>
                  </ScreenHelp>
              </div>
              <div className="visual-page-body" style={propertiesResizer.paneStyle}>
                <div
                  className="visual-canvas-pane"
                  onContextMenu={(event) => handleCanvasContextMenu(event, page)}
                >
                  <VisualCanvasBoard
                    nodes={operationNodes}
                    links={operationLinks}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Operations diagram"
                  />
                </div>
                {renderPropertiesResizer()}
                <aside className="visual-properties" data-testid="visual-properties">
                  {renderInspector()}
                </aside>
              </div>
            </>
          )}

          {page === 'transactions' && (
            <>
              <div className="visual-page-toolbar">
                <div className="visual-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addTransaction}
                    disabled={readOnly}
                    data-testid="add-transaction-button"
                  >
                    <Icon name="plus" size={13} />
                    New Transaction
                  </button>
                </div>
                  <ScreenHelp title="Transactions" icon="arrowRight" testId="visual-help-transactions">
                    <p>
                      This screen models the transactions (tasks) of your
                      system: their external and internal events, event
                      handlers, and the operations and servers they use.
                    </p>
                    <p>
                      Each event handler is shown as a box, and events are
                      clickable arrows between handlers. Use the canvas
                      context menu to add events or handlers and connect them.
                    </p>
                    <ul>
                      <li>Select any event, handler or transaction to edit its timing, operation and server in Properties.</li>
                      <li>Handlers connect the task timing model to the operations and servers that execute it.</li>
                    </ul>
                  </ScreenHelp>
              </div>
              <div className="visual-page-body" style={propertiesResizer.paneStyle}>
                <div
                  className="visual-canvas-pane"
                  onContextMenu={(event) => handleCanvasContextMenu(event, page)}
                >
                  <VisualCanvasBoard
                    nodes={transactionNodes}
                    links={[]}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Transactions diagram"
                  />
                </div>
                {renderPropertiesResizer()}
                <aside className="visual-properties" data-testid="visual-properties">
                  {renderInspector()}
                </aside>
              </div>
            </>
          )}
        </div>
        {pages
          .filter((item) => item.id !== pageForId)
          .map((item) => (
            <div
              key={item.id}
              id={`visual-page-panel-${item.id}`}
              role="tabpanel"
              aria-labelledby={`visual-page-tab-${item.id}`}
              hidden
            />
          ))}
      </div>

      {txMenu && txMenuItems.length > 0 && (
        <div
          className="tx-context-menu"
          role="menu"
          aria-label="Transaction actions"
          data-testid="tx-context-menu"
          style={{ left: txMenu.x, top: txMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {txMenuItems.map((item, index) => (
            <Fragment key={`${item.testId}:${index}`}>
              {item.separatorBefore && (
                <div className="tx-context-menu-separator" role="separator" />
              )}
              <button
                type="button"
                role="menuitem"
                className={`tx-context-menu-item ${item.danger ? 'danger' : ''}`}
                data-testid={item.testId}
                onClick={() => {
                  setTxMenu(null);
                  item.action();
                }}
              >
                <Icon
                  name={item.danger ? 'trash' : item.icon ?? 'plus'}
                  size={12}
                />
                {item.label}
              </button>
            </Fragment>
          ))}
        </div>
      )}

      {canvasMenu && canvasMenuItems.length > 0 && (
        <div
          className="tx-context-menu"
          role="menu"
          aria-label="Canvas actions"
          data-testid="canvas-context-menu"
          style={{ left: canvasMenu.x, top: canvasMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {canvasMenuItems.map((item) => (
            <button
              key={item.testId}
              type="button"
              role="menuitem"
              className="tx-context-menu-item"
              data-testid={item.testId}
              disabled={item.disabled}
              title={item.title}
              onClick={() => {
                if (item.disabled) return;
                setCanvasMenu(null);
                item.action();
              }}
            >
              <Icon name="plus" size={12} />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
