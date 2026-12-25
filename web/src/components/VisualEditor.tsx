import { useState, type ReactNode } from 'react';
import {
  assignRateMonotonicPriorities,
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
  type ExternalEventType,
  type ServerPolicy,
  type SharedResourceType,
  type SchedulerPolicy,
  type TimingRequirementType,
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
import { Icon } from './Icon';
import { Tabs } from './Tabs';
import {
  VisualCanvasBoard,
  type CanvasLink,
  type CanvasNode,
} from './VisualCanvasBoard';

export interface VisualParseState {
  ok: boolean;
  message: string;
}

interface VisualEditorProps {
  model: VisualModel;
  onChange: (model: VisualModel) => void;
  previewText: string;
  validation: VisualValidation;
  parseState: VisualParseState | null;
  running: boolean;
  onConvertToText: () => void;
  onDownload: () => void;
  onCopy: () => void;
  onValidate: () => void;
}

type VisualPage = 'resources' | 'servers' | 'shared' | 'operations' | 'transactions';
type SelectionKind =
  | 'processor'
  | 'scheduler'
  | 'server'
  | 'shared'
  | 'operation'
  | 'transaction';

interface Selection {
  kind: SelectionKind;
  id: string;
}

const NODE_W = 184;
const NODE_H = 74;
const CONTEXT_W = 164;
const CONTEXT_H = 62;
const TX_W = 330;
const TX_H = 126;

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

function transactionSummary(tx: VisualTransaction): {
  externals: string[];
  internals: string[];
  handlers: string[];
} {
  return {
    externals: tx.externalEvents.map(
      (event) =>
        `${event.name} (${event.type}${event.type === 'Periodic' ? `, T=${event.period}` : ''})`,
    ),
    internals: tx.internalEvents.map(
      (event) => `${event.name} (D=${event.deadline})`,
    ),
    handlers: tx.handlers.map(
      (handler) => `${handler.operation || '?'} @ ${handler.server || '?'}`,
    ),
  };
}

export function VisualEditor({
  model,
  onChange,
  previewText,
  validation,
  parseState,
  running,
  onConvertToText,
  onDownload,
  onCopy,
  onValidate,
}: VisualEditorProps) {
  const [page, setPage] = useState<VisualPage>('resources');
  const [selection, setSelection] = useState<Selection | null>(null);

  const utilization = validation.utilization;
  const utilTone =
    utilization > 100 ? 'danger' : utilization > 80 ? 'warning' : 'ok';

  const updateModel = (updater: (current: VisualModel) => VisualModel) => {
    onChange(updater(model));
  };

  const updateLayout = (key: string, x: number, y: number) => {
    updateModel((current) => ({
      ...current,
      layout: { ...(current.layout ?? {}), [key]: { x: Math.round(x), y: Math.round(y) } },
    }));
  };

  const select = (kind: SelectionKind, id: string) => {
    setSelection({ kind, id });
  };

  const isSelected = (kind: SelectionKind, id: string) =>
    selection?.kind === kind && selection.id === id;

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
    if (model.processors.length === 0) return;
    const host = model.processors[0];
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
    const external = createVisualExternalEvent(`e_${name}`, {
      period: '100.00',
    });
    const internal = createVisualInternalEvent(`o_${name}`, {
      deadline: '100.00',
      referencedEvent: external.name,
    });
    const handler = createVisualEventHandler({
      inputEvent: external.name,
      outputEvent: internal.name,
      operation: model.operations[0]?.name ?? '',
      server: model.servers[0]?.name ?? '',
    });
    const transaction = createVisualTransaction(name, {
      externalEvents: [external],
      internalEvents: [internal],
      handlers: [handler],
    });
    updateModel((current) => ({
      ...current,
      transactions: [...current.transactions, transaction],
    }));
    select('transaction', transaction.id);
  };

  const deleteSelected = () => {
    if (!selection) return;
    const { kind, id } = selection;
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
      return {
        ...current,
        transactions: current.transactions.filter((item) => item.id !== id),
      };
    });
    setSelection(null);
  };

  /* ------------------------------ rename helpers ------------------------- */

  const updateProcessor = (id: string, patch: Partial<VisualProcessor>) => {
    const current = model.processors.find((item) => item.id === id);
    if (!current) return;
    const oldName = current.name;
    const newName = patch.name !== undefined ? patch.name : oldName;
    updateModel((state) => ({
      ...state,
      processors: state.processors.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
      schedulers: state.schedulers.map((scheduler) =>
        oldName !== newName && scheduler.hostProcessor === oldName
          ? { ...scheduler, hostProcessor: newName }
          : scheduler,
      ),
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
      subtitle: 'Regular_Processor',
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
      subtitle: 'Primary_Scheduler',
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
    serverNodes.push({
      key,
      kind: 'server',
      name: server.name,
      title: server.name,
      subtitle: 'Scheduling_Server · Regular',
      meta: [
        server.policy === 'edf'
          ? `EDF D=${server.deadline}`
          : `${server.policy === 'non_preemptible_fp' ? 'Non-preemptible FP' : 'Fixed priority'} P=${server.priority}`,
        server.preassigned ? 'Preassigned YES' : 'MAST assigns',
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

  const operationNodes: CanvasNode[] = model.operations.map((operation, index) => {
    const key = `operations:operation:${operation.id}`;
    const pos = positionOf(
      model,
      key,
      26 + (index % 2) * 258,
      24 + Math.floor(index / 2) * 102,
    );
    return {
      key,
      kind: 'operation',
      name: operation.name,
      title: operation.name,
      subtitle: operation.type === 'Simple' ? 'Simple operation' : 'Composite operation',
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
      width: NODE_W + 12,
      height: NODE_H + 2,
      ...pos,
      selected: isSelected('operation', operation.id),
      testId: `visual-node-operation-${operation.name}`,
      onSelect: () => select('operation', operation.id),
    };
  });
  const operationLinks: CanvasLink[] = [];
  for (const operation of model.operations) {
    if (operation.type !== 'Composite') continue;
    for (const member of operation.compositeOperations) {
      const target = model.operations.find((item) => item.name === member);
      if (!target || target.id === operation.id) continue;
      operationLinks.push({
        key: `link:${operation.id}:${target.id}`,
        from: `operations:operation:${operation.id}`,
        to: `operations:operation:${target.id}`,
        dashed: true,
        label: 'uses',
      });
    }
  }

  const transactionNodes: CanvasNode[] = model.transactions.map((transaction, index) => {
    const key = `transactions:transaction:${transaction.id}`;
    const pos = positionOf(
      model,
      key,
      24 + (index % 2) * 354,
      24 + Math.floor(index / 2) * 156,
    );
    const summary = transactionSummary(transaction);
    return {
      key,
      kind: 'transaction',
      name: transaction.name,
      title: transaction.name,
      subtitle: 'Regular transaction',
      icon: 'arrowRight',
      accent: 'blue',
      width: TX_W,
      height: TX_H,
      ...pos,
      selected: isSelected('transaction', transaction.id),
      testId: `visual-node-transaction-${transaction.name}`,
      onSelect: () => select('transaction', transaction.id),
      customBody: (
        <div className="tx-node-flow">
          <div className="tx-node-box tx-node-external">
            <span className="tx-node-label">Events</span>
            <span className="tx-node-value">
              {summary.externals.length > 0 ? summary.externals.join(', ') : '—'}
            </span>
          </div>
          <div className="tx-node-connector" aria-hidden="true">
            <span>→</span>
          </div>
          <div className="tx-node-box tx-node-handler">
            <span className="tx-node-label">Activity</span>
            <span className="tx-node-value">
              {summary.handlers.length > 0 ? summary.handlers.join(', ') : '—'}
            </span>
          </div>
          <div className="tx-node-connector" aria-hidden="true">
            <span>→</span>
          </div>
          <div className="tx-node-box tx-node-internal">
            <span className="tx-node-label">Deadline</span>
            <span className="tx-node-value">
              {summary.internals.length > 0 ? summary.internals.join(', ') : '—'}
            </span>
          </div>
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

  const selectedLabel =
    selectedProcessor?.name ??
    selectedScheduler?.name ??
    selectedServer?.name ??
    selectedShared?.name ??
    selectedOperation?.name ??
    selectedTransaction?.name ??
    '';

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
    if (selectedProcessor) {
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
            <input type="text" value="Regular_Processor" readOnly />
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
          <Field label="Name">
            <input
              type="text"
              value={selectedScheduler.name}
              onChange={(event) =>
                updateScheduler(selectedScheduler.id, { name: event.target.value })
              }
              data-testid="prop-scheduler-name"
              spellCheck={false}
            />
          </Field>
          <Field label="Host processor">
            <select
              value={selectedScheduler.hostProcessor}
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
              !isEdf
                ? 'Switching to EDF converts fixed-priority servers on this scheduler to EDF.'
                : 'Switching to Fixed Priority converts EDF servers on this scheduler back to fixed priority.'
            }
          >
            <select
              value={selectedScheduler.policy}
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
      const isEdf = selectedServer.policy === 'edf';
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
            <input type="text" value="Regular" readOnly />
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
              value={selectedServer.policy}
              onChange={(event) => {
                const policy = event.target.value as ServerPolicy;
                updateServer(selectedServer.id, {
                  policy,
                  preassigned: policy === 'edf' ? false : selectedServer.preassigned,
                });
              }}
              data-testid="prop-server-policy"
            >
              <option value="fixed_priority">Fixed Priority</option>
              <option value="non_preemptible_fp">Non Preemptible Fixed Priority</option>
              <option value="edf">Earliest Deadline First (EDF)</option>
            </select>
          </Field>
          <div className="visual-field-grid">
            {isEdf ? (
              <Field label="Deadline">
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
            ) : (
              <Field label="Priority">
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
          </div>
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
      const isSimple = selectedOperation.type === 'Simple';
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
            <input
              type="text"
              value={isSimple ? 'Simple' : 'Composite'}
              readOnly
            />
          </Field>
          {isSimple ? (
            <>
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
              <div className="visual-checkbox-group">
                <span className="visual-group-label">Shared resources used</span>
                {model.sharedResources.length === 0 ? (
                  <p className="field-hint">
                    No shared resources defined yet.
                  </p>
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
            </>
          ) : (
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
                onClick={() => {
                  const name = uniqueName(
                    tx.externalEvents.map((event) => event.name),
                    `e_${tx.name || 'event'}`,
                  );
                  const event = createVisualExternalEvent(name, {
                    period: '100.00',
                  });
                  updateTransaction(tx.id, {
                    externalEvents: [...tx.externalEvents, event],
                  });
                }}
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
                onClick={() => {
                  const name = uniqueName(
                    tx.internalEvents.map((event) => event.name),
                    `o_${tx.name || 'event'}`,
                  );
                  const event = createVisualInternalEvent(name, {
                    deadline: '100.00',
                    referencedEvent: tx.externalEvents[0]?.name ?? '',
                  });
                  updateTransaction(tx.id, {
                    internalEvents: [...tx.internalEvents, event],
                  });
                }}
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
                          timingType: input.target.value as TimingRequirementType,
                        })
                      }
                      data-testid={`tx-internal-timing-${index}`}
                    >
                      <option value="Hard_Global_Deadline">Hard Global Deadline</option>
                      <option value="Soft_Global_Deadline">Soft Global Deadline</option>
                      <option value="Hard_Local_Deadline">Hard Local Deadline</option>
                      <option value="Soft_Local_Deadline">Soft Local Deadline</option>
                    </select>
                  </Field>
                </div>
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
              </div>
            ))}
          </div>

          <div className="visual-subsection">
            <div className="visual-subsection-head">
              <h4>Event handlers</h4>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => {
                  const handler = createVisualEventHandler({
                    inputEvent: tx.externalEvents[0]?.name ?? '',
                    outputEvent: tx.internalEvents[0]?.name ?? '',
                    operation: model.operations[0]?.name ?? '',
                    server: model.servers[0]?.name ?? '',
                  });
                  updateTransaction(tx.id, {
                    handlers: [...tx.handlers, handler],
                  });
                }}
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
                  <strong>Activity handler {index + 1}</strong>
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
                <div className="visual-field-grid">
                  <Field label="Input event">
                    <select
                      value={handler.inputEvent}
                      onChange={(input) =>
                        updateHandler(tx.id, handler.id, {
                          inputEvent: input.target.value,
                        })
                      }
                      data-testid={`tx-handler-input-${index}`}
                    >
                      <option value="">(none)</option>
                      {withCurrent(eventNames, handler.inputEvent)
                        .filter(Boolean)
                        .map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Output event">
                    <select
                      value={handler.outputEvent}
                      onChange={(input) =>
                        updateHandler(tx.id, handler.id, {
                          outputEvent: input.target.value,
                        })
                      }
                      data-testid={`tx-handler-output-${index}`}
                    >
                      <option value="">(none)</option>
                      {withCurrent(
                        tx.internalEvents.map((event) => event.name),
                        handler.outputEvent,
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
                <div className="visual-field-grid">
                  <Field label="Operation">
                    <select
                      value={handler.operation}
                      onChange={(input) =>
                        updateHandler(tx.id, handler.id, {
                          operation: input.target.value,
                        })
                      }
                      data-testid={`tx-handler-operation-${index}`}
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
                      data-testid={`tx-handler-server-${index}`}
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
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-small"
            onClick={deleteSelected}
            title="Delete selected object"
            aria-label={`Delete ${selectedLabel}`}
            data-testid="prop-delete-button"
          >
            <Icon name="trash" size={14} />
          </button>
        </div>
        <div className="visual-properties-body">{body}</div>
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

  const pageForId = page;

  return (
    <div className="visual-editor" data-testid="visual-editor">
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
                    data-testid="add-processor-button"
                  >
                    <Icon name="plus" size={13} />
                    New Processor
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={addScheduler}
                    disabled={model.processors.length === 0}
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
                    onMoveNode={updateLayout}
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
                    disabled={model.schedulers.length === 0}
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
                      onChange(assignRateMonotonicPriorities(model));
                    }}
                    disabled={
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
                    onMoveNode={updateLayout}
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
                      onMoveNode={updateLayout}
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
                    data-testid="add-simple-operation-button"
                  >
                    <Icon name="plus" size={13} />
                    New Simple Operation
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => addOperation('Composite')}
                    data-testid="add-composite-operation-button"
                  >
                    <Icon name="plus" size={13} />
                    New Composite Operation
                  </button>
                </div>
                <span className="visual-toolbar-hint">
                  Simple operations have execution times; composite operations call other operations
                </span>
              </div>
              <div className="visual-page-body">
                <div className="visual-canvas-pane">
                  <VisualCanvasBoard
                    nodes={operationNodes}
                    links={operationLinks}
                    onMoveNode={updateLayout}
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
                    data-testid="add-transaction-button"
                  >
                    <Icon name="plus" size={13} />
                    New Transaction
                  </button>
                </div>
                <span className="visual-toolbar-hint">
                  External event → activity handler → internal event and deadline
                </span>
              </div>
              <div className="visual-page-body">
                <div className="visual-canvas-pane">
                  <VisualCanvasBoard
                    nodes={transactionNodes}
                    links={[]}
                    onMoveNode={updateLayout}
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
          <div className="visual-footer-actions">
            <button type="button" className="btn btn-secondary btn-small" onClick={onValidate} disabled={running || !validation.valid} data-testid="visual-validate-button" title={validation.valid ? 'Validate the generated model with parse' : 'Fix the model errors before validating'}>
              <Icon name={running ? 'loader' : 'shieldCheck'} size={14} className={running ? 'spin' : undefined} />
              Validate with parse
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={onConvertToText} data-testid="convert-to-text-button">
              <Icon name="arrowRight" size={14} />
              Convert to text
            </button>
          </div>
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

        {parseState && (
          <div className={`alert ${parseState.ok ? 'alert-success' : 'alert-danger'}`} role="status" data-testid="visual-parse-state">
            <Icon name={parseState.ok ? 'checkCircle' : 'alertOctagon'} size={16} />
            <div>
              <p className="alert-title">{parseState.ok ? 'Valid model' : 'MAST rejected the model'}</p>
              <p className="alert-text">{parseState.message}</p>
            </div>
          </div>
        )}

        {validation.errors.length > 0 && (
          <div className="alert alert-danger" role="alert" data-testid="visual-errors">
            <Icon name="alertOctagon" size={16} />
            <div>
              <p className="alert-title">Fix the form fields</p>
              <ul className="alert-list">
                {validation.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {validation.warnings.length > 0 && (
          <div className="alert alert-warning" data-testid="visual-warnings">
            <Icon name="alertTriangle" size={16} />
            <div>
              <p className="alert-title">Warnings</p>
              <ul className="alert-list">
                {validation.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <details className="visual-generated-details" data-testid="visual-generated-details">
          <summary>
            <Icon name="code" size={14} />
            Generated MAST model ({previewText.split('\n').length} lines)
          </summary>
          <pre className="code-preview" data-testid="visual-preview">
            {previewText}
          </pre>
        </details>
      </div>
    </div>
  );
}
