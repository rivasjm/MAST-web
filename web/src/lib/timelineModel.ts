import {
  normalizeVisualModel,
  operationLockResources,
  operationUnlockResources,
  type VisualEventHandler,
  type VisualModel,
  type VisualServer,
} from './mastModel';
import type {
  TimelineEventKind,
  TimelineHandlerSpec,
  TimelineOperationMemberInfo,
  TimelinePolicy,
  TimelineSchedulingLevel,
  TimelineProcessorSpec,
  TimelineResourceProtocol,
  TimelineResourceSpec,
  TimelineServerPolicy,
  TimelineSystemProjection,
  TimelineTaskSpec,
  TimelineTransactionSpec,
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
    model.networks.length === 0 &&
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
  if (server.policy === 'polling') return 'polling';
  if (server.policy === 'sporadic_server') return 'sporadic_server';
  if (server.policy === 'interrupt_fp') return 'interrupt_fp';
  reasons.push(
    `Transaction "${txLabel}" server "${server.name}" policy "${server.policy}" is not simulated yet.`,
  );
  return null;
}

/**
 * Builds the general Timeline simulation projection from a VisualModel.
 * Supports one primary scheduler per processor plus Fixed_Priority_Network
 * resources (projected as schedulable resource lanes with non-preemptive
 * fixed-priority servers), multiple processors, Periodic/Sporadic/Bursty/
 * Unbounded/Singular events (including deterministic worst-case Max_Jitter,
 * burst clustering and single Singular activation at Phase conventions),
 * transaction handler graphs, Simple or atomic Enclosing operations with
 * Shared_Resources_To_Lock/Unlock
 * (or legacy shared resources), Fixed Priority / Non-preemptible FP / EDF /
 * Polling / Sporadic Server / Interrupt FP servers, phases, processor speed
 * factors, System_Timer Ticker overhead metadata, scheduler context-switch and
 * processor ISR-switch overhead metadata, and Immediate Ceiling, Priority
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
      transactions: [],
    };
  }

  for (const operation of model.operations) {
    if (operation.newSchedParametersType !== '') {
      reasons.push(
        `Operation "${operation.name}": overridden scheduling parameters (New_Sched_Parameters, ${operation.newSchedParametersType}) are not simulated by the Timeline.`,
      );
    }
  }

  const processors: TimelineProcessorSpec[] = [];
  const processorBySchedulerName = new Map<string, TimelineProcessorSpec>();
  const processorByNetworkName = new Map<string, TimelineProcessorSpec>();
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
          `Scheduler "${scheduler.name}" type "${scheduler.type}" is not simulated yet (only Primary_Scheduler and Secondary_Scheduler are supported).`,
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
    const systemTimer = processor.systemTimer
      ? {
          type: processor.systemTimer.type || 'Ticker',
          worstOverhead: (() => {
            const value = numeric(processor.systemTimer.worstOverhead);
            return Number.isFinite(value) && value >= 0 ? value : 0;
          })(),
          period: (() => {
            const value = numeric(processor.systemTimer.period);
            return Number.isFinite(value) && value > 0 ? value : 0;
          })(),
        }
      : undefined;
    const parseSwitches = (
      label: string,
      worstText: string,
      avgText: string,
      bestText: string,
    ): { worst: number; avg: number; best: number } => {
      const values: number[] = [];
      for (const [name, text] of [
        ['worst', worstText],
        ['avg', avgText],
        ['best', bestText],
      ] as const) {
        const trimmed = text.trim();
        const value = trimmed === '' ? 0 : numeric(trimmed);
        if (!Number.isFinite(value) || value < 0) {
          reasons.push(
            `${label} ${name} overhead must be a non-negative number.`,
          );
          values.push(0);
        } else {
          values.push(value);
        }
      }
      return { worst: values[0], avg: values[1], best: values[2] };
    };
    const contextSwitch = parseSwitches(
      `Scheduler "${scheduler?.name ?? ''}" context switch`,
      scheduler?.worstContextSwitch ?? '',
      scheduler?.avgContextSwitch ?? '',
      scheduler?.bestContextSwitch ?? '',
    );
    const isrSwitch = parseSwitches(
      `Processor "${processor.name}" ISR switch`,
      processor.worstIsrSwitch,
      processor.avgIsrSwitch,
      processor.bestIsrSwitch,
    );
    const spec: TimelineProcessorSpec = {
      id: processor.id,
      name: processor.name,
      schedulerId: scheduler?.id ?? '',
      schedulerName: scheduler?.name ?? '',
      policy,
      speedFactor: Number.isFinite(speed) && speed > 0 ? speed : 1,
      kind: 'processor',
      contextSwitch,
      isrSwitch,
      ...(systemTimer ? { systemTimer } : {}),
    };
    processors.push(spec);
    if (scheduler) processorBySchedulerName.set(scheduler.name.trim().toLowerCase(), spec);
  }

  for (const network of model.networks) {
    const numberOr = (value: string, fallback: number) => {
      const parsed = numeric(value);
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    const isPacketNetwork = network.type === 'Packet_Based_Network';
    const throughput = numberOr(network.throughput, 0);
    const maxPacketSize = numberOr(network.maxPacketSize, 0);
    const minPacketSize = numberOr(network.minPacketSize, 0);
    const packetOverheadMaxSize = numberOr(network.packetOverheadMaxSize, 0);
    const packetOverheadAvgSize = numberOr(network.packetOverheadAvgSize, 0);
    const packetOverheadMinSize = numberOr(network.packetOverheadMinSize, 0);
    const packetWorstOverhead = isPacketNetwork
      ? throughput > 0 && packetOverheadMaxSize > 0
        ? packetOverheadMaxSize / throughput
        : numberOr(network.packetWorstOverhead, 0)
      : numberOr(network.packetWorstOverhead, 0);
    const packetAvgOverhead = isPacketNetwork
      ? throughput > 0 && packetOverheadAvgSize > 0
        ? packetOverheadAvgSize / throughput
        : numberOr(network.packetAvgOverhead, 0)
      : numberOr(network.packetAvgOverhead, 0);
    const packetBestOverhead = isPacketNetwork
      ? throughput > 0 && packetOverheadMinSize > 0
        ? packetOverheadMinSize / throughput
        : numberOr(network.packetBestOverhead, 0)
      : numberOr(network.packetBestOverhead, 0);
    const maxTxText = (network.maxPacketTransmissionTime ?? '').trim();
    const minTxText = (network.minPacketTransmissionTime ?? '').trim();
    let maxPacketTransmissionTime =
      maxTxText !== '' ? numeric(maxTxText) : Number.NaN;
    let minPacketTransmissionTime =
      minTxText !== '' ? numeric(minTxText) : Number.NaN;
    if (isPacketNetwork) {
      if (!(throughput > 0)) {
        reasons.push(
          `Packet_Based_Network "${network.name}" throughput must be positive.`,
        );
      }
      if (!(maxPacketSize > 0) || !(minPacketSize > 0)) {
        reasons.push(
          `Packet_Based_Network "${network.name}" max/min packet sizes must be positive.`,
        );
      } else if (maxPacketSize < minPacketSize) {
        reasons.push(
          `Packet_Based_Network "${network.name}" max packet size must be >= min packet size.`,
        );
      }
      const speed = numberOr(network.speedFactor, 1);
      if (!(speed > 0)) {
        reasons.push(
          `Packet_Based_Network "${network.name}" speed factor must be positive.`,
        );
      }
      if (!(maxPacketTransmissionTime > 0) && throughput > 0 && maxPacketSize > 0) {
        maxPacketTransmissionTime = maxPacketSize / throughput;
      }
      if (!(minPacketTransmissionTime > 0) && throughput > 0 && minPacketSize > 0) {
        minPacketTransmissionTime = minPacketSize / throughput;
      }
    } else {
      const speed = numberOr(network.speedFactor, 1);
      if (!(speed > 0)) {
        reasons.push(
          `Fixed_Priority_Network "${network.name}" speed factor must be positive.`,
        );
      }
    }
    if (!(maxPacketTransmissionTime > 0)) maxPacketTransmissionTime = 1;
    if (!(minPacketTransmissionTime > 0)) minPacketTransmissionTime = 1;
    const directServers = model.servers.filter(
      (server) =>
        sameName(server.scheduler, network.name) ||
        (network.schedulerName
          ? sameName(server.scheduler, network.schedulerName)
          : false),
    );
    const hasEdfServers = directServers.some(
      (server) => server.policy === 'edf',
    );
    const hasFixedServers = directServers.some(
      (server) => server.policy !== 'edf',
    );
    if (hasEdfServers && hasFixedServers) {
      reasons.push(
        `Network "${network.name}" mixes EDF and fixed-priority servers; use all EDF or all fixed-priority network servers.`,
      );
    }
    const networkPolicy: TimelinePolicy = hasEdfServers
      ? 'edf'
      : 'fixed_priority';
    const speed = numberOr(network.speedFactor, 1);
    const spec: TimelineProcessorSpec = {
      id: network.id,
      name: network.name,
      schedulerId: network.id,
      schedulerName:
        isPacketNetwork
          ? network.schedulerName.trim() || `${network.name}_scheduler`
          : 'Fixed_Priority_Network',
      policy: networkPolicy,
      speedFactor: speed > 0 ? speed : 1,
      kind: 'network',
      network: {
        networkType: isPacketNetwork
          ? 'Packet_Based_Network'
          : 'Fixed_Priority_Network',
        maxPriority: numberOr(network.maxPriority, 512),
        minPriority: numberOr(network.minPriority, 1),
        packetWorstOverhead,
        packetAvgOverhead,
        packetBestOverhead,
        maxPacketTransmissionTime,
        minPacketTransmissionTime,
        maxBlocking: numberOr(network.maxBlocking, 0),
        transmission:
          network.transmission === 'FULL_DUPLEX'
            ? 'FULL_DUPLEX'
            : 'HALF_DUPLEX',
        ...(isPacketNetwork
          ? {
              throughput,
              maxPacketSize,
              minPacketSize,
              schedulerName:
                network.schedulerName.trim() || `${network.name}_scheduler`,
            }
          : {}),
        drivers: [],
      },
    };
    processors.push(spec);
    processorByNetworkName.set(network.name.trim().toLowerCase(), spec);
  }

  if (model.processors.length === 0 && model.networks.length === 0) {
    reasons.push('Timeline requires at least one processor or network resource.');
  }
  const serverByName = new Map(
    model.servers.map((server) => [server.name.trim().toLowerCase(), server]),
  );
  const schedulerByName = new Map(
    model.schedulers.map((scheduler) => [
      scheduler.name.trim().toLowerCase(),
      scheduler,
    ]),
  );
  for (const scheduler of model.schedulers) {
    const isSecondary =
      scheduler.type?.trim().toLowerCase() === 'secondary_scheduler';
    if (isSecondary) {
      const serverRef = (scheduler.server ?? '').trim();
      if (!serverRef) {
        reasons.push(
          `Secondary scheduler "${scheduler.name}" has no parent scheduling server.`,
        );
      } else if (!serverByName.has(serverRef.toLowerCase())) {
        reasons.push(
          `Secondary scheduler "${scheduler.name}" references missing parent server "${serverRef}".`,
        );
      }
      if (scheduler.policy !== 'fixed_priority' && scheduler.policy !== 'edf') {
        reasons.push(
          `Secondary scheduler "${scheduler.name}" policy is not simulated yet (Fixed Priority and EDF are supported).`,
        );
      }
    } else {
      if (
        scheduler.type &&
        scheduler.type.trim().toLowerCase() !== 'primary_scheduler'
      ) {
        reasons.push(
          `Scheduler "${scheduler.name}" type "${scheduler.type}" is not simulated yet (only Primary_Scheduler and Secondary_Scheduler are supported).`,
        );
      }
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
  }

  const tasks: TimelineTaskSpec[] = [];
  const transactionSpecs: TimelineTransactionSpec[] = [];
  const resourceByName = new Map(
    model.sharedResources.map((resource) => [
      resource.name.trim().toLowerCase(),
      resource,
    ]),
  );
  const validTimingTypes = new Set([
    'Hard_Global_Deadline',
    'Soft_Global_Deadline',
    'Hard_Local_Deadline',
    'Soft_Local_Deadline',
  ]);

  interface RawSchedulingLevel {
    schedulerName: string;
    serverName: string;
    policy: TimelinePolicy;
    priorityText?: string;
    deadlineText?: string;
    secondary: boolean;
  }
  interface ResolvedServerChannel {
    rootSpec?: TimelineProcessorSpec;
    levels: RawSchedulingLevel[];
    directTarget: 'scheduler' | 'network';
    directScheduler?: (typeof model.schedulers)[number];
    directNetwork?: (typeof model.networks)[number];
  }
  const resolveServerChannel = (
    server: (typeof model.servers)[number],
    txLabel: string,
    stack: string[],
  ): ResolvedServerChannel | null => {
    const serverKey = server.name.trim().toLowerCase();
    if (stack.includes(serverKey)) {
      reasons.push(
        `Transaction "${txLabel}" server "${server.name}" has a cyclic secondary-scheduler hierarchy.`,
      );
      return null;
    }
    const scheduler = schedulerByName.get(
      server.scheduler.trim().toLowerCase(),
    );
    const network = model.networks.find((item) =>
      sameName(item.name, server.scheduler),
    );
    if (!scheduler && !network) {
      reasons.push(
        `Transaction "${txLabel}" server "${server.name}" must be attached to a processor's primary scheduler, a secondary scheduler or a network resource.`,
      );
      return null;
    }
    if (scheduler) {
      const isSecondary =
        scheduler.type?.trim().toLowerCase() === 'secondary_scheduler';
      if (isSecondary) {
        const parentServerName = (scheduler.server ?? '').trim();
        const parentServer = serverByName.get(parentServerName.toLowerCase());
        if (!parentServer) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" uses secondary scheduler "${scheduler.name}" whose parent server "${parentServerName || '(none)'}" does not exist.`,
          );
          return null;
        }
        const parentChannel = resolveServerChannel(parentServer, txLabel, [
          ...stack,
          serverKey,
        ]);
        if (!parentChannel) return null;
        return {
          rootSpec: parentChannel.rootSpec,
          levels: [
            ...parentChannel.levels,
            {
              schedulerName: scheduler.name,
              serverName: server.name,
              policy: scheduler.policy === 'edf' ? 'edf' : 'fixed_priority',
              priorityText: server.priority,
              deadlineText: server.deadline,
              secondary: true,
            },
          ],
          directTarget: 'scheduler',
          directScheduler: scheduler,
          directNetwork: parentChannel.directNetwork,
        };
      }
      const rootSpec = processorBySchedulerName.get(
        scheduler.name.trim().toLowerCase(),
      );
      if (!rootSpec) {
        reasons.push(
          `Transaction "${txLabel}" server "${server.name}" references scheduler "${scheduler.name}" which is not hosted by a processor.`,
        );
        return null;
      }
      return {
        rootSpec,
        levels: [
          {
            schedulerName: scheduler.name,
            serverName: server.name,
            policy: scheduler.policy === 'edf' ? 'edf' : 'fixed_priority',
            priorityText: server.priority,
            deadlineText: server.deadline,
            secondary: false,
          },
        ],
        directTarget: 'scheduler',
        directScheduler: scheduler,
      };
    }
    const rootSpec = processorByNetworkName.get(
      network!.name.trim().toLowerCase(),
    );
    if (!rootSpec) {
      reasons.push(
        `Transaction "${txLabel}" server "${server.name}" references network "${network!.name}" which is not projected.`,
      );
      return null;
    }
    const schedulerName =
      (network as { schedulerName?: string }).schedulerName || network!.name;
    return {
      rootSpec,
      levels: [
        {
          schedulerName,
          serverName: server.name,
          policy: rootSpec.policy,
          priorityText: server.priority,
          deadlineText: server.deadline,
          secondary: false,
        },
      ],
      directTarget: 'network',
      directNetwork: network!,
    };
  };

  const driverOperationCost = (
    operationName: string,
    label: string,
    seen: string[] = [],
  ): number => {
    const trimmed = operationName.trim();
    if (!trimmed) return 0;
    const key = trimmed.toLowerCase();
    if (seen.includes(key)) {
      reasons.push(`${label}: operation cycle at "${trimmed}".`);
      return 0;
    }
    const op = model.operations.find((item) => sameName(item.name, trimmed));
    if (!op) {
      reasons.push(`${label}: operation "${trimmed}" does not exist.`);
      return 0;
    }
    if (op.type === 'Message_Transmission') {
      reasons.push(
        `${label}: Message_Transmission operation "${op.name}" cannot be used as a driver operation.`,
      );
      return 0;
    }
    if (op.type === 'Simple') {
      const cost = numeric(op.worstExecution);
      if (!(cost > 0)) {
        reasons.push(`${label}: operation "${op.name}" WCET must be positive.`);
        return 0;
      }
      return cost;
    }
    if (op.type === 'Enclosing') {
      const cost = numeric(op.worstExecution);
      if (!(cost > 0)) {
        reasons.push(`${label}: operation "${op.name}" WCET must be positive.`);
        return 0;
      }
      return cost;
    }
    let sum = 0;
    let valid = true;
    for (const memberName of op.compositeOperations) {
      if (!memberName.trim()) continue;
      const cost = driverOperationCost(
        memberName,
        label,
        [...seen, key],
      );
      if (!(cost > 0)) valid = false;
      sum += cost;
    }
    return valid ? sum : 0;
  };

  for (const processor of processors) {
    if (processor.kind !== 'network' || !processor.network) continue;
    const modelNetwork = model.networks.find(
      (network) => network.id === processor.id,
    );
    if (!modelNetwork) continue;
    const driverSpecs = [];
    for (const driver of modelNetwork.drivers ?? []) {
      const label = `Network "${modelNetwork.name}" ${driver.type} driver`;
      const resolveDriverServer = (
        serverName: string | undefined,
        role: string,
      ) => {
        const trimmed = (serverName ?? '').trim();
        if (!trimmed) {
          reasons.push(`${label}: ${role} is required.`);
          return undefined;
        }
        const server = serverByName.get(trimmed.toLowerCase());
        if (!server) {
          reasons.push(`${label}: ${role} "${trimmed}" does not exist.`);
          return undefined;
        }
        const channel = resolveServerChannel(server, label, []);
        const root = channel?.rootSpec;
        if (!root) {
          reasons.push(
            `${label}: ${role} "${trimmed}" is not attached to a schedulable resource.`,
          );
          return undefined;
        }
        const priority = numeric(server.priority);
        const isInterrupt = server.policy === 'interrupt_fp';
        return {
          serverName: server.name,
          processorId: root.id,
          policy: server.policy,
          priority: Number.isFinite(priority) ? priority : undefined,
          interruptPriority:
            isInterrupt && Number.isFinite(priority) ? priority : undefined,
        };
      };
      const packetSendOperation = (driver.packetSendOperation ?? '').trim();
      const packetReceiveOperation =
        (driver.packetReceiveOperation ?? '').trim();
      if (!packetSendOperation) {
        reasons.push(`${label}: packet send operation is required.`);
      }
      if (!packetReceiveOperation) {
        reasons.push(`${label}: packet receive operation is required.`);
      }
      const packetServer = resolveDriverServer(driver.packetServer, 'packet server');
      const packetSendCost = packetSendOperation
        ? driverOperationCost(packetSendOperation, `${label} packet send`)
        : 0;
      const packetReceiveCost = packetReceiveOperation
        ? driverOperationCost(packetReceiveOperation, `${label} packet receive`)
        : 0;
      const isCharacter = driver.type === 'Character_Packet_Driver';
      const characterServer = isCharacter
        ? resolveDriverServer(driver.characterServer, 'character server')
        : undefined;
      const characterSendOperation = isCharacter
        ? (driver.characterSendOperation ?? '').trim()
        : '';
      const characterReceiveOperation = isCharacter
        ? (driver.characterReceiveOperation ?? '').trim()
        : '';
      const characterSendCost = characterSendOperation
        ? driverOperationCost(characterSendOperation, `${label} character send`)
        : 0;
      const characterReceiveCost = characterReceiveOperation
        ? driverOperationCost(
            characterReceiveOperation,
            `${label} character receive`,
          )
        : 0;
      const characterTransmissionRaw = (
        driver.characterTransmissionTime ?? ''
      ).trim();
      const characterTransmissionTime =
        isCharacter && characterTransmissionRaw !== ''
          ? numeric(characterTransmissionRaw)
          : 0;
      if (
        isCharacter &&
        characterTransmissionRaw !== '' &&
        !(characterTransmissionTime >= 0)
      ) {
        reasons.push(`${label}: character transmission time must be >= 0.`);
      }
      driverSpecs.push({
        id: driver.id,
        type: driver.type,
        messagePartitioning: driver.messagePartitioning,
        rtaOverheadModel: driver.rtaOverheadModel,
        packetServer: packetServer?.serverName,
        packetServerProcessorId: packetServer?.processorId,
        packetServerPolicy: packetServer?.policy,
        packetServerPriority: packetServer?.priority,
        packetServerInterruptPriority: packetServer?.interruptPriority,
        packetSendOperation: packetSendOperation || undefined,
        packetSendCost: packetSendCost > 0 ? packetSendCost : undefined,
        packetReceiveOperation: packetReceiveOperation || undefined,
        packetReceiveCost:
          packetReceiveCost > 0 ? packetReceiveCost : undefined,
        characterServer: characterServer?.serverName,
        characterServerProcessorId: characterServer?.processorId,
        characterServerPolicy: characterServer?.policy,
        characterServerPriority: characterServer?.priority,
        characterServerInterruptPriority:
          characterServer?.interruptPriority,
        characterSendOperation: characterSendOperation || undefined,
        characterSendCost:
          characterSendCost > 0 ? characterSendCost : undefined,
        characterReceiveOperation: characterReceiveOperation || undefined,
        characterReceiveCost:
          characterReceiveCost > 0 ? characterReceiveCost : undefined,
        characterTransmissionTime:
          characterTransmissionTime > 0 ? characterTransmissionTime : undefined,
      });
    }
    processor.network.drivers = driverSpecs;
  }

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
    if (tx.internalEvents.length < 1) {
      reasons.push(
        `Transaction "${txLabel}" must have at least one internal event.`,
      );
    }
    if (tx.handlers.length < 1) {
      reasons.push(
        `Transaction "${txLabel}" must have at least one event handler for the timeline (found ${tx.handlers.length}).`,
      );
    }

    const external = tx.externalEvents[0];

    let eventKind: TimelineEventKind = 'periodic';
    let periodText = '';
    let periodValue = Number.NaN;
    let phase = 0;
    let maxJitter = 0;
    let burstCount: number | undefined;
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
        if (!Number.isFinite(jitter) || jitter < 0) {
          reasons.push(
            `Transaction "${txLabel}" Max_Jitter must be a non-negative number.`,
          );
          maxJitter = 0;
        } else {
          maxJitter = jitter;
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
        const jitterText = external.maxJitter.trim();
        const jitter = jitterText === '' ? 0 : numeric(jitterText);
        if (!Number.isFinite(jitter) || jitter < 0) {
          reasons.push(
            `Transaction "${txLabel}" Max_Jitter must be a non-negative number.`,
          );
          maxJitter = 0;
        } else {
          maxJitter = jitter;
        }
        // Deterministic simulation releases sporadic jobs at the minimum
        // interarrival time (worst-case arrival pattern).
      } else if (external.type === 'Bursty') {
        eventKind = 'bursty';
        periodValue = numeric(external.boundInterval);
        periodText = external.boundInterval;
        if (!(periodValue > 0)) {
          reasons.push(
            `Transaction "${txLabel}" Bursty Bound_Interval must be a positive number.`,
          );
        }
        const arrivals = numeric(external.maxArrivals);
        if (!Number.isInteger(arrivals) || arrivals < 1) {
          reasons.push(
            `Transaction "${txLabel}" Bursty Max_Arrivals must be a positive integer.`,
          );
          burstCount = 1;
        } else {
          burstCount = arrivals;
        }
        const avgText = external.avgInterarrival.trim();
        if (avgText !== '') {
          const avg = numeric(avgText);
          if (!Number.isFinite(avg) || avg < 0) {
            reasons.push(
              `Transaction "${txLabel}" Bursty Avg_Interarrival must be a non-negative number.`,
            );
          }
        }
        // Deterministic worst-case convention: Max_Arrivals simultaneous
        // releases at the start of every Bound_Interval window.
      } else if (external.type === 'Unbounded') {
        eventKind = 'unbounded';
        periodValue = numeric(external.avgInterarrival);
        periodText = external.avgInterarrival;
        if (!(periodValue > 0)) {
          reasons.push(
            `Transaction "${txLabel}" Unbounded Avg_Interarrival must be a positive number for the deterministic stream.`,
          );
        }
        // Unbounded events have no finite minimum interarrival; the simulator
        // uses a documented representative stream at Avg_Interarrival (one
        // activation at t=0 and every Avg_Interarrival thereafter).
      } else if (external.type === 'Singular') {
        eventKind = 'singular';
        periodText = '';
        const phaseText = external.phase.trim();
        phase = phaseText === '' ? 0 : numeric(phaseText);
        if (!Number.isFinite(phase) || phase < 0) {
          reasons.push(
            `Transaction "${txLabel}" Singular Phase must be a non-negative number.`,
          );
          phase = 0;
        }
        maxJitter = 0;
        // Singular events produce exactly one activation, at Phase; the
        // deadline is anchored to that activation.
      } else {
        reasons.push(
          `Transaction "${txLabel}" external event type "${external.type}" is not simulated yet.`,
        );
      }
    }

    // Canonical event names (MAST identifiers are case-insensitive).
    const eventNames = new Map<string, string>();
    for (const event of [...tx.externalEvents, ...tx.internalEvents]) {
      const name = event.name.trim();
      if (!name) {
        reasons.push(`Transaction "${txLabel}" has an unnamed event.`);
        continue;
      }
      const key = name.toLowerCase();
      if (eventNames.has(key)) {
        reasons.push(
          `Transaction "${txLabel}" has duplicate event name "${name}".`,
        );
      } else {
        eventNames.set(key, name);
      }
    }
    const internalLower = new Set(
      tx.internalEvents.map((event) => event.name.trim().toLowerCase()),
    );

    interface TimedEventInfo {
      name: string;
      deadlineText: string;
      deadlineValue: number;
    }
    const timedEvents = new Map<string, TimedEventInfo>();
    for (const internal of tx.internalEvents) {
      const canonical =
        eventNames.get(internal.name.trim().toLowerCase()) ??
        internal.name.trim();
      if (internal.timingType === '') continue;
      if (internal.timingType === 'Composite') {
        const kinds = internal.compositeRequirements.map((item) => item.type);
        reasons.push(
          `Transaction "${txLabel}" internal event "${canonical}" uses a Composite timing requirement (${kinds.length > 0 ? kinds.join(', ') : 'empty'}), which the Timeline simulator does not simulate.`,
        );
        continue;
      }
      if (!validTimingTypes.has(internal.timingType)) {
        reasons.push(
          `Transaction "${txLabel}" internal event "${canonical}" uses timing requirement "${internal.timingType}", which the Timeline simulator does not simulate (only Hard/Soft Global/Local deadline requirements are supported).`,
        );
        continue;
      }
      const value = numeric(internal.deadline);
      if (!(value > 0)) {
        reasons.push(
          `Transaction "${txLabel}" deadline must be a positive number.`,
        );
      }
      if (
        external &&
        !sameName(internal.referencedEvent || '', external.name)
      ) {
        reasons.push(
          `Transaction "${txLabel}" deadline must reference its external event "${external.name}".`,
        );
      }
      if (canonical && value > 0) {
        timedEvents.set(canonical.toLowerCase(), {
          name: canonical,
          deadlineText: internal.deadline,
          deadlineValue: value,
        });
      }
    }

    const handlerSpecs: TimelineHandlerSpec[] = [];
    const activityDrafts: Array<{
      spec: TimelineHandlerSpec;
      raw: VisualEventHandler;
    }> = [];
    const consumedInputs = new Set<string>();
    const producedOutputs = new Set<string>();
    const handlersByInput = new Map<string, TimelineHandlerSpec[]>();

    for (const [handlerIndex, handler] of tx.handlers.entries()) {
      const type = handler.type || 'Activity';
      let inputRaw: string[] = [];
      let outputRaw: string[] = [];
      let requiresInputs = false;
      let requiresOutputs = false;
      if (type === 'Activity' || type === 'System_Timed_Activity') {
        inputRaw = [handler.inputEvent];
        outputRaw = [handler.outputEvent];
      } else if (type === 'Concentrator' || type === 'Barrier') {
        inputRaw = handler.inputEvents;
        outputRaw = [handler.outputEvent];
        requiresInputs = true;
      } else if (
        type === 'Delivery_Server' ||
        type === 'Query_Server' ||
        type === 'Multicast'
      ) {
        inputRaw = [handler.inputEvent];
        outputRaw = handler.outputEvents;
        requiresOutputs = true;
      } else if (
        type === 'Rate_Divisor' ||
        type === 'Delay' ||
        type === 'Offset'
      ) {
        inputRaw = [handler.inputEvent];
        outputRaw = [handler.outputEvent];
      } else {
        reasons.push(
          `Transaction "${txLabel}" handler type "${type}" is not simulated yet.`,
        );
        continue;
      }

      if (requiresInputs && inputRaw.filter((name) => name.trim() !== '').length === 0) {
        reasons.push(
          `Transaction "${txLabel}" ${type} requires at least one input event.`,
        );
      }
      if (requiresOutputs && outputRaw.filter((name) => name.trim() !== '').length === 0) {
        reasons.push(
          `Transaction "${txLabel}" ${type} requires at least one output event.`,
        );
      }

      const resolveEvent = (rawName: string): string | null => {
        const trimmed = rawName.trim();
        if (!trimmed) return null;
        return eventNames.get(trimmed.toLowerCase()) ?? null;
      };

      const inputEvents: string[] = [];
      for (const rawName of inputRaw) {
        const resolved = resolveEvent(rawName);
        if (!resolved) {
          reasons.push(
            `Transaction "${txLabel}" ${type} input event "${rawName || '(none)'}" does not exist.`,
          );
          continue;
        }
        if (!inputEvents.includes(resolved)) inputEvents.push(resolved);
        consumedInputs.add(resolved.toLowerCase());
      }
      const outputEvents: string[] = [];
      for (const rawName of outputRaw) {
        const resolved = resolveEvent(rawName);
        if (!resolved) {
          reasons.push(
            `Transaction "${txLabel}" ${type} output event "${rawName || '(none)'}" does not exist.`,
          );
          continue;
        }
        if (!internalLower.has(resolved.toLowerCase())) {
          reasons.push(
            `Transaction "${txLabel}" ${type} output event "${rawName}" must be an internal event.`,
          );
          continue;
        }
        if (!outputEvents.includes(resolved)) outputEvents.push(resolved);
        producedOutputs.add(resolved.toLowerCase());
      }

      const spec: TimelineHandlerSpec = {
        id: handler.id || `${tx.id}:handler-${handlerIndex}`,
        type,
        transactionId: tx.id,
        inputEvents,
        outputEvents,
      };

      if (type === 'Activity' || type === 'System_Timed_Activity') {
        spec.operationName = handler.operation;
        spec.serverName = handler.server;
        activityDrafts.push({ spec, raw: handler });
      } else if (type === 'Rate_Divisor') {
        const factor = numeric(handler.rateFactor);
        if (!Number.isInteger(factor) || factor <= 0) {
          reasons.push(
            `Transaction "${txLabel}" Rate_Divisor rate factor must be a positive integer.`,
          );
        }
        spec.rateFactor = Number.isInteger(factor) && factor > 0 ? factor : 1;
      } else if (type === 'Delay' || type === 'Offset') {
        const parseInterval = (label: string, text: string) => {
          const trimmed = text.trim();
          if (!trimmed) return { value: 0, provided: false, valid: true };
          const value = numeric(trimmed);
          if (!Number.isFinite(value) || value < 0) {
            reasons.push(
              `Transaction "${txLabel}" ${type} ${label} must be >= 0.`,
            );
            return { value: 0, provided: true, valid: false };
          }
          return { value, provided: true, valid: true };
        };
        const minInfo = parseInterval('minimum delay', handler.delayMinInterval);
        const maxInfo = parseInterval('maximum delay', handler.delayMaxInterval);
        if (
          minInfo.valid &&
          maxInfo.valid &&
          minInfo.provided &&
          maxInfo.provided &&
          minInfo.value > maxInfo.value
        ) {
          reasons.push(
            `Transaction "${txLabel}" ${type} minimum delay cannot exceed maximum delay.`,
          );
        }
        spec.delayMin = minInfo.value;
        spec.delayMax = maxInfo.provided ? maxInfo.value : minInfo.value;
        if (type === 'Offset') {
          const resolved = resolveEvent(handler.referencedEvent);
          if (!resolved) {
            reasons.push(
              `Transaction "${txLabel}" Offset referenced event "${handler.referencedEvent || '(none)'}" does not exist.`,
            );
          } else {
            spec.referencedEvent = resolved;
          }
        }
      } else if (type === 'Delivery_Server' || type === 'Query_Server') {
        spec.deliveryPolicy = handler.deliveryPolicy;
        spec.requestPolicy = handler.requestPolicy;
      }

      handlerSpecs.push(spec);
      for (const input of inputEvents) {
        const key = input.toLowerCase();
        const list = handlersByInput.get(key) ?? [];
        list.push(spec);
        handlersByInput.set(key, list);
      }
    }

    // Final end-to-end deadline: prefer terminal (sink) timed internal events.
    const timedList = [...timedEvents.values()];
    const terminalTimed = timedList.filter(
      (event) => !consumedInputs.has(event.name.toLowerCase()),
    );
    const deadlineCandidates = terminalTimed.length > 0 ? terminalTimed : timedList;
    const deadlineEvent = deadlineCandidates.reduce<
      (typeof deadlineCandidates)[number] | null
    >(
      (best, item) =>
        best === null || item.deadlineValue < best.deadlineValue ? item : best,
      null,
    );
    const deadlineText = deadlineEvent?.deadlineText ?? '';

    for (const internal of tx.internalEvents) {
      const name = internal.name.trim();
      if (!name) continue;
      if (!producedOutputs.has(name.toLowerCase())) {
        reasons.push(
          `Transaction "${txLabel}" internal event "${name}" is not produced by any event handler.`,
        );
      }
    }
    if (
      external &&
      external.name.trim() !== '' &&
      !consumedInputs.has(external.name.trim().toLowerCase())
    ) {
      reasons.push(
        `Transaction "${txLabel}" external event "${external.name}" is not consumed by any event handler.`,
      );
    }

    const reachableHandlers = new Set<string>();
    const visiting = new Set<string>();
    const visited = new Set<string>();
    let hasCycle = false;
    const visitEvent = (eventKey: string): void => {
      if (visited.has(eventKey)) return;
      if (visiting.has(eventKey)) {
        hasCycle = true;
        return;
      }
      visiting.add(eventKey);
      for (const spec of handlersByInput.get(eventKey) ?? []) {
        reachableHandlers.add(spec.id);
        for (const output of spec.outputEvents) {
          visitEvent(output.toLowerCase());
        }
      }
      visiting.delete(eventKey);
      visited.add(eventKey);
    };
    if (external && external.name.trim() !== '') {
      visitEvent(external.name.trim().toLowerCase());
    }
    if (hasCycle) {
      reasons.push(
        `Transaction "${txLabel}" has a cycle in its event handler chain.`,
      );
    }
    for (const spec of handlerSpecs) {
      if (!reachableHandlers.has(spec.id)) {
        reasons.push(
          `Transaction "${txLabel}" ${spec.type} handler is not reachable from the external event.`,
        );
      }
    }

    const taskIds: string[] = [];
    const usedTaskNames = new Set<string>();
    for (const draft of activityDrafts) {
      const { spec: handlerSpec, raw: handler } = draft;
      const operationName = handler.operation;
      const serverName = handler.server;

      const operation = model.operations.find((item) =>
        sameName(item.name, operationName),
      );
      let wcetText = '';
      const operationResourceIds: string[] = [];
      const operationResourceNames: string[] = [];
      const lockResourceIds: string[] = [];
      const unlockResourceIds: string[] = [];
      const lockResourceNames: string[] = [];
      const unlockResourceNames: string[] = [];
      let operationMembers: TimelineOperationMemberInfo[] = [];
      if (!operation) {
        reasons.push(
          `Transaction "${txLabel}" references missing operation "${operationName || '(none)'}".`,
        );
      } else {
        interface ResolvedOperation {
          valid: boolean;
          wcet: number;
          wcetText: string;
          resourceNames: string[];
          lockNames: string[];
          unlockNames: string[];
          members: TimelineOperationMemberInfo[];
        }
        const resolveOperation = (
          current: typeof operation,
          stack: string[],
        ): ResolvedOperation => {
          const key = current.name.trim().toLowerCase();
          const label = current.name;
          if (stack.includes(key)) {
            reasons.push(
              `Operation "${label}" is part of a Composite/Enclosing operation cycle (${[
                ...stack,
                key,
              ].join(' -> ')}).`,
            );
            return {
              valid: false,
              wcet: Number.NaN,
              wcetText: '',
              resourceNames: [],
              lockNames: [],
              unlockNames: [],
              members: [],
            };
          }
          const nextStack = [...stack, key];
          const members: TimelineOperationMemberInfo[] = [];
          const resourceNames: string[] = [];
          const lockNames: string[] = [];
          const unlockNames: string[] = [];
          const addUnique = (target: string[], values: string[]) => {
            for (const value of values) {
              if (value.trim() !== '' && !target.includes(value)) target.push(value);
            }
          };
          if (current.type === 'Simple') {
            const value = numeric(current.worstExecution);
            if (!(value > 0)) {
              reasons.push(`Operation "${label}" WCET must be a positive number.`);
              return {
                valid: false,
                wcet: Number.NaN,
                wcetText: current.worstExecution,
                resourceNames: [],
                lockNames: [],
                unlockNames: [],
                members: [],
              };
            }
            const locks = operationLockResources(current);
            const unlocks = operationUnlockResources(current);
            addUnique(lockNames, locks);
            addUnique(unlockNames, unlocks);
            addUnique(resourceNames, [...locks, ...unlocks]);
            return {
              valid: true,
              wcet: value,
              wcetText: current.worstExecution,
              resourceNames,
              lockNames,
              unlockNames,
              members,
            };
          }
          if (current.type === 'Message_Transmission') {
            const maxSize = numeric(current.maxMessageSize);
            if (!(maxSize > 0)) {
              reasons.push(
                `Operation "${label}" max message size must be positive.`,
              );
            }
            return {
              valid: maxSize > 0,
              wcet: Number.NaN,
              wcetText: current.maxMessageSize,
              resourceNames: [],
              lockNames: [],
              unlockNames: [],
              members: [],
            };
          }
          if (current.type !== 'Composite' && current.type !== 'Enclosing') {
            reasons.push(
              `Operation "${label}" type "${current.type}" is not simulated yet.`,
            );
            return {
              valid: false,
              wcet: Number.NaN,
              wcetText: '',
              resourceNames: [],
              lockNames: [],
              unlockNames: [],
              members: [],
            };
          }
          let valid = true;
          let directSum = 0;
          let directCount = 0;
          let compositeMembersValid = true;
          for (const memberName of current.compositeOperations) {
            const trimmed = memberName.trim();
            if (!trimmed) continue;
            directCount += 1;
            const member = model.operations.find((item) =>
              sameName(item.name, trimmed),
            );
            if (!member) {
              reasons.push(
                `${current.type} operation "${label}" references missing member operation "${trimmed}".`,
              );
              valid = false;
              compositeMembersValid = false;
              continue;
            }
            const resolved = resolveOperation(member, nextStack);
            if (!resolved.valid) {
              valid = false;
              compositeMembersValid = false;
            }
            if (Number.isFinite(resolved.wcet) && resolved.valid) {
              directSum += resolved.wcet;
            }
            members.push(
              {
                name: member.name,
                type: member.type,
                wcet: resolved.wcet,
              },
              ...resolved.members,
            );
            addUnique(lockNames, resolved.lockNames);
            addUnique(unlockNames, resolved.unlockNames);
            addUnique(resourceNames, resolved.resourceNames);
          }
          if (current.type === 'Composite') {
            if (directCount === 0) {
              reasons.push(
                `Composite operation "${label}" must contain at least one member operation.`,
              );
              valid = false;
            }
            const total = compositeMembersValid ? directSum : Number.NaN;
            if (compositeMembersValid && !(total > 0)) {
              reasons.push(`Operation "${label}" WCET must be a positive number.`);
              valid = false;
            }
            return {
              valid: valid && compositeMembersValid && total > 0,
              wcet: total,
              wcetText: Number.isFinite(total)
                ? String(Number(total.toFixed(6)))
                : '',
              resourceNames,
              lockNames,
              unlockNames,
              members,
            };
          }
          const own = numeric(current.worstExecution);
          if (!(own > 0)) {
            reasons.push(`Operation "${label}" WCET must be a positive number.`);
            valid = false;
          }
          return {
            valid: valid && own > 0,
            wcet: own,
            wcetText: current.worstExecution,
            resourceNames,
            lockNames,
            unlockNames,
            members,
          };
        };
        const resolved = resolveOperation(operation, []);
        wcetText = resolved.wcetText;
        operationMembers = resolved.members;
        const resolveResourceList = (
          resourceNames: string[],
          targetIds: string[],
          targetNames: string[],
        ) => {
          for (const resourceName of resourceNames) {
            const resource = resourceByName.get(
              resourceName.trim().toLowerCase(),
            );
            if (!resource) {
              reasons.push(
                `Operation "${operation.name}" references missing shared resource "${resourceName}".`,
              );
              continue;
            }
            if (!targetIds.includes(resource.id)) {
              targetIds.push(resource.id);
              targetNames.push(resource.name);
            }
            if (!operationResourceIds.includes(resource.id)) {
              operationResourceIds.push(resource.id);
              operationResourceNames.push(resource.name);
            }
          }
        };
        resolveResourceList(
          resolved.lockNames,
          lockResourceIds,
          lockResourceNames,
        );
        resolveResourceList(
          resolved.unlockNames,
          unlockResourceIds,
          unlockResourceNames,
        );
      }

      const server = model.servers.find((item) => sameName(item.name, serverName));
      const serverPolicy = mapServerPolicy(server, reasons, txLabel);
      let effectiveServerPolicy = serverPolicy;
      let processorSpec: TimelineProcessorSpec | undefined;
      let pollingPeriod: number | undefined;
      let pollingWorstOverhead: number | undefined;
      let sporadicNormalPriority: number | undefined;
      let sporadicBackgroundPriority: number | undefined;
      let sporadicInitialCapacity: number | undefined;
      let sporadicReplenishmentPeriod: number | undefined;
      let sporadicMaxPendingReplenishments: number | undefined;
      let interruptPriority: number | undefined;
      if (server && serverPolicy === 'polling') {
        pollingPeriod = numeric(server.pollingPeriod ?? '');
        if (!(pollingPeriod > 0)) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Polling_Period must be a positive number.`,
          );
        }
        const overheadText = (server.pollingWorstOverhead ?? '').trim();
        const overhead = overheadText === '' ? 0 : numeric(overheadText);
        if (!Number.isFinite(overhead) || overhead < 0) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Polling_Worst_Overhead must be >= 0.`,
          );
          pollingWorstOverhead = 0;
        } else {
          pollingWorstOverhead = overhead;
        }
      } else if (server && serverPolicy === 'sporadic_server') {
        sporadicNormalPriority = numeric(
          (server.normalPriority ?? '').trim() !== ''
            ? server.normalPriority!
            : server.priority,
        );
        sporadicBackgroundPriority = numeric(server.backgroundPriority ?? '');
        sporadicInitialCapacity = numeric(server.initialCapacity ?? '');
        sporadicReplenishmentPeriod = numeric(server.replenishmentPeriod ?? '');
        sporadicMaxPendingReplenishments = numeric(
          server.maxPendingReplenishments ?? '',
        );
        if (!Number.isInteger(sporadicNormalPriority)) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Sporadic Server Normal_Priority must be an integer.`,
          );
        }
        if (!Number.isInteger(sporadicBackgroundPriority)) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Sporadic Server Background_Priority must be an integer.`,
          );
        }
        if (!(sporadicInitialCapacity > 0)) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Sporadic Server Initial_Capacity must be positive.`,
          );
        }
        if (!(sporadicReplenishmentPeriod > 0)) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Sporadic Server Replenishment_Period must be positive.`,
          );
        }
        if (
          sporadicInitialCapacity! > 0 &&
          sporadicReplenishmentPeriod! > 0 &&
          sporadicInitialCapacity! > sporadicReplenishmentPeriod! + 1e-9
        ) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Sporadic Server Initial_Capacity cannot exceed Replenishment_Period.`,
          );
        }
        if (
          !Number.isInteger(sporadicMaxPendingReplenishments) ||
          sporadicMaxPendingReplenishments! < 1
        ) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Sporadic Server Max_Pending_Replenishments must be a positive integer.`,
          );
        }
      } else if (server && serverPolicy === 'interrupt_fp') {
        interruptPriority = numeric(server.priority);
        if (!Number.isInteger(interruptPriority)) {
          reasons.push(
            `Transaction "${txLabel}" server "${server.name}" Interrupt_FP priority must be an integer.`,
          );
        }
      }
      let serverChannel: ResolvedServerChannel | null = null;
      if (!server) {
        reasons.push(
          `Transaction "${txLabel}" references missing scheduling server "${serverName || '(none)'}".`,
        );
      } else {
        serverChannel = resolveServerChannel(server, txLabel, []);
        processorSpec = serverChannel?.rootSpec;
        if (serverChannel) {
          const directNetwork = serverChannel.directNetwork;
          if (serverChannel.directTarget === 'network' && directNetwork) {
            const networkEdf = processorSpec?.policy === 'edf';
            if (serverPolicy === 'edf') {
              if (!networkEdf) {
                reasons.push(
                  `Transaction "${txLabel}" server "${server.name}" cannot use EDF under Fixed Priority network "${directNetwork.name}".`,
                );
              } else {
                effectiveServerPolicy = 'edf';
              }
            } else if (
              serverPolicy === 'fixed_priority' ||
              serverPolicy === 'non_preemptive_fp'
            ) {
              if (networkEdf) {
                reasons.push(
                  `Transaction "${txLabel}" server "${server.name}" must use an EDF server under EDF network "${directNetwork.name}".`,
                );
              } else {
                // Network servers execute as non-preemptive fixed-priority
                // jobs on the network resource lane.
                effectiveServerPolicy = 'non_preemptive_fp';
              }
            } else {
              reasons.push(
                `Transaction "${txLabel}" server "${server.name}" policy "${server.policy}" is not supported on network "${directNetwork.name}".`,
              );
            }
          }
          for (const level of serverChannel.levels) {
            if (level.secondary) {
              const levelServerPolicy = serverByName.get(
                level.serverName.trim().toLowerCase(),
              )?.policy;
              if (level.policy === 'edf' && levelServerPolicy !== 'edf') {
                reasons.push(
                  `Transaction "${txLabel}" server "${level.serverName}" must use an EDF server under EDF secondary scheduler "${level.schedulerName}".`,
                );
              }
              if (
                level.policy === 'fixed_priority' &&
                levelServerPolicy === 'edf'
              ) {
                reasons.push(
                  `Transaction "${txLabel}" server "${level.serverName}" cannot use EDF under Fixed Priority secondary scheduler "${level.schedulerName}".`,
                );
              }
            } else if (processorSpec && processorSpec.kind !== 'network') {
              const levelServerPolicy = serverByName.get(
                level.serverName.trim().toLowerCase(),
              )?.policy;
              if (processorSpec.policy === 'edf' && levelServerPolicy !== 'edf') {
                reasons.push(
                  `Transaction "${txLabel}" server "${level.serverName}" must use an EDF server under an EDF scheduler.`,
                );
              }
              if (
                processorSpec.policy === 'fixed_priority' &&
                levelServerPolicy === 'edf'
              ) {
                reasons.push(
                  `Transaction "${txLabel}" server "${level.serverName}" cannot use EDF under a Fixed Priority scheduler.`,
                );
              }
            }
          }
          if (serverPolicy === 'interrupt_fp' && processorSpec) {
            const processorSpecName = processorSpec.name;
            const visualProcessor = model.processors.find((item) =>
              sameName(item.name, processorSpecName),
            );
            if (visualProcessor) {
              const maxInterrupt = numeric(visualProcessor.maxInterruptPriority);
              const minInterrupt = numeric(visualProcessor.minInterruptPriority);
              if (
                Number.isInteger(interruptPriority) &&
                Number.isFinite(maxInterrupt) &&
                Number.isFinite(minInterrupt) &&
                (interruptPriority! < minInterrupt ||
                  interruptPriority! > maxInterrupt)
              ) {
                reasons.push(
                  `Transaction "${txLabel}" server "${server.name}" interrupt priority ${interruptPriority} is outside processor "${visualProcessor.name}" range ${minInterrupt}..${maxInterrupt}.`,
                );
              }
            }
          }
          if (
            serverPolicy !== 'edf' &&
            serverPolicy !== 'sporadic_server' &&
            !Number.isFinite(numeric(server.priority))
          ) {
            reasons.push(
              `Transaction "${txLabel}" server "${server.name}" must have a numeric fixed priority.`,
            );
          }
        } else if (!processorSpec && !serverChannel) {
          // resolveServerChannel already reported the specific reason.
        }
      }

      const outputEventInfo = handlerSpec.outputEvents[0]
        ? timedEvents.get(handlerSpec.outputEvents[0].toLowerCase())
        : undefined;
      const taskDeadlineText = outputEventInfo?.deadlineText ?? deadlineText;
      const serverScheduling = server ? numeric(server.deadline) : Number.NaN;
      const useServerDeadline =
        Number.isFinite(serverScheduling) && serverScheduling > 0;
      const schedulingDeadlineText = useServerDeadline
        ? server!.deadline
        : taskDeadlineText || periodText;

      const effectivePolicy = processorSpec?.policy ??
        (effectiveServerPolicy === 'edf' ? 'edf' : 'fixed_priority');
      let schedulingChain: TimelineSchedulingLevel[] | undefined;
      let secondaryScheduler: string | undefined;
      let secondaryPolicy: TimelinePolicy | undefined;
      let innerPriority: number | undefined;
      let innerSchedulingDeadline: number | undefined;
      if (serverChannel && serverChannel.levels.length > 1) {
        const fallbackRelative =
          (() => {
            const taskDeadline = numeric(taskDeadlineText);
            if (Number.isFinite(taskDeadline) && taskDeadline > 0) return taskDeadline;
            const period = numeric(periodText);
            return Number.isFinite(period) && period > 0 ? period : 1;
          })();
        schedulingChain = serverChannel.levels.map((level) => {
          if (level.policy === 'fixed_priority') {
            const priority = numeric(level.priorityText ?? '');
            return {
              schedulerName: level.schedulerName,
              serverName: level.serverName,
              policy: level.policy,
              ...(Number.isFinite(priority) ? { priority } : {}),
              ...(level.secondary ? { secondary: true } : {}),
            } satisfies TimelineSchedulingLevel;
          }
          const deadline = numeric(level.deadlineText ?? '');
          return {
            schedulerName: level.schedulerName,
            serverName: level.serverName,
            policy: level.policy,
            schedulingDeadline:
              Number.isFinite(deadline) && deadline > 0
                ? deadline
                : fallbackRelative,
            ...(level.secondary ? { secondary: true } : {}),
          } satisfies TimelineSchedulingLevel;
        });
        const inner = schedulingChain[schedulingChain.length - 1];
        if (inner) {
          secondaryScheduler = inner.schedulerName;
          secondaryPolicy = inner.policy;
          innerPriority = inner.priority;
          innerSchedulingDeadline = inner.schedulingDeadline;
        }
      }
      if (operation?.type === 'Message_Transmission') {
        const network = processorSpec?.network;
        if (!processorSpec || processorSpec.kind !== 'network' || !network) {
          reasons.push(
            `Transaction "${txLabel}" operation "${operation.name}" is Message_Transmission but server "${serverName}" is not attached to a network resource.`,
          );
        } else {
          const maxSize = numeric(operation.maxMessageSize);
          if (maxSize > 0) {
            const baseTransmission =
              network.networkType === 'Packet_Based_Network'
                ? (network.throughput ?? 0) > 0
                  ? maxSize / (network.throughput ?? 1)
                  : Number.NaN
                : network.maxPacketTransmissionTime;
            const transmission = baseTransmission;
            if (!(transmission > 0) || !Number.isFinite(transmission)) {
              reasons.push(
                `Transaction "${txLabel}" operation "${operation.name}" cannot compute a positive message transmission time on network "${processorSpec.name}".`,
              );
            } else {
              const execution =
                transmission + (network.packetWorstOverhead ?? 0);
              wcetText = String(Number(execution.toFixed(6)));
            }
          }
        }
      }
      const activityCount = activityDrafts.length;
      let taskId = tx.id;
      let taskName = tx.name;
      if (activityCount > 1) {
        taskId = `${tx.id}:${handlerSpec.id}`;
        const baseName = `${txLabel}.${
          operation?.name ?? handlerSpec.outputEvents[0] ?? handlerSpec.type
        }`;
        taskName = baseName;
        let suffix = 2;
        while (usedTaskNames.has(taskName.toLowerCase())) {
          taskName = `${baseName}#${suffix}`;
          suffix += 1;
        }
      }
      usedTaskNames.add(taskName.toLowerCase());
      handlerSpec.taskId = taskId;
      handlerSpec.operationName = operation?.name ?? operationName;
      handlerSpec.serverName = server?.name ?? serverName;
      taskIds.push(taskId);

      let taskPriority =
        server?.policy === 'sporadic_server'
          ? server.normalPriority ?? server.priority
          : server?.priority ?? '';
      if (serverChannel && serverChannel.levels.length > 1) {
        const rootLevel = serverChannel.levels[0];
        if (rootLevel.priorityText !== undefined && rootLevel.priorityText !== '') {
          taskPriority = rootLevel.priorityText;
        }
      }
      let taskSchedulingDeadlineText = schedulingDeadlineText;
      if (
        serverChannel &&
        serverChannel.levels.length > 1 &&
        serverChannel.levels[0].policy === 'edf'
      ) {
        const outer = numeric(serverChannel.levels[0].deadlineText ?? '');
        if (Number.isFinite(outer) && outer > 0) {
          taskSchedulingDeadlineText = serverChannel.levels[0].deadlineText!;
        }
      }
      tasks.push({
        id: taskId,
        name: taskName,
        processorId: processorSpec?.id ?? '',
        processorName: processorSpec?.name ?? '',
        schedulerName: processorSpec?.schedulerName ?? '',
        policy: effectivePolicy,
        serverPolicy: effectiveServerPolicy ??
          (effectivePolicy === 'edf' ? 'edf' : 'fixed_priority'),
        serverId: server?.id ?? '',
        serverName: server?.name ?? serverName,
        operationId: operation?.id ?? '',
        operationName: operation?.name ?? operationName,
        ...(operationMembers.length > 0 ? { operationMembers } : {}),
        eventKind,
        eventName: external?.name ?? '',
        period: periodText,
        phase,
        maxJitter,
        ...(burstCount !== undefined ? { burstCount } : {}),
        deadline: taskDeadlineText,
        wcet: wcetText,
        priority: taskPriority,
        schedulingDeadline: taskSchedulingDeadlineText,
        ...(schedulingChain ? { schedulingChain } : {}),
        ...(secondaryScheduler ? { secondaryScheduler } : {}),
        ...(secondaryPolicy ? { secondaryPolicy } : {}),
        ...(innerPriority !== undefined ? { innerPriority } : {}),
        ...(innerSchedulingDeadline !== undefined
          ? { innerSchedulingDeadline }
          : {}),
        ...(processorSpec?.kind === 'network'
          ? { networkNonPreemptive: true }
          : {}),
        resourceIds: operationResourceIds,
        resourceNames: operationResourceNames,
        lockResourceIds,
        unlockResourceIds,
        lockResourceNames,
        unlockResourceNames,
        ...(pollingPeriod !== undefined ? { pollingPeriod } : {}),
        ...(pollingWorstOverhead !== undefined ? { pollingWorstOverhead } : {}),
        ...(sporadicNormalPriority !== undefined
          ? { sporadicNormalPriority }
          : {}),
        ...(sporadicBackgroundPriority !== undefined
          ? { sporadicBackgroundPriority }
          : {}),
        ...(sporadicInitialCapacity !== undefined
          ? { sporadicInitialCapacity }
          : {}),
        ...(sporadicReplenishmentPeriod !== undefined
          ? { sporadicReplenishmentPeriod }
          : {}),
        ...(sporadicMaxPendingReplenishments !== undefined
          ? { sporadicMaxPendingReplenishments }
          : {}),
        ...(interruptPriority !== undefined ? { interruptPriority } : {}),
      });
    }

    transactionSpecs.push({
      id: tx.id,
      name: tx.name,
      eventKind,
      eventName: external?.name ?? '',
      period: periodText,
      phase,
      maxJitter,
      ...(burstCount !== undefined ? { burstCount } : {}),
      deadline: deadlineText,
      deadlineEvent: deadlineEvent?.name ?? '',
      handlers: handlerSpecs,
      taskIds,
    });
  }

  return {
    eligible: reasons.length === 0,
    reasons: [...new Set(reasons)],
    processors,
    tasks,
    resources,
    transactions: transactionSpecs,
  };
}
