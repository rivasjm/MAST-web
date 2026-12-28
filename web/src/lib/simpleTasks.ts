import {
  createVisualEventHandler,
  createVisualExternalEvent,
  createVisualInternalEvent,
  createVisualOperation,
  createVisualProcessor,
  createVisualScheduler,
  createVisualServer,
  createVisualSharedResource,
  createVisualTransaction,
  createEmptyVisualModel,
  normalizeVisualModel,
  operationLockResources,
  operationUnlockResources,
  operationUsesExplicitMutexLists,
  type VisualModel,
  type VisualServer,
} from './mastModel';

export interface SimpleTaskResource {
  id: string;
  name: string;
}

export interface SimpleTask {
  id: string;
  name: string;
  wcet: string;
  period: string;
  deadline: string;
  /** Fixed-priority scheduling priority (fixed-priority servers). */
  priority: string;
  /** Scheduling deadline of the EDF server (EDF policy). */
  schedulingDeadline: string;
  /** Shared resource ids used by the task operation. */
  sharedResources: string[];
}

export interface SimpleTaskProjection {
  eligible: boolean;
  reasons: string[];
  tasks: SimpleTask[];
  resources: SimpleTaskResource[];
}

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

function numeric(value: string): number {
  const trimmed = value.trim().replace(',', '.');
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

function isZero(value: string): boolean {
  const num = numeric(value);
  return !Number.isFinite(num) || Math.abs(num) < 1e-12;
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function isEmptyVisual(model: VisualModel): boolean {
  return (
    model.processors.length === 0 &&
    model.networks.length === 0 &&
    model.schedulers.length === 0 &&
    model.servers.length === 0 &&
    model.sharedResources.length === 0 &&
    model.operations.length === 0 &&
    model.transactions.length === 0
  );
}

export function projectSimpleTasks(input: VisualModel): SimpleTaskProjection {
  const model = normalizeVisualModel(input);
  const reasons: string[] = [];
  const resources: SimpleTaskResource[] = model.sharedResources.map((resource) => ({
    id: resource.id,
    name: resource.name,
  }));
  const resourceIdByName = new Map(
    model.sharedResources.map((resource) => [
      resource.name.trim().toLowerCase(),
      resource.id,
    ]),
  );

  if (isEmptyVisual(model)) {
    return { eligible: true, reasons: [], tasks: [], resources: [] };
  }

  if (model.processors.length !== 1) {
    reasons.push(
      `Simple editor requires exactly one processor (found ${model.processors.length}).`,
    );
  }
  if (model.networks.length > 0) {
    reasons.push(
      `Simple editor does not support network resources (found ${model.networks.length}).`,
    );
  }
  if (model.schedulers.length !== 1) {
    reasons.push(
      `Simple editor requires exactly one primary scheduler (found ${model.schedulers.length}).`,
    );
  }
  const processor = model.processors[0];
  const scheduler = model.schedulers[0];
  if (processor && scheduler && !sameName(scheduler.hostProcessor, processor.name)) {
    reasons.push(
      `Scheduler "${scheduler.name}" must be hosted by the only processor "${processor.name}".`,
    );
  }
  if (scheduler && scheduler.policy !== 'fixed_priority' && scheduler.policy !== 'edf') {
    reasons.push('Simple editor supports only Fixed Priority or EDF schedulers.');
  }

  for (const resource of model.sharedResources) {
    if (resource.type !== 'Immediate_Ceiling_Resource') {
      reasons.push(
        `Shared resource "${resource.name}" must be an Immediate_Ceiling_Resource for the simple editor.`,
      );
    }
  }

  if (model.servers.length !== model.transactions.length) {
    reasons.push(
      `Each task requires exactly one scheduling server (${model.transactions.length} transaction(s), ${model.servers.length} server(s)).`,
    );
  }
  if (model.operations.length !== model.transactions.length) {
    reasons.push(
      `Each task requires exactly one simple operation (${model.transactions.length} transaction(s), ${model.operations.length} operation(s)).`,
    );
  }

  const tasks: SimpleTask[] = [];
  const usedServers = new Set<string>();
  const usedOperations = new Set<string>();

  for (const tx of model.transactions) {
    const txLabel = tx.name.trim() || '(unnamed transaction)';

    if (tx.type !== 'Regular') {
      reasons.push(`Transaction "${txLabel}" must be a Regular transaction.`);
    }
    if (tx.externalEvents.length !== 1) {
      reasons.push(
        `Transaction "${txLabel}" must have exactly one external event (found ${tx.externalEvents.length}).`,
      );
    }
    if (tx.internalEvents.length !== 1) {
      reasons.push(
        `Transaction "${txLabel}" must have exactly one internal event (found ${tx.internalEvents.length}).`,
      );
    }
    if (tx.handlers.length !== 1) {
      reasons.push(
        `Transaction "${txLabel}" must have exactly one event handler (found ${tx.handlers.length}).`,
      );
    }

    const external = tx.externalEvents[0];
    const internal = tx.internalEvents[0];
    const handler = tx.handlers[0];
    let period = '';
    let deadline = '';

    if (external) {
      if (external.type !== 'Periodic') {
        reasons.push(
          `Transaction "${txLabel}" external event "${external.name}" must be Periodic (found ${external.type}).`,
        );
      }
      if (!(numeric(external.period) > 0)) {
        reasons.push(`Transaction "${txLabel}" period must be a positive number.`);
      }
      if (!isZero(external.maxJitter)) {
        reasons.push(
          `Transaction "${txLabel}" cannot have release jitter in the simple editor; set Max jitter to 0.`,
        );
      }
      if (!isZero(external.phase)) {
        reasons.push(
          `Transaction "${txLabel}" cannot have a non-zero phase in the simple editor.`,
        );
      }
      period = external.period;
    }

    if (internal) {
      if (internal.timingType !== 'Hard_Global_Deadline') {
        reasons.push(
          `Transaction "${txLabel}" internal event must have a Hard_Global_Deadline timing requirement.`,
        );
      }
      if (!(numeric(internal.deadline) > 0)) {
        reasons.push(`Transaction "${txLabel}" deadline must be a positive number.`);
      }
      if (
        external &&
        !sameName(internal.referencedEvent || '', external.name)
      ) {
        reasons.push(
          `Transaction "${txLabel}" deadline must reference its Periodic external event "${external.name}".`,
        );
      }
      deadline = internal.deadline;
    }

    let operationName = '';
    let serverName = '';
    let wcet = '';
    if (handler) {
      if (
        handler.type !== 'Activity' &&
        handler.type !== 'System_Timed_Activity'
      ) {
        reasons.push(
          `Transaction "${txLabel}" handler must be Activity or System_Timed_Activity (found ${handler.type}).`,
        );
      }
      if (handler.inputEvents.filter((name) => name.trim() !== '').length > 0 || handler.outputEvents.filter((name) => name.trim() !== '').length > 0) {
        reasons.push(
          `Transaction "${txLabel}" handler cannot use multi-input or multi-output lists in the simple editor.`,
        );
      }
      if (external && !sameName(handler.inputEvent, external.name)) {
        reasons.push(
          `Transaction "${txLabel}" handler must consume the Periodic external event "${external.name}".`,
        );
      }
      if (internal && !sameName(handler.outputEvent, internal.name)) {
        reasons.push(
          `Transaction "${txLabel}" handler must produce the internal event "${internal.name}".`,
        );
      }
      operationName = handler.operation;
      serverName = handler.server;
    }

    const operation = model.operations.find((item) =>
      sameName(item.name, operationName),
    );
    const server = model.servers.find((item) => sameName(item.name, serverName));
    if (!operation) {
      reasons.push(
        `Transaction "${txLabel}" references missing operation "${operationName || '(none)'}".`,
      );
    } else {
      if (operation.type !== 'Simple') {
        reasons.push(
          `Task "${txLabel}" operation "${operation.name}" must be a Simple operation.`,
        );
      }
      if (operation.newSchedParametersType !== '') {
        reasons.push(
          `Task "${txLabel}" operation "${operation.name}" uses overridden scheduling parameters (New_Sched_Parameters), which the simple editor does not support.`,
        );
      }
      if (operation.compositeOperations.some((name) => name.trim() !== '')) {
        reasons.push(
          `Task "${txLabel}" operation "${operation.name}" cannot have composite members in the simple editor.`,
        );
      }
      if (!(numeric(operation.worstExecution) > 0)) {
        reasons.push(`Task "${txLabel}" WCET must be a positive number.`);
      }
      if (usedOperations.has(operation.id)) {
        reasons.push(`Operation "${operation.name}" cannot be shared by multiple tasks.`);
      }
      usedOperations.add(operation.id);
      wcet = operation.worstExecution;
    }

    if (!server) {
      reasons.push(
        `Transaction "${txLabel}" references missing scheduling server "${serverName || '(none)'}".`,
      );
    } else {
      if (!scheduler || !sameName(server.scheduler, scheduler.name)) {
        reasons.push(
          `Task "${txLabel}" server "${server.name}" must be attached to the only scheduler.`,
        );
      }
      if (scheduler) {
        const expectedPolicy = scheduler.policy === 'edf' ? 'edf' : 'fixed_priority';
        if (server.policy !== expectedPolicy) {
          reasons.push(
            `Task "${txLabel}" server "${server.name}" policy must match the scheduler policy.`,
          );
        }
      }
      if (usedServers.has(server.id)) {
        reasons.push(`Server "${server.name}" cannot be shared by multiple tasks.`);
      }
      usedServers.add(server.id);
    }

    const taskResourceIds: string[] = [];
    if (operation) {
      const lockNames = operationLockResources(operation);
      const unlockNames = operationUnlockResources(operation);
      if (
        operationUsesExplicitMutexLists(operation) &&
        (lockNames.length !== unlockNames.length ||
          [...lockNames]
            .map((name) => name.trim().toLowerCase())
            .sort()
            .some(
              (name, index) =>
                name !==
                [...unlockNames]
                  .map((entry) => entry.trim().toLowerCase())
                  .sort()[index],
            ))
      ) {
        reasons.push(
          `Operation "${operation.name}" must lock and unlock the same shared resources in the simple editor.`,
        );
      }
      const resourceNamesForTask = operationUsesExplicitMutexLists(operation)
        ? [...new Set([...lockNames, ...unlockNames])]
        : operation.sharedResources;
      for (const resourceName of resourceNamesForTask) {
        const resourceId = resourceIdByName.get(resourceName.trim().toLowerCase());
        if (!resourceId) {
          reasons.push(
            `Operation "${operation.name}" references missing shared resource "${resourceName}".`,
          );
        } else if (!taskResourceIds.includes(resourceId)) {
          taskResourceIds.push(resourceId);
        }
      }
    }

    // Keep a best-effort projection for display even when ineligible.
    tasks.push({
      id: tx.id,
      name: tx.name,
      wcet: wcet || operation?.worstExecution || '',
      period: period || external?.period || '',
      deadline: deadline || internal?.deadline || '',
      priority: server?.priority || '',
      schedulingDeadline: server?.deadline || '',
      sharedResources: taskResourceIds,
    });
  }

  if (model.transactions.length === 0) {
    if (model.servers.length > 0) {
      reasons.push('Simple editor cannot contain scheduling servers without tasks.');
    }
    if (model.operations.length > 0) {
      reasons.push('Simple editor cannot contain operations without tasks.');
    }
  } else {
    if (usedOperations.size !== model.operations.length) {
      reasons.push('Simple editor cannot contain operations not linked to a task.');
    }
    if (usedServers.size !== model.servers.length) {
      reasons.push('Simple editor cannot contain scheduling servers not linked to a task.');
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons: [...new Set(reasons)],
    tasks,
    resources,
  };
}

export function canUseSimpleTasks(input: VisualModel): boolean {
  return projectSimpleTasks(input).eligible;
}

function ensurePlatform(input: VisualModel): VisualModel {
  const model = normalizeVisualModel(input);
  if (model.processors.length === 1 && model.schedulers.length === 1) {
    return model;
  }
  const processor = createVisualProcessor({
    name: uniqueName(model.processors.map((item) => item.name), 'cpu_1'),
  });
  const scheduler = createVisualScheduler(processor.name, {
    name: uniqueName(
      model.schedulers.map((item) => item.name),
      `sched_${processor.name}`,
    ),
  });
  return {
    ...model,
    processors: [...model.processors, processor],
    schedulers: [...model.schedulers, scheduler],
  };
}

function linkedTaskParts(model: VisualModel, taskId: string) {
  const transaction = model.transactions.find((item) => item.id === taskId);
  if (!transaction) return null;
  const external = transaction.externalEvents[0];
  const internal = transaction.internalEvents[0];
  const handler = transaction.handlers[0];
  const operation = handler
    ? model.operations.find((item) => sameName(item.name, handler.operation))
    : undefined;
  const server = handler
    ? model.servers.find((item) => sameName(item.name, handler.server))
    : undefined;
  return { transaction, external, internal, handler, operation, server };
}

function taskServerLinks(model: VisualModel) {
  return model.transactions
    .map((transaction, order) => ({
      order,
      transaction,
      external: transaction.externalEvents[0],
      internal: transaction.internalEvents[0],
      handler: transaction.handlers[0],
    }))
    .filter(
      (item): item is typeof item & { handler: NonNullable<typeof item.handler> } =>
        Boolean(item.handler),
    )
    .map((item) => ({
      ...item,
      server: model.servers.find((entry) => sameName(entry.name, item.handler.server)),
    }));
}

function assignRateMonotonic(input: VisualModel): VisualModel {
  const model = normalizeVisualModel(input);
  const scheduler = model.schedulers[0];
  if (!scheduler || model.transactions.length === 0) {
    return model;
  }
  const links = taskServerLinks(model);
  const sorted = [...links].sort((a, b) => {
    const pa = numeric(a.external?.period ?? '');
    const pb = numeric(b.external?.period ?? '');
    const fa = Number.isFinite(pa) ? pa : Number.POSITIVE_INFINITY;
    const fb = Number.isFinite(pb) ? pb : Number.POSITIVE_INFINITY;
    return fa - fb || a.order - b.order;
  });
  const serverUpdates = new Map<string, VisualServer>();
  sorted.forEach((item, index) => {
    if (!item.server) return;
    serverUpdates.set(item.server.id, {
      ...item.server,
      policy: 'fixed_priority',
      priority: String(sorted.length - index),
      preassigned: true,
    });
  });
  if (serverUpdates.size === 0) return model;
  return {
    ...model,
    servers: model.servers.map(
      (server) => serverUpdates.get(server.id) ?? server,
    ),
  };
}

function assignEdfSchedulingDeadlines(input: VisualModel): VisualModel {
  const model = normalizeVisualModel(input);
  if (model.transactions.length === 0) return model;
  const links = taskServerLinks(model);
  const serverUpdates = new Map<string, VisualServer>();
  for (const item of links) {
    if (!item.server) continue;
    serverUpdates.set(item.server.id, {
      ...item.server,
      policy: 'edf',
      deadline: item.internal?.deadline || item.server.deadline,
      preassigned: false,
    });
  }
  if (serverUpdates.size === 0) return model;
  return {
    ...model,
    servers: model.servers.map(
      (server) => serverUpdates.get(server.id) ?? server,
    ),
  };
}

/** RM priorities for Fixed Priority, or EDF deadline = task deadline for EDF. */
export function autoAssignSimpleScheduling(input: VisualModel): VisualModel {
  const model = normalizeVisualModel(input);
  const policy = model.schedulers[0]?.policy === 'edf' ? 'edf' : 'fixed_priority';
  return policy === 'edf'
    ? assignEdfSchedulingDeadlines(model)
    : assignRateMonotonic(model);
}

export function setSimpleSchedulerPolicy(
  input: VisualModel,
  policy: 'fixed_priority' | 'edf',
): VisualModel {
  const model = ensurePlatform(input);
  const scheduler = model.schedulers[0];
  if (!scheduler) return model;
  const withPolicy: VisualModel = {
    ...model,
    schedulers: model.schedulers.map((item) =>
      item.id === scheduler.id ? { ...item, policy } : item,
    ),
    servers: model.servers.map((server) => ({
      ...server,
      policy: policy === 'edf' ? 'edf' : 'fixed_priority',
      preassigned: policy !== 'edf',
    })),
  };
  return policy === 'edf'
    ? assignEdfSchedulingDeadlines(withPolicy)
    : assignRateMonotonic(withPolicy);
}

export function addSimpleTask(input: VisualModel): {
  model: VisualModel;
  taskId: string;
} {
  const model = ensurePlatform(input);
  const scheduler = model.schedulers[0];
  const name = nextNumberedName(
    model.transactions.map((item) => item.name),
    'task',
  );
  const operationName = uniqueName(
    model.operations.map((item) => item.name),
    `${name}_op`,
  );
  const serverName = uniqueName(
    model.servers.map((item) => item.name),
    `${name}_server`,
  );
  const external = createVisualExternalEvent(`e_${name}`, {
    period: '10.00',
  });
  const internal = createVisualInternalEvent(`o_${name}`, {
    deadline: '10.00',
    referencedEvent: external.name,
  });
  const operation = createVisualOperation({
    name: operationName,
    type: 'Simple',
    worstExecution: '1.00',
  });
  const usedPriorities = new Set(
    model.servers
      .filter((item) => item.policy === 'fixed_priority')
      .map((item) => item.priority.trim()),
  );
  let nextPriority = 1;
  while (usedPriorities.has(String(nextPriority))) nextPriority += 1;
  const server = createVisualServer(scheduler.name, {
    name: serverName,
    policy: scheduler.policy === 'edf' ? 'edf' : 'fixed_priority',
    deadline: '10.00',
    priority: String(nextPriority),
    preassigned: scheduler.policy !== 'edf',
  });
  const handler = createVisualEventHandler({
    inputEvent: external.name,
    outputEvent: internal.name,
    operation: operationName,
    server: serverName,
  });
  const transaction = createVisualTransaction(name, {
    externalEvents: [external],
    internalEvents: [internal],
    handlers: [handler],
  });
  const next: VisualModel = {
    ...model,
    operations: [...model.operations, operation],
    servers: [...model.servers, server],
    transactions: [...model.transactions, transaction],
  };
  return { model: next, taskId: transaction.id };
}

export function updateSimpleTask(
  input: VisualModel,
  taskId: string,
  patch: Partial<
    Pick<
      SimpleTask,
      | 'name'
      | 'wcet'
      | 'period'
      | 'deadline'
      | 'priority'
      | 'schedulingDeadline'
      | 'sharedResources'
    >
  >,
): VisualModel {
  const model = normalizeVisualModel(input);
  const parts = linkedTaskParts(model, taskId);
  if (!parts) return model;
  const { external, internal, operation, server } = parts;
  const resourceNames = patch.sharedResources
    ? patch.sharedResources
        .map((id) => model.sharedResources.find((resource) => resource.id === id)?.name)
        .filter((name): name is string => Boolean(name))
    : undefined;
  const nextTransactions = model.transactions.map((tx) =>
    tx.id !== taskId
      ? tx
      : {
          ...tx,
          name: patch.name !== undefined ? patch.name : tx.name,
          externalEvents: tx.externalEvents.map((event, index) =>
            index === 0 && external && patch.period !== undefined
              ? { ...event, period: patch.period }
              : event,
          ),
          internalEvents: tx.internalEvents.map((event, index) =>
            index === 0 && internal && patch.deadline !== undefined
              ? { ...event, deadline: patch.deadline }
              : event,
          ),
        },
  );
  const nextOperations = operation
    ? model.operations.map((op) => {
        if (op.id !== operation.id) return op;
        if (resourceNames !== undefined) {
          return {
            ...op,
            worstExecution:
              patch.wcet !== undefined ? patch.wcet : op.worstExecution,
            sharedResources: resourceNames,
            ...(operationUsesExplicitMutexLists(op)
              ? {
                  sharedResourcesToLock: resourceNames,
                  sharedResourcesToUnlock: resourceNames,
                }
              : {}),
          };
        }
        return {
          ...op,
          worstExecution:
            patch.wcet !== undefined ? patch.wcet : op.worstExecution,
        };
      })
    : model.operations;
  const nextServers = server
    ? model.servers.map((item) =>
        item.id !== server.id
          ? item
          : {
              ...item,
              priority:
                patch.priority !== undefined ? patch.priority : item.priority,
              deadline:
                patch.schedulingDeadline !== undefined
                  ? patch.schedulingDeadline
                  : item.deadline,
              preassigned:
                patch.priority !== undefined ? true : item.preassigned,
            },
      )
    : model.servers;
  return {
    ...model,
    transactions: nextTransactions,
    operations: nextOperations,
    servers: nextServers,
  };
}

export function deleteSimpleTask(input: VisualModel, taskId: string): VisualModel {
  const model = normalizeVisualModel(input);
  const parts = linkedTaskParts(model, taskId);
  if (!parts) return model;
  const next: VisualModel = {
    ...model,
    transactions: model.transactions.filter((item) => item.id !== taskId),
    servers: parts.server
      ? model.servers.filter((item) => item.id !== parts.server!.id)
      : model.servers,
    operations: parts.operation
      ? model.operations.filter((item) => item.id !== parts.operation!.id)
      : model.operations,
  };
  if (next.transactions.length === 0 && next.sharedResources.length === 0) {
    return createEmptyVisualModel();
  }
  return next;
}

export function addSimpleResource(input: VisualModel): {
  model: VisualModel;
  resourceId: string;
} {
  const model = ensurePlatform(input);
  const name = nextNumberedName(
    model.sharedResources.map((item) => item.name),
    'resource',
  );
  const resource = createVisualSharedResource({ name });
  return {
    model: { ...model, sharedResources: [...model.sharedResources, resource] },
    resourceId: resource.id,
  };
}

export function renameSimpleResource(
  input: VisualModel,
  resourceId: string,
  name: string,
): VisualModel {
  const model = normalizeVisualModel(input);
  const resource = model.sharedResources.find((item) => item.id === resourceId);
  if (!resource || resource.name === name) return model;
  const oldName = resource.name;
  return {
    ...model,
    sharedResources: model.sharedResources.map((item) =>
      item.id === resourceId ? { ...item, name } : item,
    ),
    operations: model.operations.map((operation) => ({
      ...operation,
      sharedResources: operation.sharedResources.map((entry) =>
        entry === oldName ? name : entry,
      ),
      sharedResourcesToLock: operation.sharedResourcesToLock.map((entry) =>
        entry === oldName ? name : entry,
      ),
      sharedResourcesToUnlock: operation.sharedResourcesToUnlock.map((entry) =>
        entry === oldName ? name : entry,
      ),
    })),
  };
}

export function deleteSimpleResource(input: VisualModel, resourceId: string): VisualModel {
  const model = normalizeVisualModel(input);
  const resource = model.sharedResources.find((item) => item.id === resourceId);
  if (!resource) return model;
  const next: VisualModel = {
    ...model,
    sharedResources: model.sharedResources.filter((item) => item.id !== resourceId),
    operations: model.operations.map((operation) => ({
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
    })),
  };
  if (next.transactions.length === 0 && next.sharedResources.length === 0) {
    return createEmptyVisualModel();
  }
  return next;
}
