import {
  normalizeVisualModel,
  type VisualModel,
  type VisualServer,
} from './mastModel';
import type {
  TimelineEventKind,
  TimelinePolicy,
  TimelineProcessorSpec,
  TimelineResourceProtocol,
  TimelineResourceSpec,
  TimelineServerPolicy,
  TimelineSystemProjection,
  TimelineTaskSpec,
} from './timeline';

function numeric(value: string): number {
  const trimmed = value.trim().replace(',', '.');
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function isEmptyVisual(model: VisualModel): boolean {
  return (
    model.processors.length === 0 &&
    model.schedulers.length === 0 &&
    model.servers.length === 0 &&
    model.sharedResources.length === 0 &&
    model.operations.length === 0 &&
    model.transactions.length === 0
  );
}

function mapResourceProtocol(type: string): TimelineResourceProtocol {
  if (type === 'Priority_Inheritance_Resource') return 'Priority_Inheritance';
  if (type === 'SRP_Resource') return 'SRP';
  return 'Immediate_Ceiling';
}

function mapServerPolicy(
  server: VisualServer | undefined,
  reasons: string[],
  txLabel: string,
): TimelineServerPolicy | null {
  if (!server) return null;
  if (server.policy === 'fixed_priority') return 'fixed_priority';
  if (server.policy === 'non_preemptible_fp') return 'non_preemptive_fp';
  if (server.policy === 'edf') return 'edf';
  reasons.push(
    `Transaction "${txLabel}" server "${server.name}" policy "${server.policy}" is not simulated yet (Fixed Priority, Non-preemptible FP and EDF are supported).`,
  );
  return null;
}

/**
 * Builds the general Timeline simulation projection from a VisualModel.
 * Stage 1 supports one primary scheduler per processor, multiple processors,
 * Periodic/Sporadic events (no jitter), one Activity handler per transaction,
 * Simple or atomic Enclosing operations, Fixed Priority / Non-preemptible FP /
 * EDF servers, phases, processor speed factors and Immediate Ceiling, Priority
 * Inheritance and SRP resources at operation level.
 */
export function projectTimelineModel(
  input: VisualModel,
): TimelineSystemProjection {
  const model = normalizeVisualModel(input);
  const reasons: string[] = [];
  const resources: TimelineResourceSpec[] = model.sharedResources.map(
    (resource) => ({
      id: resource.id,
      name: resource.name,
      protocol: mapResourceProtocol(resource.type),
    }),
  );

  if (isEmptyVisual(model)) {
    return {
      eligible: true,
      reasons: [],
      processors: [],
      tasks: [],
      resources,
    };
  }

  const processors: TimelineProcessorSpec[] = [];
  const processorBySchedulerName = new Map<string, TimelineProcessorSpec>();
  for (const processor of model.processors) {
    if (
      processor.type &&
      processor.type !== 'Regular_Processor' &&
      processor.type !== 'Fixed_Priority_Processor'
    ) {
      reasons.push(
        `Processing resource "${processor.name}" type "${processor.type}" is not simulated yet.`,
      );
    }
    const speed =
      processor.speedFactor.trim() === '' ? 1 : numeric(processor.speedFactor);
    if (!(speed > 0) || !Number.isFinite(speed)) {
      reasons.push(
        `Processor "${processor.name}" must have a positive speed factor.`,
      );
    }
    const hosted = model.schedulers.filter((scheduler) =>
      sameName(scheduler.hostProcessor, processor.name),
    );
    if (hosted.length !== 1) {
      reasons.push(
        `Timeline requires exactly one primary scheduler per processor; processor "${processor.name}" hosts ${hosted.length}.`,
      );
    }
    const scheduler = hosted[0];
    if (scheduler) {
      if (
        scheduler.type &&
        scheduler.type.trim().toLowerCase() !== 'primary_scheduler'
      ) {
        reasons.push(
          `Scheduler "${scheduler.name}" type "${scheduler.type}" is not simulated yet (only Primary_Scheduler is supported).`,
        );
      }
      if (scheduler.policy !== 'fixed_priority' && scheduler.policy !== 'edf') {
        reasons.push(
          `Scheduler "${scheduler.name}" policy is not simulated yet (Fixed Priority and EDF are supported).`,
        );
      }
    }
    const policy: TimelinePolicy =
      scheduler?.policy === 'edf' ? 'edf' : 'fixed_priority';
    const spec: TimelineProcessorSpec = {
      id: processor.id,
      name: processor.name,
      schedulerId: scheduler?.id ?? '',
      schedulerName: scheduler?.name ?? '',
      policy,
      speedFactor: Number.isFinite(speed) && speed > 0 ? speed : 1,
    };
    processors.push(spec);
    if (scheduler) processorBySchedulerName.set(scheduler.name.trim().toLowerCase(), spec);
  }

  if (processors.length === 0) {
    reasons.push('Timeline requires at least one processor.');
  }
  for (const scheduler of model.schedulers) {
    if (
      !model.processors.some((processor) =>
        sameName(processor.name, scheduler.hostProcessor),
      )
    ) {
      reasons.push(
        `Scheduler "${scheduler.name}" is not hosted by any processor.`,
      );
    }
  }

  const tasks: TimelineTaskSpec[] = [];
  const resourceByName = new Map(
    model.sharedResources.map((resource) => [
      resource.name.trim().toLowerCase(),
      resource,
    ]),
  );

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
        `Transaction "${txLabel}" must have exactly one event handler for the timeline (found ${tx.handlers.length}).`,
      );
    }

    const external = tx.externalEvents[0];
    const internal = tx.internalEvents[0];
    const handler = tx.handlers[0];

    let eventKind: TimelineEventKind = 'periodic';
    let periodText = '';
    let periodValue = Number.NaN;
    let phase = 0;
    if (external) {
      if (external.type === 'Periodic') {
        eventKind = 'periodic';
        periodValue = numeric(external.period);
        periodText = external.period;
        if (!(periodValue > 0)) {
          reasons.push(`Transaction "${txLabel}" period must be a positive number.`);
        }
        const phaseText = external.phase.trim();
        phase = phaseText === '' ? 0 : numeric(phaseText);
        if (!Number.isFinite(phase) || phase < 0) {
          reasons.push(
            `Transaction "${txLabel}" phase must be a non-negative number.`,
          );
          phase = 0;
        }
        const jitterText = external.maxJitter.trim();
        const jitter = jitterText === '' ? 0 : numeric(jitterText);
        if (!Number.isFinite(jitter) || Math.abs(jitter) > 1e-12) {
          reasons.push(
            `Transaction "${txLabel}" release jitter is not simulated yet; set Max jitter to 0.`,
          );
        }
      } else if (external.type === 'Sporadic') {
        eventKind = 'sporadic';
        periodValue = numeric(external.minInterarrival);
        periodText = external.minInterarrival;
        if (!(periodValue > 0)) {
          reasons.push(
            `Transaction "${txLabel}" sporadic Min_Interarrival must be a positive number.`,
          );
        }
        // Deterministic simulation releases sporadic jobs at the minimum
        // interarrival time (worst-case arrival pattern).
      } else {
        reasons.push(
          `Transaction "${txLabel}" external event type "${external.type}" is not simulated yet (Periodic and Sporadic are supported).`,
        );
      }
    }

    let deadlineText = '';
    let deadlineValue = Number.NaN;
    if (internal) {
      if (
        internal.timingType !== 'Hard_Global_Deadline' &&
        internal.timingType !== 'Soft_Global_Deadline' &&
        internal.timingType !== 'Hard_Local_Deadline' &&
        internal.timingType !== 'Soft_Local_Deadline'
      ) {
        reasons.push(
          `Transaction "${txLabel}" internal event must have a Hard/Soft Global/Local deadline timing requirement.`,
        );
      }
      deadlineValue = numeric(internal.deadline);
      deadlineText = internal.deadline;
      if (!(deadlineValue > 0)) {
        reasons.push(`Transaction "${txLabel}" deadline must be a positive number.`);
      }
      if (external && !sameName(internal.referencedEvent || '', external.name)) {
        reasons.push(
          `Transaction "${txLabel}" deadline must reference its external event "${external.name}".`,
        );
      }
    }

    let operationName = '';
    let serverName = '';
    if (handler) {
      if (handler.type !== 'Activity' && handler.type !== 'System_Timed_Activity') {
        reasons.push(
          `Transaction "${txLabel}" handler type "${handler.type}" is not simulated yet (Activity and System_Timed_Activity are supported).`,
        );
      }
      if (
        handler.inputEvents.filter((name) => name.trim() !== '').length > 0 ||
        handler.outputEvents.filter((name) => name.trim() !== '').length > 0
      ) {
        reasons.push(
          `Transaction "${txLabel}" handler cannot use multi-input or multi-output lists yet.`,
        );
      }
      if (external && !sameName(handler.inputEvent, external.name)) {
        reasons.push(
          `Transaction "${txLabel}" handler must consume the external event "${external.name}".`,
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
    let wcetText = '';
    let wcetValue = Number.NaN;
    const operationResourceIds: string[] = [];
    const operationResourceNames: string[] = [];
    if (!operation) {
      reasons.push(
        `Transaction "${txLabel}" references missing operation "${operationName || '(none)'}".`,
      );
    } else {
      if (operation.type === 'Composite') {
        reasons.push(
          `Transaction "${txLabel}" operation "${operation.name}" is Composite; composite operation execution is not simulated yet.`,
        );
      } else if (operation.type !== 'Simple' && operation.type !== 'Enclosing') {
        reasons.push(
          `Transaction "${txLabel}" operation "${operation.name}" type "${operation.type}" is not simulated yet.`,
        );
      }
      if (operation.compositeOperations.some((name) => name.trim() !== '')) {
        reasons.push(
          `Transaction "${txLabel}" operation "${operation.name}" cannot have member operations yet.`,
        );
      }
      wcetValue = numeric(operation.worstExecution);
      wcetText = operation.worstExecution;
      if (!(wcetValue > 0)) {
        reasons.push(
          `Transaction "${txLabel}" WCET must be a positive number.`,
        );
      }
      for (const resourceName of operation.sharedResources) {
        const resource = resourceByName.get(resourceName.trim().toLowerCase());
        if (!resource) {
          reasons.push(
            `Operation "${operation.name}" references missing shared resource "${resourceName}".`,
          );
          continue;
        }
        if (!operationResourceIds.includes(resource.id)) {
          operationResourceIds.push(resource.id);
          operationResourceNames.push(resource.name);
        }
      }
    }

    const server = model.servers.find((item) => sameName(item.name, serverName));
    const serverPolicy = mapServerPolicy(server, reasons, txLabel);
    let processorSpec: TimelineProcessorSpec | undefined;
    if (!server) {
      reasons.push(
        `Transaction "${txLabel}" references missing scheduling server "${serverName || '(none)'}".`,
      );
    } else {
      const scheduler = model.schedulers.find((item) =>
        sameName(item.name, server.scheduler),
      );
      processorSpec = scheduler
        ? processorBySchedulerName.get(scheduler.name.trim().toLowerCase())
        : undefined;
      if (!scheduler || !processorSpec) {
        reasons.push(
          `Transaction "${txLabel}" server "${server.name}" must be attached to a processor's primary scheduler.`,
        );
      }
      if (processorSpec && serverPolicy) {
        if (processorSpec.policy === 'edf' && serverPolicy !== 'edf') {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" must use an EDF server under an EDF scheduler.`,
          );
        }
        if (
          processorSpec.policy === 'fixed_priority' &&
          serverPolicy === 'edf'
        ) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" cannot use EDF under a Fixed Priority scheduler.`,
          );
        }
      }
      if (
        (serverPolicy === 'fixed_priority' ||
          serverPolicy === 'non_preemptive_fp') &&
        !Number.isFinite(numeric(server.priority))
      ) {
        reasons.push(
          `Transaction "${txLabel}" server "${server.name}" must have a numeric fixed priority.`,
        );
      }
    }

    const serverScheduling = server ? numeric(server.deadline) : Number.NaN;
    const useServerDeadline =
      Number.isFinite(serverScheduling) && serverScheduling > 0;
    const schedulingDeadlineText = useServerDeadline
      ? server!.deadline
      : deadlineText;

    const effectivePolicy = processorSpec?.policy ??
      (serverPolicy === 'edf' ? 'edf' : 'fixed_priority');
    tasks.push({
      id: tx.id,
      name: tx.name,
      processorId: processorSpec?.id ?? '',
      processorName: processorSpec?.name ?? '',
      schedulerName: processorSpec?.schedulerName ?? '',
      policy: effectivePolicy,
      serverPolicy: serverPolicy ??
        (effectivePolicy === 'edf' ? 'edf' : 'fixed_priority'),
      serverId: server?.id ?? '',
      serverName: server?.name ?? serverName,
      operationId: operation?.id ?? '',
      operationName: operation?.name ?? operationName,
      eventKind,
      eventName: external?.name ?? '',
      period: periodText,
      phase,
      deadline: deadlineText,
      wcet: wcetText,
      priority: server?.priority ?? '',
      schedulingDeadline: schedulingDeadlineText,
      resourceIds: operationResourceIds,
      resourceNames: operationResourceNames,
    });
  }

  for (const resource of model.sharedResources) {
    const users = tasks.filter((task) => task.resourceIds.includes(resource.id));
    const processorIds = new Set(
      users.map((task) => task.processorId).filter((id) => id !== ''),
    );
    if (processorIds.size > 1) {
      reasons.push(
        `Shared resource "${resource.name}" is used by tasks on multiple processors; cross-processor resource sharing is not simulated yet.`,
      );
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons: [...new Set(reasons)],
    processors,
    tasks,
    resources,
  };
}
