import { Fragment, useEffect, useState, type ReactNode } from 'react';
import {
  assignRateMonotonicPriorities,
  VISUAL_EVENT_HANDLER_TYPES,
  createVisualEventHandler,
  createVisualExternalEvent,
  createVisualInternalEvent,
  createVisualOperation,
  createVisualProcessor,
  createVisualScheduler,
  createVisualServer,
  createVisualSharedResource,
  createVisualTransaction,
  findServerDeadline,
  type DeliveryPolicy,
  type ExternalEventType,
  type RequestPolicy,
  type ServerPolicy,
  type SharedResourceType,
  type SchedulerPolicy,
  type TimingRequirementType,
  type VisualEventHandler,
  type VisualEventHandlerType,
  type VisualExternalEvent,
  type VisualInternalEvent,
  type VisualModel,
  type VisualOperation,
  type VisualProcessor,
  type VisualScheduler,
  type VisualServer,
  type VisualSharedResource,
  type VisualTransaction,
  type VisualValidation,
} from '../lib/mastModel';
import type { VisualFocusTarget } from '../lib/workbench';
import { Icon } from './Icon';
import { Tabs } from './Tabs';
import {
  VisualCanvasBoard,
  type CanvasLink,
  type CanvasNode,
} from './VisualCanvasBoard';

interface VisualEditorProps {
  model: VisualModel;
  onChange: (model: VisualModel) => void;
  previewText: string;
  validation: VisualValidation;
  onDownload: () => void;
  onCopy: () => void;
  readOnly?: boolean;
  previewTitle?: string;
  page?: VisualPage;
  onPageChange?: (page: VisualPage) => void;
  focusSelection?: (VisualFocusTarget & { token: number }) | null;
}

export type VisualPage =
  | 'resources'
  | 'servers'
  | 'shared'
  | 'operations'
  | 'transactions';
type SelectionKind =
  | 'processor'
  | 'scheduler'
  | 'server'
  | 'shared'
  | 'operation'
  | 'transaction'
  | 'transaction-event'
  | 'transaction-handler';

interface Selection {
  kind: SelectionKind;
  id: string;
  /** Transaction that owns an event when kind is 'transaction-event'. */
  transactionId?: string;
  eventSource?: 'external' | 'internal';
}

const NODE_W = 184;
const NODE_H = 74;
const CONTEXT_W = 164;
const CONTEXT_H = 62;
const TX_W = 330;
const TX_EVENT_W = 98;
const TX_ACTIVITY_W = 142;
const TX_FLOW_GAP = 4;
const TX_FLOW_PAD = 8;
const TX_HEADER_H = 27;
const TX_ROW_H = 50;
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

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field visual-field">
      <span>{label}</span>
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

interface TxFlowStep {
  handler: VisualEventHandler;
  output: TxEventRef | null;
}

interface TxFlowChain {
  key: string;
  entry: TxEventRef | null;
  steps: TxFlowStep[];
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

function handlerBoxContent(handler: VisualEventHandler): {
  title: string;
  subtitle: string;
  badge?: string;
} {
  if (handler.type === 'Activity' || handler.type === 'System_Timed_Activity') {
    return {
      title: handler.operation || '(no operation)',
      subtitle: handler.server || '(no server)',
      badge: handler.type === 'System_Timed_Activity' ? 'system timed' : undefined,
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

function buildTransactionFlows(tx: VisualTransaction): TxFlowChain[] {
  const flows: TxFlowChain[] = [];
  const usedHandlers = new Set<string>();
  const shownEvents = new Set<string>();
  const handlersByInput = new Map<string, VisualEventHandler[]>();
  for (const handler of tx.handlers) {
    for (const inputName of handlerInputNames(handler)) {
      const key = inputName.trim().toLowerCase();
      const list = handlersByInput.get(key) ?? [];
      if (!list.some((item) => item.id === handler.id)) list.push(handler);
      handlersByInput.set(key, list);
    }
  }
  const markRef = (ref: TxEventRef | null) => {
    if (ref && ref.source !== 'unknown') {
      shownEvents.add(`${ref.source}:${ref.id}`);
    }
  };
  const pushChain = (entry: TxEventRef | null, steps: TxFlowStep[]) => {
    flows.push({
      key: `flow:${flows.length}:${entry ? `${entry.source}:${entry.id}` : 'none'}:${
        steps.map((step) => step.handler.id).join('>') || 'empty'
      }`,
      entry,
      steps,
    });
  };
  const walk = (
    entry: TxEventRef | null,
    handler: VisualEventHandler,
    prefixSteps: TxFlowStep[],
    pathSeen: Set<string>,
  ) => {
    if (pathSeen.has(handler.id)) {
      if (prefixSteps.length > 0) pushChain(entry, prefixSteps);
      return;
    }
    usedHandlers.add(handler.id);
    markRef(entry);
    const nextSeen = new Set(pathSeen);
    nextSeen.add(handler.id);
    const outputNames = handlerOutputNames(handler);
    if (outputNames.length === 0) {
      pushChain(entry, [...prefixSteps, { handler, output: null }]);
      return;
    }
    for (const outputName of outputNames) {
      const output = txEventRef(tx, outputName);
      markRef(output);
      const steps = [...prefixSteps, { handler, output }];
      const nextCandidates =
        output && output.source !== 'unknown'
          ? (handlersByInput.get(output.name.trim().toLowerCase()) ?? []).filter(
              (candidate) => !nextSeen.has(candidate.id),
            )
          : [];
      if (nextCandidates.length === 0) {
        pushChain(entry, steps);
      } else {
        for (const next of nextCandidates) {
          walk(entry, next, steps, nextSeen);
        }
      }
    }
  };

  for (const external of tx.externalEvents) {
    const entry: TxEventRef = {
      source: 'external',
      id: external.id,
      name: external.name,
      external,
    };
    const candidates = handlersByInput.get(external.name.trim().toLowerCase()) ?? [];
    if (candidates.length === 0) {
      markRef(entry);
      flows.push({
        key: `external:${external.id}:empty`,
        entry,
        steps: [],
      });
    } else {
      for (const handler of candidates) {
        walk(entry, handler, [], new Set());
      }
    }
  }

  for (const handler of tx.handlers) {
    if (usedHandlers.has(handler.id)) continue;
    const firstInput = handlerInputNames(handler)[0] ?? '';
    const entry = txEventRef(tx, firstInput);
    if (entry) markRef(entry);
    walk(entry, handler, [], new Set());
  }

  for (const internal of tx.internalEvents) {
    const eventKey = `internal:${internal.id}`;
    if (shownEvents.has(eventKey)) continue;
    const entry: TxEventRef = {
      source: 'internal',
      id: internal.id,
      name: internal.name,
      internal,
    };
    markRef(entry);
    flows.push({ key: `${eventKey}:dangling`, entry, steps: [] });
  }
  return flows;
}

function transactionFlowWidth(chain: TxFlowChain): number {
  let items = 0;
  let width = TX_FLOW_PAD * 2;
  if (chain.entry) {
    items += 1;
    width += TX_EVENT_W;
  }
  for (const step of chain.steps) {
    items += 1;
    width += TX_ACTIVITY_W;
    if (step.output) {
      items += 1;
      width += TX_EVENT_W;
    }
  }
  if (items > 1) width += (items - 1) * TX_FLOW_GAP;
  return width;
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
  return `Bursty · ${event.avgInterarrival || '—'}`;
}

function formatTimingType(timingType: string): string {
  return timingType.replace(/_/g, ' ');
}

function internalEventSummary(event: VisualInternalEvent): string {
  if (!event.timingType) return 'No timing req.';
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
  danger?: boolean;
  separatorBefore?: boolean;
  action: () => void;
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
            internal.referencedEvent === event.name
              ? { ...internal, referencedEvent: '' }
              : internal,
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
          .map((internal) =>
            internal.referencedEvent === event.name
              ? { ...internal, referencedEvent: '' }
              : internal,
          ),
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
  previewText,
  validation,
  onDownload,
  onCopy,
  readOnly = false,
  previewTitle = 'Generated MAST model',
  page: controlledPage,
  onPageChange,
  focusSelection = null,
}: VisualEditorProps) {
  const [internalPage, setInternalPage] = useState<VisualPage>('resources');
  const page = controlledPage ?? internalPage;
  const setPage = (next: VisualPage) => {
    if (controlledPage === undefined) setInternalPage(next);
    onPageChange?.(next);
  };
  const [selection, setSelection] = useState<Selection | null>(null);
  const [txMenu, setTxMenu] = useState<TxContextMenuState | null>(null);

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
    if (!txMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.tx-context-menu')) return;
      setTxMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTxMenu(null);
    };
    const close = () => setTxMenu(null);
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
  }, [txMenu]);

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
    setTxMenu({
      x: Math.max(6, Math.min(x, maxX)),
      y: Math.max(6, Math.min(y, maxY)),
      txId,
      target,
    });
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
      if (kind === 'scheduler') {
        return { ...current, schedulers: current.schedulers.filter((item) => item.id !== id) };
      }
      if (kind === 'server') {
        return { ...current, servers: current.servers.filter((item) => item.id !== id) };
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
                  event.referencedEvent === oldName
                    ? { ...event, referencedEvent: newName }
                    : event,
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
            if (oldName !== newName && item.id !== eventId && item.referencedEvent === oldName) {
              next = { ...next, referencedEvent: newName };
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
  model.processors.forEach((processor, index) => {
    const key = `resources:processor:${processor.id}`;
    const pos = positionOf(model, key, 28, 28 + index * 112);
    resourceNodes.push({
      key,
      kind: 'processor',
      name: processor.name,
      title: processor.name,
      subtitle: processor.type || 'Regular_Processor',
      meta: [`Speed ×${processor.speedFactor}`],
      icon: 'cpu',
      accent: 'blue',
      width: NODE_W,
      height: NODE_H,
      ...pos,
      selected: isSelected('processor', processor.id),
      testId: `visual-node-processor-${processor.name}`,
      onSelect: () => select('processor', processor.id),
    });
  });
  model.schedulers.forEach((scheduler, index) => {
    const key = `resources:scheduler:${scheduler.id}`;
    const pos = positionOf(model, key, 344, 28 + index * 122);
    resourceNodes.push({
      key,
      kind: 'scheduler',
      name: scheduler.name,
      title: scheduler.name,
      subtitle: `${scheduler.type || 'Primary_Scheduler'}${scheduler.implicit ? ' (implicit)' : ''}`,
      meta: [
        scheduler.policy === 'edf' ? 'EDF' : 'Fixed_Priority',
        `host ${scheduler.hostProcessor}`,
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
    const host = model.processors.find(
      (processor) => processor.name === scheduler.hostProcessor,
    );
    if (host) {
      resourceLinks.push({
        key: `link:${host.id}:${scheduler.id}`,
        from: `resources:processor:${host.id}`,
        to: key,
        label: 'host',
      });
    }
  });

  const serverNodes: CanvasNode[] = [];
  const serverLinks: CanvasLink[] = [];
  model.schedulers.forEach((scheduler, index) => {
    const key = `servers:scheduler:${scheduler.id}`;
    const pos = positionOf(model, key, 22, 26 + index * 104);
    serverNodes.push({
      key,
      kind: 'context-scheduler',
      name: scheduler.name,
      title: scheduler.name,
      subtitle: scheduler.policy === 'edf' ? 'EDF scheduler' : 'Fixed priority',
      icon: 'sliders',
      accent: 'violet',
      width: CONTEXT_W,
      height: CONTEXT_H,
      ...pos,
      selectable: false,
      draggable: false,
    });
  });
  model.servers.forEach((server, index) => {
    const key = `servers:server:${server.id}`;
    const pos = positionOf(model, key, 304, 22 + index * 94);
    const policyLabel =
      server.policy === 'edf'
        ? `EDF${server.deadline ? ` D=${server.deadline}` : ''}`
        : server.policy === 'non_preemptible_fp'
          ? `Non-preemptible FP P=${server.priority}`
          : server.policy === 'interrupt_fp'
            ? `Interrupt FP P=${server.priority}`
            : server.policy === 'polling'
              ? `Polling P=${server.priority}`
              : server.policy === 'sporadic_server'
                ? `Sporadic server P=${server.normalPriority ?? server.priority}`
                : `Fixed priority P=${server.priority}`;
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
    const scheduler = model.schedulers.find((item) => item.name === server.scheduler);
    if (scheduler) {
      serverLinks.push({
        key: `link:${scheduler.id}:${server.id}`,
        from: `servers:scheduler:${scheduler.id}`,
        to: key,
      });
    }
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
  const operationEnclosingParents = new Map<string, string[]>();
  for (const operation of model.operations) {
    if (operation.type !== 'Enclosing') continue;
    for (const memberName of operation.compositeOperations) {
      const target = operationLookup.get(memberName.trim().toLowerCase());
      if (!target || target.id === operation.id) continue;
      const parents = operationEnclosingParents.get(target.id) ?? [];
      parents.push(operation.id);
      operationEnclosingParents.set(target.id, parents);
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
    (operation) => !(operationEnclosingParents.get(operation.id)?.length),
  );
  const operationBoxSize = (operation: VisualOperation) => {
    if (operation.type !== 'Enclosing') {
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
    if (operation.type === 'Enclosing') {
      const members = operationMembers(operation);
      const cols = Math.max(1, Math.min(3, members.length));
      return {
        key,
        kind: 'operation',
        name: operation.name,
        title: operation.name,
        subtitle: 'Enclosing operation',
        icon: 'code',
        accent: 'violet',
        className: 'visual-node-op-enclosure',
        width: size.width,
        height: size.height,
        ...pos,
        selected: isSelected('operation', operation.id),
        testId: `visual-node-operation-${operation.name}`,
        onSelect: () => select('operation', operation.id),
        customBody: (
          <div className="op-enclosure-body">
            <div className="op-enclosure-summary">
              <span>Enclosing operation</span>
              <span>C={operation.worstExecution}</span>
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
              ...(operation.sharedResources.length > 0
                ? [`locks ${operation.sharedResources.length}`]
                : []),
            ]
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
  ) => {
    if (ref.source === 'unknown') {
      return (
        <span
          className="tx-event-unknown"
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
    const flows = buildTransactionFlows(transaction);
    const width = Math.max(
      TX_W,
      ...flows.map((chain) => transactionFlowWidth(chain)),
    );
    const height = transactionFlowHeight(flows.length);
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
        >
          {flows.length === 0 ? (
            <p className="tx-flow-empty">
              Empty transaction. Right-click here to add events or event
              handlers.
            </p>
          ) : (
            flows.map((chain) => (
              <div className="tx-flow-row" key={chain.key}>
                {chain.entry && renderTransactionEventArrow(transaction, chain.entry)}
                {chain.steps.map((step, stepIndex) => {
                  const activitySelected =
                    selection?.kind === 'transaction-handler' &&
                    selection.transactionId === transaction.id &&
                    selection.id === step.handler.id;
                  const box = handlerBoxContent(step.handler);
                  return (
                    <Fragment key={`${step.handler.id}:${step.output?.id ?? 'none'}`}>
                      <button
                        type="button"
                        className={`tx-activity-box ${
                          activitySelected ? 'selected' : ''
                        }`}
                        data-testid={`tx-activity-${transaction.name}-${stepIndex}`}
                        data-handler-type={step.handler.type}
                        title={`${step.handler.type}: ${box.subtitle} (right-click for actions)`}
                        onClick={(domEvent) => {
                          domEvent.stopPropagation();
                          select('transaction-handler', step.handler.id, {
                            transactionId: transaction.id,
                          });
                        }}
                        onContextMenu={(domEvent) => {
                          domEvent.preventDefault();
                          domEvent.stopPropagation();
                          select('transaction-handler', step.handler.id, {
                            transactionId: transaction.id,
                          });
                          openTxContextMenu(
                            domEvent.clientX,
                            domEvent.clientY,
                            transaction.id,
                            { kind: 'handler', id: step.handler.id },
                          );
                        }}
                      >
                        <span className="tx-activity-title">{box.title}</span>
                        <span className="tx-activity-server">{box.subtitle}</span>
                        {box.badge && (
                          <span className="tx-activity-badge">{box.badge}</span>
                        )}
                      </button>
                      {step.output &&
                        renderTransactionEventArrow(transaction, step.output)}
                    </Fragment>
                  );
                })}
                {chain.entry && chain.steps.length === 0 && (
                  <span className="tx-flow-empty-inline">no activity</span>
                )}
              </div>
            ))
          )}
        </div>
      ),
    };
  });

  const selectedProcessor =
    selection?.kind === 'processor'
      ? model.processors.find((item) => item.id === selection.id)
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
      selectedScheduler?.name ??
      selectedServer?.name ??
      selectedShared?.name ??
      selectedOperation?.name ??
        selectedTransaction?.name ??
        '';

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
      if (int.timingType) {
        eventDataRows.push(
          ['Deadline', int.deadline],
          ['Referenced event', int.referencedEvent || '(none)'],
        );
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
          <span className="visual-group-label">{label}</span>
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

  const renderTxInsertActions = (tx: VisualTransaction, target: TxTarget) => (
    <div className="visual-subsection">
      <div className="visual-subsection-head">
        <h4>Add after selected</h4>
      </div>
      <div className="tx-insert-actions">
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => handleTxInsert(tx.id, target, 'external-event', 'after')}
          data-testid="add-external-event-button"
        >
          <Icon name="plus" size={13} />
          Add external event
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => handleTxInsert(tx.id, target, 'internal-event', 'after')}
          data-testid="add-internal-event-button"
        >
          <Icon name="plus" size={13} />
          Add internal event
        </button>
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
        New elements are inserted after the selected element.
      </p>
    </div>
  );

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
            {eventDataRows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value.trim() !== '' ? value : '—'}</dd>
              </div>
            ))}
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
        </>
      );
    } else if (selectedScheduler) {
      const isEdf = selectedScheduler.policy === 'edf';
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
                model.schedulers.map((item) => item.name),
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
              <strong>SRP synchronization parameters</strong>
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
      const showsExecution = opType !== 'Composite';
      const showsMembers = opType !== 'Simple';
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
            </select>
          </Field>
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
            <div className="visual-checkbox-group">
              <span className="visual-group-label">Shared resources used</span>
              {model.sharedResources.length === 0 ? (
                <p className="field-hint">No shared resources defined yet.</p>
              ) : (
                model.sharedResources.map((resource) => (
                  <label className="option-row" key={resource.id}>
                    <input
                      type="checkbox"
                      checked={selectedOperation.sharedResources.includes(
                        resource.name,
                      )}
                      onChange={(event) => {
                        const next = event.target.checked
                          ? [...selectedOperation.sharedResources, resource.name]
                          : selectedOperation.sharedResources.filter(
                              (name) => name !== resource.name,
                            );
                        updateOperation(selectedOperation.id, {
                          sharedResources: next,
                        });
                      }}
                    />
                    <span>
                      <strong>{resource.name}</strong>
                      <small>{resource.type}</small>
                    </span>
                  </label>
                ))
              )}
            </div>
          )}
          {showsMembers && (
            <div className="visual-checkbox-group">
              <span className="visual-group-label">Member operations</span>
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
                          internal.referencedEvent === event.name
                            ? { ...internal, referencedEvent: '' }
                            : internal,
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
                        internalEvents: tx.internalEvents.filter(
                          (item) => item.id !== event.id,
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
                      <option value="Hard_Global_Deadline">Hard Global Deadline</option>
                      <option value="Soft_Global_Deadline">Soft Global Deadline</option>
                      <option value="Hard_Local_Deadline">Hard Local Deadline</option>
                      <option value="Soft_Local_Deadline">Soft Local Deadline</option>
                    </select>
                  </Field>
                </div>
                {event.timingType !== '' && (
                <div className="visual-field-grid">
                  <Field label="Deadline">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={event.deadline}
                      onChange={(input) =>
                        updateInternalEvent(tx.id, event.id, {
                          deadline: input.target.value,
                        })
                      }
                      data-testid={`tx-internal-deadline-${index}`}
                    />
                  </Field>
                  <Field label="Referenced event">
                    <select
                      value={event.referencedEvent}
                      onChange={(input) =>
                        updateInternalEvent(tx.id, event.id, {
                          referencedEvent: input.target.value,
                        })
                      }
                      data-testid={`tx-internal-referenced-${index}`}
                    >
                      <option value="">(none)</option>
                      {withCurrent(eventNames, event.referencedEvent)
                        .filter(Boolean)
                        .map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                    </select>
                  </Field>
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
            <p className="eyebrow">
              {selectedTransactionEvent
                ? selectedTransactionEvent.source === 'external'
                  ? 'External event'
                  : 'Internal event'
                : selectedTransactionHandler
                  ? 'Event handler'
                  : 'Properties'}
            </p>
            <h3>{selectedLabel}</h3>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-small"
            onClick={deleteSelected}
            disabled={readOnly}
            title="Delete selected object"
            aria-label={`Delete ${selectedLabel}`}
            data-testid="prop-delete-button"
          >
            <Icon name="trash" size={14} />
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
      count: model.processors.length + model.schedulers.length,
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
        remove('Delete event handler');
      } else if (target.kind === 'external-event') {
        add('Add external event after', 'tx-menu-add-external-event-after', 'external-event', 'after');
        add('Add internal event after', 'tx-menu-add-internal-event-after', 'internal-event', 'after');
        add('Add event handler after', 'tx-menu-add-handler-after', 'handler', 'after');
        remove('Delete external event');
      } else {
        add('Add internal event after', 'tx-menu-add-internal-event-after', 'internal-event', 'after');
        add('Add event handler after', 'tx-menu-add-handler-after', 'handler', 'after');
        remove('Delete internal event');
      }
    }
  }

  const pageForId = page;

  return (
    <div
      className={`visual-editor ${readOnly ? 'visual-readonly' : ''}`}
      data-testid="visual-editor"
    >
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
                </div>
                <span className="visual-toolbar-hint">
                  Click to select · drag to arrange · right-click to select
                </span>
              </div>
              <div className="visual-page-body">
                <div className="visual-canvas-pane">
                  <VisualCanvasBoard
                    nodes={resourceNodes}
                    links={resourceLinks}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Processing resources and schedulers diagram"
                  />
                </div>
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
                <span className="visual-toolbar-hint">
                  Servers are attached to schedulers; edit policy and priority in Properties
                </span>
              </div>
              <div className="visual-page-body">
                <div className="visual-canvas-pane">
                  <VisualCanvasBoard
                    nodes={serverNodes}
                    links={serverLinks}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Scheduling servers diagram"
                  />
                </div>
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
                <span className="visual-toolbar-hint">
                  Priority inheritance, immediate ceiling, and SRP resources
                </span>
              </div>
              <div className="visual-page-body">
                <div className="visual-canvas-pane">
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
                <span className="visual-toolbar-hint">
                  Simple operations have execution times; composite and enclosing operations may reference other operations
                </span>
              </div>
              <div className="visual-page-body">
                <div className="visual-canvas-pane">
                  <VisualCanvasBoard
                    nodes={operationNodes}
                    links={operationLinks}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Operations diagram"
                  />
                </div>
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
                <span className="visual-toolbar-hint">
                  Each event handler is a box; events are clickable arrows between them
                </span>
              </div>
              <div className="visual-page-body">
                <div className="visual-canvas-pane">
                  <VisualCanvasBoard
                    nodes={transactionNodes}
                    links={[]}
                    onMoveNode={readOnly ? undefined : updateLayout}
                    ariaLabel="Transactions diagram"
                  />
                </div>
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

      <div className="visual-footer">
        <div className="visual-footer-bar">
          <div className="visual-footer-actions" />
          <div className="visual-footer-actions">
            <button type="button" className="btn btn-ghost btn-small" onClick={onCopy}>
              <Icon name="copy" size={14} />
              Copy MAST
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={onDownload}>
              <Icon name="download" size={14} />
              Download .txt
            </button>
          </div>
        </div>

        <details className="visual-generated-details" data-testid="visual-generated-details">
          <summary>
            <Icon name="code" size={14} />
            {previewTitle} ({previewText.split('\n').length} lines)
          </summary>
          <pre className="code-preview" data-testid="visual-preview">
            {previewText}
          </pre>
        </details>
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
                <Icon name={item.danger ? 'trash' : 'plus'} size={12} />
                {item.label}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
