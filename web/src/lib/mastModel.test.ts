import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assignRateMonotonicPriorities,
  computeUtilization,
  createDefaultVisualModel,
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
  createVisualEventHandler,
  generateMastModel,
  normalizeVisualModel,
  validateVisualModel,
  type VisualModel,
} from './mastModel';
import { parseMastToVisual } from './mastToVisual';

describe('graphical visual editor: MAST model generation', () => {
  it('generates a valid default Fixed_Priority model with all GTK object blocks', () => {
    const model = createDefaultVisualModel();
    const generated = generateMastModel(model, 'demo_fp', '2026-12-25');
    expect(generated.validation.valid).toBe(true);
    expect(generated.validation.errors).toEqual([]);
    expect(generated.validation.utilization).toBeCloseTo(50, 5);
    expect(generated.text).toContain('Model_Name => demo_fp');
    expect(generated.text).toContain('Model_Date => 2026-12-25');
    expect(generated.text).toContain('Type                   => Regular_Processor');
    expect(generated.text).toContain('Name                   => cpu_1');
    expect(generated.text).toContain('Type            => Primary_Scheduler');
    expect(generated.text).toContain('Type                 => Fixed_Priority');
    expect(generated.text).toContain('Type => Fixed_Priority_Policy');
    expect(generated.text).toContain('The_Priority => 3');
    expect(generated.text).toContain('Preassigned => YES');
    expect(generated.text).toMatch(/Name\s+=> sched_cpu_1/);
    expect(generated.text).toContain('Name => sensor_op');
    expect(generated.text).toContain('Type => Simple');
    expect(generated.text).toContain('Name => sensor_server');
    expect(generated.text).toContain('Type => Regular');
    expect(generated.text).toContain('Name => sensor');
    expect(generated.text).toContain('Type => Activity');
    expect(generated.text).toContain('Input_Event => e_sensor');
    expect(generated.text).toContain('Output_Event => o_sensor');
    expect(generated.text).toContain('Activity_Operation => sensor_op');
    expect(generated.text).toContain('Activity_Server => sensor_server');
    expect(generated.text).toContain('Referenced_Event => e_sensor');
    expect(generated.validation.warnings.join('\n')).toMatch(/All tasks are Fixed/);
  });

  it('supports per-server preassigned flags and warns only when all fixed servers are fixed', () => {
    const model = createDefaultVisualModel();
    model.servers = model.servers.map((server) =>
      server.name === 'sensor_server' ? { ...server, preassigned: false } : server,
    );
    const generated = generateMastModel(model, 'mixed', '2026-12-25');
    expect(generated.validation.valid).toBe(true);
    expect(generated.validation.warnings.join('\n')).not.toMatch(/All tasks are Fixed/);
    const sensorBlock = generated.text.slice(
      generated.text.indexOf('Name => sensor_server'),
      generated.text.indexOf('Scheduling_Server (', generated.text.indexOf('Name => sensor_server')),
    );
    const controlBlock = generated.text.slice(
      generated.text.indexOf('Name => control_server'),
      generated.text.indexOf('Scheduling_Server (', generated.text.indexOf('Name => control_server')),
    );
    expect(sensorBlock).toContain('Preassigned => NO');
    expect(controlBlock).toContain('Preassigned => YES');

    const allFixed = generateMastModel(
      {
        ...model,
        servers: model.servers.map((server) => ({ ...server, preassigned: true })),
      },
      'all_fixed',
      '2026-12-25',
    );
    expect(allFixed.validation.warnings.join('\n')).toMatch(/All tasks are Fixed/);
  });

  it('generates EDF scheduler and EDF server policies with deadlines', () => {
    const model = createDefaultVisualModel();
    model.schedulers = model.schedulers.map((scheduler) => ({
      ...scheduler,
      policy: 'edf' as const,
    }));
    model.servers = model.servers.map((server) => ({
      ...server,
      policy: 'edf' as const,
      preassigned: false,
      deadline: server.name.startsWith('sensor')
        ? '10'
        : server.name.startsWith('control')
          ? '20'
          : '50',
    }));
    const generated = generateMastModel(model, 'demo_edf', '2026-12-25');
    expect(generated.validation.valid).toBe(true);
    expect(generated.text).toContain('Type                 => EDF,');
    expect(generated.text).toContain('Type => EDF_Policy');
    expect(generated.text).toContain('Deadline => 10.00');
    expect(generated.text).toContain('Preassigned => NO');
    expect(generated.text).not.toContain('The_Priority');
    expect(generated.text).not.toContain('Fixed_Priority');
  });

  it('supports shared resources, composite operations and sporadic/bursty events', () => {
    const model = createDefaultVisualModel();
    model.sharedResources = [
      createVisualSharedResource({ name: 'data_1', type: 'Immediate_Ceiling_Resource' }),
      createVisualSharedResource({ name: 'data_2', type: 'SRP_Resource' }),
    ];
    model.operations = model.operations.map((operation) =>
      operation.name === 'sensor_op'
        ? { ...operation, sharedResources: ['data_1'] }
        : operation,
    );
    model.operations.push(
      createVisualOperation({
        name: 'composite_1',
        type: 'Composite',
        compositeOperations: ['sensor_op', 'control_op'],
      }),
    );
    model.transactions[1] = {
      ...model.transactions[1],
      externalEvents: [
        createVisualExternalEvent('e_control', {
          type: 'Sporadic',
          minInterarrival: '25',
        }),
      ],
      internalEvents: [
        createVisualInternalEvent('o_control', {
          deadline: '20',
          referencedEvent: 'e_control',
        }),
      ],
      handlers: [
        createVisualEventHandler({
          inputEvent: 'e_control',
          outputEvent: 'o_control',
          operation: 'composite_1',
          server: 'control_server',
        }),
      ],
    };
    const generated = generateMastModel(model, 'rich', '2026-12-25');
    expect(generated.validation.valid).toBe(true);
    expect(generated.text).toContain('Type => Immediate_Ceiling_Resource');
    expect(generated.text).toContain('Type => SRP_Resource');
    expect(generated.text).toContain('Shared_Resources_List => (data_1)');
    expect(generated.text).toContain('Type => Composite');
    expect(generated.text).toContain('Composite_Operation_List => (sensor_op, control_op)');
    expect(generated.text).toContain('Type => Sporadic');
    expect(generated.text).toContain('Min_Interarrival => 25.00');
  });

  it('generates and parses Shared_Resources_To_Lock/Unlock while preserving legacy Shared_Resources_List', () => {
    const model = createDefaultVisualModel();
    model.sharedResources = [
      createVisualSharedResource({ name: 'bus', type: 'Immediate_Ceiling_Resource' }),
    ];
    model.operations = model.operations.map((operation) =>
      operation.name === 'sensor_op'
        ? {
            ...operation,
            sharedResources: [],
            sharedResourcesToLock: ['bus'],
            sharedResourcesToUnlock: ['bus'],
          }
        : operation,
    );
    const generated = generateMastModel(model, 'explicit_mutex', '2026-12-25');
    expect(generated.validation.valid).toBe(true);
    expect(generated.text).toContain('Shared_Resources_To_Lock => (bus)');
    expect(generated.text).toContain('Shared_Resources_To_Unlock => (bus)');
    expect(generated.text).not.toContain('Shared_Resources_List');

    const parsed = parseMastToVisual(generated.text);
    expect(parsed.parsed).toBe(true);
    expect(parsed.unsupported).toEqual([]);
    const sensorOp = parsed.model.operations.find(
      (operation) => operation.name === 'sensor_op',
    );
    expect(sensorOp).toMatchObject({
      sharedResourcesToLock: ['bus'],
      sharedResourcesToUnlock: ['bus'],
      sharedResources: ['bus'],
    });
    expect(validateVisualModel(parsed.model).errors).toEqual([]);
    const regenerated = generateMastModel(parsed.model, 'explicit_mutex2', '2026-12-25');
    expect(regenerated.text).toContain('Shared_Resources_To_Lock => (bus)');
    expect(regenerated.text).toContain('Shared_Resources_To_Unlock => (bus)');

    const lockOnly = {
      ...model,
      operations: model.operations.map((operation) =>
        operation.name === 'sensor_op'
          ? {
              ...operation,
              sharedResourcesToLock: ['bus'],
              sharedResourcesToUnlock: ['missing'],
            }
          : operation,
      ),
    };
    const invalid = validateVisualModel(lockOnly);
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.join('\n')).toMatch(
      /shared resource to unlock "missing" does not exist/,
    );

    // Legacy data without explicit lists normalizes to empty explicit lists
    // and keeps the legacy whole-operation resource semantics.
    const legacyModel = createDefaultVisualModel();
    const normalized = normalizeVisualModel({
      ...legacyModel,
      operations: legacyModel.operations.map((operation) => ({
        ...operation,
        sharedResourcesToLock: undefined,
        sharedResourcesToUnlock: undefined,
      })),
    });
    expect(normalized.operations[0].sharedResourcesToLock).toEqual([]);
    expect(normalized.operations[0].sharedResourcesToUnlock).toEqual([]);
  });

  it('detects invalid names, duplicates, missing references and out-of-range numbers', () => {
    const model: VisualModel = {
      processors: [createVisualProcessor({ name: '1cpu', speedFactor: '-1', maxInterruptPriority: '1', minInterruptPriority: '10' })],
      networks: [],
      schedulers: [createVisualScheduler('missing_cpu', { name: '1sched', policy: 'fixed_priority', maxPriority: '1', minPriority: '10' })],
      servers: [createVisualServer('missing_sched', { name: '1server', policy: 'fixed_priority', priority: '2' })],
      sharedResources: [createVisualSharedResource({ name: 'resource' }), createVisualSharedResource({ name: 'resource' })],
      operations: [createVisualOperation({ name: '1op', worstExecution: '0', sharedResources: ['ghost_resource'] })],
      transactions: [
        createVisualTransaction('1tx', {
          externalEvents: [createVisualExternalEvent('1evt', { period: '0', maxJitter: '-1' })],
          internalEvents: [createVisualInternalEvent('1int', { deadline: '0', referencedEvent: 'missing_evt' })],
          handlers: [createVisualEventHandler({ inputEvent: 'missing_in', outputEvent: 'missing_out', operation: 'missing_op', server: 'missing_server' })],
        }),
      ],
    };
    const validation = validateVisualModel(model);
    expect(validation.valid).toBe(false);
    const joined = validation.errors.join('\n');
    expect(joined).toMatch(/Processor/);
    expect(joined).toMatch(/speed factor/);
    expect(joined).toMatch(/interrupt priorities/);
    expect(joined).toMatch(/Scheduler/);
    expect(joined).toMatch(/host processor/);
    expect(joined).toMatch(/priority range/);
    expect(joined).toMatch(/Server/);
    expect(joined).toMatch(/scheduler .* does not exist/);
    expect(joined).toMatch(/duplicated/);
    expect(joined).toMatch(/worst execution time/);
    expect(joined).toMatch(/shared resource "ghost_resource" does not exist/);
    expect(joined).toMatch(/period must be a positive number/);
    expect(joined).toMatch(/deadline must be positive/);
    expect(joined).toMatch(/referenced event "missing_evt" was not found/);
    expect(joined).toMatch(/Activity input event/);
    expect(joined).toMatch(/Activity output event/);
    expect(joined).toMatch(/handler operation/);
    expect(joined).toMatch(/handler server/);
  });

  it('detects composite cycles, C > D warnings and utilization > 100%', () => {
    const model = createDefaultVisualModel();
    model.operations.push(
      createVisualOperation({
        name: 'cycle_a',
        type: 'Composite',
        compositeOperations: ['cycle_b'],
      }),
      createVisualOperation({
        name: 'cycle_b',
        type: 'Composite',
        compositeOperations: ['cycle_a'],
      }),
    );
    const validation = validateVisualModel(model);
    expect(validation.valid).toBe(false);
    expect(validation.errors.join('\n')).toMatch(/form a cycle/);

    const overloaded = createDefaultVisualModel();
    overloaded.operations = overloaded.operations.map((operation) =>
      operation.name === 'sensor_op'
        ? { ...operation, worstExecution: '15' }
        : operation,
    );
    const validation2 = validateVisualModel(overloaded);
    expect(validation2.valid).toBe(true);
    expect(validation2.utilization).toBeGreaterThan(100);
    expect(validation2.warnings.join('\n')).toMatch(/execution time C .* exceeds deadline/);
    expect(validation2.warnings.join('\n')).toMatch(/utilization is .* greater than 100/);
  });

  it('assigns RM priorities to fixed-priority servers by period (shorter period, higher number)', () => {
    const model = createDefaultVisualModel();
    model.servers = model.servers.map((server) => ({ ...server, priority: '9' }));
    const assigned = assignRateMonotonicPriorities(model);
    expect(assigned.servers.find((server) => server.name === 'sensor_server')?.priority).toBe('3');
    expect(assigned.servers.find((server) => server.name === 'control_server')?.priority).toBe('2');
    expect(assigned.servers.find((server) => server.name === 'logging_server')?.priority).toBe('1');
  });

  it('computes average processor utilization and honors composite operations', () => {
    const model = createDefaultVisualModel();
    expect(computeUtilization(model)).toBeCloseTo(50, 5);
    model.operations.push(
      createVisualOperation({
        name: 'composite_1',
        type: 'Composite',
        compositeOperations: ['sensor_op', 'control_op'],
      }),
    );
    model.transactions = model.transactions.map((tx, index) =>
      index === 0
        ? { ...tx, handlers: [{ ...tx.handlers[0], operation: 'composite_1' }] }
        : tx,
    );
    // sensor now executes 2+4=6 every 10; control 4/20; logging 5/50 => (0.6+0.2+0.1)*100 = 90
    expect(computeUtilization(model)).toBeCloseTo(90, 5);
  });

  it('serializes edited System_Timer and Fixed_Priority_Network fields', () => {
    const text = readFileSync(
      path.resolve(
        process.cwd(),
        '..',
        'third_party',
        'mast',
        'examples',
        'linear_transactions_only.txt',
      ),
      'utf8',
    );
    const model = parseMastToVisual(text).model;
    expect(validateVisualModel(model).errors).toEqual([]);
    const edited: VisualModel = {
      ...model,
      processors: model.processors.map((processor) =>
        processor.name === 'CPU_1'
          ? {
              ...processor,
              systemTimer: {
                type: 'Ticker',
                worstOverhead: '250',
                period: '3000',
              },
            }
          : processor,
      ),
      networks: model.networks.map((network) => ({
        ...network,
        maxPriority: '600',
        minPriority: '2',
        packetWorstOverhead: '30',
        packetAvgOverhead: '25',
        packetBestOverhead: '15',
        maxPacketTransmissionTime: '400',
        minPacketTransmissionTime: '100',
      })),
    };
    expect(validateVisualModel(edited).errors).toEqual([]);
    const generated = generateMastModel(edited, 'linear_edited', '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Worst_Overhead     => 250.00');
    expect(generated.text).toContain('Period             => 3000.00');
    expect(generated.text).toContain('Max_Priority                  => 600');
    expect(generated.text).toContain('Min_Priority                  => 2');
    expect(generated.text).toContain('Packet_Worst_Overhead         => 30.00');
    expect(generated.text).toContain('Packet_Avg_Overhead           => 25.00');
    expect(generated.text).toContain('Packet_Best_Overhead          => 15.00');
    expect(generated.text).toContain('Max_Packet_Transmission_Time  => 400.00');
    expect(generated.text).toContain('Min_Packet_Transmission_Time  => 100.00');
    const reparsed = parseMastToVisual(generated.text);
    expect(reparsed.unsupported).toEqual([]);
    expect(reparsed.model.processors.find((item) => item.name === 'CPU_1')?.systemTimer).toEqual({
      type: 'Ticker',
      worstOverhead: '250.00',
      period: '3000.00',
    });
    expect(reparsed.model.networks[0]).toMatchObject({
      maxPriority: '600',
      minPriority: '2',
      packetWorstOverhead: '30.00',
      packetAvgOverhead: '25.00',
      packetBestOverhead: '15.00',
      maxPacketTransmissionTime: '400.00',
      minPacketTransmissionTime: '100.00',
    });
  });

  it('normalizes legacy Fixed_Priority_Network resources without drivers or new fields', () => {
    const base = createDefaultVisualModel();
    const legacy = {
      ...base,
      networks: [
        {
          id: 'legacy_net',
          name: 'legacy_net',
          type: 'Fixed_Priority_Network',
        },
      ],
    };
    const normalized = normalizeVisualModel(legacy);
    expect(normalized.networks[0]).toMatchObject({
      id: 'legacy_net',
      name: 'legacy_net',
      type: 'Fixed_Priority_Network',
      transmission: 'HALF_DUPLEX',
      maxBlocking: '0.00',
      speedFactor: '1.00',
      drivers: [],
    });
  });

  it('validates Fixed_Priority_Network driver references, required fields, types and schedulable servers', () => {
    const model = createDefaultVisualModel();
    model.networks = [
      createVisualNetwork({
        name: 'fpn',
        type: 'Fixed_Priority_Network',
        maxPriority: '100',
        minPriority: '1',
        packetWorstOverhead: '1',
        packetAvgOverhead: '1',
        packetBestOverhead: '1',
        maxPacketTransmissionTime: '10',
        minPacketTransmissionTime: '10',
      }),
    ];
    const network = model.networks[0];
    network.drivers = [
      createVisualNetworkDriver({
        type: 'Packet_Driver',
        packetServer: 'sensor_server',
        packetSendOperation: 'missing_send',
        packetReceiveOperation: '',
      }),
      createVisualNetworkDriver({
        type: 'Character_Packet_Driver',
        packetServer: 'ghost_server',
        packetSendOperation: 'sensor_op',
        packetReceiveOperation: 'control_op',
        characterServer: 'missing_char_server',
        characterSendOperation: 'missing_char_send',
        characterReceiveOperation: 'control_op',
        characterTransmissionTime: '-2',
      }),
      createVisualNetworkDriver({
        type: 'Unknown_Driver' as never,
        packetServer: 'sensor_server',
        packetSendOperation: 'sensor_op',
        packetReceiveOperation: 'control_op',
      }),
      createVisualNetworkDriver({
        type: 'Packet_Driver',
        packetServer: 'orphan_server',
        packetSendOperation: 'sensor_op',
        packetReceiveOperation: 'control_op',
      }),
    ];
    model.servers.push(
      createVisualServer('missing_scheduler', {
        name: 'orphan_server',
        priority: '1',
      }),
    );
    const validation = validateVisualModel(model);
    const errors = validation.errors.join('\n');
    expect(errors).toMatch(
      /Network "fpn" driver 1: packet send operation "missing_send" does not exist/,
    );
    expect(errors).toMatch(
      /Network "fpn" driver 1: packet receive operation is required/,
    );
    expect(errors).toMatch(
      /Network "fpn" driver 2: packet server "ghost_server" does not exist/,
    );
    expect(errors).toMatch(
      /Network "fpn" driver 2: character server "missing_char_server" does not exist/,
    );
    expect(errors).toMatch(
      /Network "fpn" driver 2: character send operation "missing_char_send" does not exist/,
    );
    expect(errors).toMatch(
      /Network "fpn" driver 2: character transmission time must be >= 0/,
    );
    expect(errors).toMatch(
      /Network "fpn" driver 3: unsupported type "Unknown_Driver"/,
    );
    expect(errors).toMatch(
      /Network "fpn" driver 4: packet server "orphan_server" is not attached to a schedulable scheduler or network resource/,
    );
  });

  it('creates default Fixed_Priority_Network resources and validates their fields', () => {
    const network = createVisualNetwork();
    expect(network).toMatchObject({
      type: 'Fixed_Priority_Network',
      maxPriority: '512',
      minPriority: '1',
    });
    const model = createDefaultVisualModel();
    model.networks = [
      createVisualNetwork({
        name: 'net_1',
        maxPriority: '1',
        minPriority: '10',
        packetWorstOverhead: '-1',
        maxPacketTransmissionTime: '1',
        minPacketTransmissionTime: '2',
      }),
    ];
    const validation = validateVisualModel(model);
    expect(validation.valid).toBe(false);
    const errors = validation.errors.join('\n');
    expect(errors).toMatch(/Network "net_1": priority range/);
    expect(errors).toMatch(/packet worst overhead must be >= 0/);
    expect(errors).toMatch(/max packet transmission time must be >= min/);
  });

  it('generates and reverse-parses a Secondary_Scheduler hosted by a server', () => {
    const model = createDefaultVisualModel();
    model.servers.push(
      createVisualServer(model.schedulers[0].name, {
        name: 'edf_parent',
        priority: '2',
        deadline: '20',
      }),
    );
    const secondary = createVisualScheduler('', {
      name: 'edf_scheduler',
      type: 'Secondary_Scheduler',
      server: 'edf_parent',
      policy: 'edf',
      worstContextSwitch: '0.50',
    });
    model.schedulers.push(secondary);
    const generated = generateMastModel(model, 'secondary', '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Type            => Secondary_Scheduler');
    expect(generated.text).toMatch(/Name\s+=> edf_scheduler/);
    expect(generated.text).toContain('Server          => edf_parent');
    expect(generated.text).toMatch(/Worst_Context_Switch\s+=> 0\.5/);
    const parsed = parseMastToVisual(generated.text);
    expect(parsed.unsupported).toEqual([]);
    const parsedSecondary = parsed.model.schedulers.find(
      (item) => item.name === 'edf_scheduler',
    );
    expect(parsedSecondary).toMatchObject({
      type: 'Secondary_Scheduler',
      server: 'edf_parent',
      policy: 'edf',
    });

    const missingParent = {
      ...model,
      schedulers: model.schedulers.map((item) =>
        item.id === secondary.id ? { ...item, server: 'nope' } : item,
      ),
    };
    expect(validateVisualModel(missingParent).errors.join(' ')).toContain(
      'server "nope" does not exist',
    );
  });

  it('supports Singular external events with optional Phase and rejects negative phases', () => {
    const model = createDefaultVisualModel();
    model.transactions[0] = {
      ...model.transactions[0],
      externalEvents: [
        createVisualExternalEvent('e_singular', {
          type: 'Singular',
          phase: '12.5',
          period: '999',
          minInterarrival: '888',
          avgInterarrival: '777',
          maxJitter: '666',
          boundInterval: '555',
          maxArrivals: '7',
        }),
      ],
      internalEvents: [
        createVisualInternalEvent('o_sensor', {
          deadline: '5',
          referencedEvent: 'e_singular',
        }),
      ],
      handlers: [
        createVisualEventHandler({
          inputEvent: 'e_singular',
          outputEvent: 'o_sensor',
          operation: 'sensor_op',
          server: 'sensor_server',
        }),
      ],
    };
    const generated = generateMastModel(model, 'singular_demo', '2026-12-25');
    expect(generated.validation.valid).toBe(true);
    expect(generated.text).toContain('Type => Singular');
    expect(generated.text).toContain('Phase => 12.5');
    const singularBlock = generated.text.slice(
      generated.text.indexOf('Type => Singular'),
      generated.text.indexOf(')', generated.text.indexOf('Type => Singular')),
    );
    expect(singularBlock).not.toContain('Period');
    expect(singularBlock).not.toContain('Max_Jitter');
    expect(singularBlock).not.toContain('Min_Interarrival');
    expect(singularBlock).not.toContain('Avg_Interarrival');
    expect(singularBlock).not.toContain('Bound_Interval');
    expect(singularBlock).not.toContain('Max_Arrivals');

    const parsed = parseMastToVisual(generated.text);
    expect(parsed.parsed).toBe(true);
    expect(parsed.unsupported).toEqual([]);
    expect(parsed.model.transactions[0].externalEvents[0]).toMatchObject({
      type: 'Singular',
      phase: '12.5',
    });
    expect(validateVisualModel(parsed.model).errors).toEqual([]);

    const negative = createDefaultVisualModel();
    negative.transactions[0].externalEvents[0] = createVisualExternalEvent(
      'e_singular',
      { type: 'Singular', phase: '-1' },
    );
    expect(validateVisualModel(negative).errors.join('\n')).toMatch(
      /phase must be >= 0/,
    );
  });

  it('validates max miss ratios, output jitter and Composite requirements', () => {
    const base = createDefaultVisualModel();
    const withInternal = (internal: ReturnType<typeof createVisualInternalEvent>) => ({
      ...base,
      transactions: base.transactions.map((tx, index) =>
        index === 0 ? { ...tx, internalEvents: [internal] } : tx,
      ),
    });

    const invalidRatio = validateVisualModel(
      withInternal(
        createVisualInternalEvent('o_sensor', {
          timingType: 'Global_Max_Miss_Ratio',
          deadline: '10',
          referencedEvent: 'e_sensor',
          ratio: '101',
        }),
      ),
    );
    expect(invalidRatio.valid).toBe(false);
    expect(invalidRatio.errors.join('\n')).toMatch(
      /ratio must be a number between 0 and 100/,
    );

    const missingRef = validateVisualModel(
      withInternal(
        createVisualInternalEvent('o_sensor', {
          timingType: 'Max_Output_Jitter_Req',
          referencedEvent: '',
          maxOutputJitter: '2',
        }),
      ),
    );
    expect(missingRef.valid).toBe(false);
    expect(missingRef.errors.join('\n')).toMatch(
      /Max_Output_Jitter_Req requires a referenced event/,
    );

    const negativeJitter = validateVisualModel(
      withInternal(
        createVisualInternalEvent('o_sensor', {
          timingType: 'Max_Output_Jitter_Req',
          referencedEvent: 'e_sensor',
          maxOutputJitter: '-1',
        }),
      ),
    );
    expect(negativeJitter.valid).toBe(false);
    expect(negativeJitter.errors.join('\n')).toMatch(/max output jitter must be >= 0/);

    const emptyComposite = validateVisualModel(
      withInternal(
        createVisualInternalEvent('o_sensor', {
          timingType: 'Composite',
          compositeRequirements: [],
        }),
      ),
    );
    expect(emptyComposite.valid).toBe(false);
    expect(emptyComposite.errors.join('\n')).toMatch(
      /Composite timing requirement must contain at least one requirement/,
    );

    const invalidNested = validateVisualModel(
      withInternal(
        createVisualInternalEvent('o_sensor', {
          timingType: 'Composite',
          compositeRequirements: [
            createVisualSimpleTimingRequirement({
              type: 'Local_Max_Miss_Ratio',
              deadline: '0',
              ratio: '-2',
            }),
            createVisualSimpleTimingRequirement({
              type: 'Hard_Global_Deadline',
              deadline: '20',
              referencedEvent: 'ghost',
            }),
          ],
        }),
      ),
    );
    expect(invalidNested.valid).toBe(false);
    const nestedErrors = invalidNested.errors.join('\n');
    expect(nestedErrors).toMatch(/requirement 1 .*deadline must be positive/);
    expect(nestedErrors).toMatch(/requirement 1 .*ratio must be a number between 0 and 100/);
    expect(nestedErrors).toMatch(/requirement 2 .*referenced event "ghost" was not found/);

    const validComposite = withInternal(
      createVisualInternalEvent('o_sensor', {
        timingType: 'Composite',
        compositeRequirements: [
          createVisualSimpleTimingRequirement({
            type: 'Hard_Global_Deadline',
            deadline: '20',
            referencedEvent: 'e_sensor',
          }),
          createVisualSimpleTimingRequirement({
            type: 'Local_Max_Miss_Ratio',
            deadline: '15',
            ratio: '5',
          }),
          createVisualSimpleTimingRequirement({
            type: 'Max_Output_Jitter_Req',
            referencedEvent: 'e_sensor',
            maxOutputJitter: '2',
          }),
        ],
      }),
    );
    expect(validateVisualModel(validComposite).errors).toEqual([]);
    const generated = generateMastModel(validComposite, 'composite_req', '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Type => Composite');
    expect(generated.text).toContain('Requirements_List');
    expect(generated.text).toContain('Type => Local_Max_Miss_Ratio');
    expect(generated.text).toContain('Ratio => 5.00');
    expect(generated.text).toContain('Type => Max_Output_Jitter_Req');

    // Legacy internal events without the new fields normalize with defaults.
    const legacy = normalizeVisualModel({
      ...base,
      transactions: base.transactions.map((tx, index) =>
        index === 0
          ? {
              ...tx,
              internalEvents: tx.internalEvents.map((event) => {
                const { ratio, maxOutputJitter, compositeRequirements, ...rest } = event;
                void ratio;
                void maxOutputJitter;
                void compositeRequirements;
                return rest;
              }),
            }
          : tx,
      ),
    });
    expect(legacy.transactions[0].internalEvents[0]).toMatchObject({
      timingType: 'Hard_Global_Deadline',
      referencedEvent: 'e_sensor',
      compositeRequirements: [],
    });
    expect(legacy.transactions[0].internalEvents[0].ratio).toBe('5.00');
    expect(legacy.transactions[0].internalEvents[0].maxOutputJitter).toBe('1.00');
  });

  it('generates and validates New_Sched_Parameters overrides and normalizes legacy operations', () => {
    const base = createDefaultVisualModel();
    const legacy = normalizeVisualModel({
      ...base,
      operations: base.operations.map((operation) => {
        const { newSchedParametersType, newSchedParametersPriority, ...rest } = operation;
        void newSchedParametersType;
        void newSchedParametersPriority;
        return rest;
      }),
    });
    expect(legacy.operations[0]).toMatchObject({
      newSchedParametersType: '',
      newSchedParametersPriority: '',
    });

    const withFixed = {
      ...base,
      operations: base.operations.map((operation) =>
        operation.name === 'sensor_op'
          ? {
              ...operation,
              newSchedParametersType: 'Overridden_Fixed_Priority' as const,
              newSchedParametersPriority: '50',
            }
          : operation,
      ),
    };
    expect(validateVisualModel(withFixed).errors).toEqual([]);
    const fixedGenerated = generateMastModel(withFixed, 'override_fixed', '2026-12-25');
    expect(fixedGenerated.validation.errors).toEqual([]);
    expect(fixedGenerated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 50 )',
    );
    expect(fixedGenerated.text).not.toContain('Overridden_Permanent_FP');

    const permanentModel: VisualModel = {
      ...base,
      operations: [
        ...base.operations.map((operation) =>
          operation.name === 'sensor_op'
            ? {
                ...operation,
                newSchedParametersType: 'Overridden_Permanent_FP' as const,
                newSchedParametersPriority: '120',
              }
            : operation,
        ),
        createVisualOperation({
          name: 'comp_override',
          type: 'Composite',
          compositeOperations: ['control_op'],
          newSchedParametersType: 'Overridden_Fixed_Priority',
          newSchedParametersPriority: '40',
        }),
        createVisualOperation({
          name: 'encl_override',
          type: 'Enclosing',
          worstExecution: '3',
          compositeOperations: ['logging_op'],
          newSchedParametersType: 'Overridden_Permanent_FP',
          newSchedParametersPriority: '30',
        }),
        createVisualOperation({
          name: 'msg_override',
          type: 'Message_Transmission',
          maxMessageSize: '128',
          avgMessageSize: '128',
          minMessageSize: '64',
          newSchedParametersType: 'Overridden_Fixed_Priority',
          newSchedParametersPriority: '25',
        }),
      ],
    };
    const permanentGenerated = generateMastModel(
      permanentModel,
      'override_permanent',
      '2026-12-25',
    );
    expect(permanentGenerated.validation.errors).toEqual([]);
    expect(permanentGenerated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Permanent_FP, The_Priority => 120 )',
    );
    expect(permanentGenerated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 40 )',
    );
    expect(permanentGenerated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Permanent_FP, The_Priority => 30 )',
    );
    expect(permanentGenerated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 25 )',
    );

    // Without an override, no New_Sched_Parameters or priority is emitted.
    const plain = generateMastModel(base, 'plain', '2026-12-25');
    expect(plain.text).not.toContain('New_Sched_Parameters');

    const invalidCases: Array<{
      type?: string;
      priority?: string;
      expected: RegExp;
    }> = [
      { priority: '', expected: /The_Priority is required/ },
      { priority: 'abc', expected: /overridden priority .* must be an integer/ },
      { priority: '1.5', expected: /overridden priority .* must be an integer/ },
      { priority: '0', expected: /range 1\.\.32767/ },
      { priority: '-5', expected: /range 1\.\.32767/ },
      { priority: '32768', expected: /range 1\.\.32767/ },
      {
        type: 'Overridden_Deadline',
        priority: '50',
        expected: /unsupported New_Sched_Parameters type/,
      },
    ];
    for (const invalidCase of invalidCases) {
      const invalidModel: VisualModel = {
        ...base,
        operations: base.operations.map((operation) =>
          operation.name === 'sensor_op'
            ? {
                ...operation,
                newSchedParametersType: (invalidCase.type ??
                  'Overridden_Fixed_Priority') as VisualModel['operations'][number]['newSchedParametersType'],
                newSchedParametersPriority: invalidCase.priority ?? '',
              }
            : operation,
        ),
      };
      const validation = validateVisualModel(invalidModel);
      expect(validation.valid).toBe(false);
      expect(validation.errors.join('\n')).toMatch(invalidCase.expected);
    }

    // Coherence with the hosting scheduler's priority range and policy.
    const outOfSchedulerRange: VisualModel = {
      ...withFixed,
      schedulers: base.schedulers.map((scheduler) => ({
        ...scheduler,
        maxPriority: '10',
      })),
    };
    expect(validateVisualModel(outOfSchedulerRange).errors.join('\n')).toMatch(
      /overridden priority 50 is outside the priority range 1\.\.10/,
    );
    const edfServer: VisualModel = {
      ...withFixed,
      servers: base.servers.map((server) =>
        server.name === 'sensor_server'
          ? { ...server, policy: 'edf' as const, deadline: '10' }
          : server,
      ),
    };
    expect(validateVisualModel(edfServer).errors.join('\n')).toMatch(
      /overridden priority requires a fixed-priority server/,
    );
  });

  it('migrates the legacy single-processor task model to the graphical object model', () => {
    const legacy = {
      processorName: 'cpu',
      schedulerPolicy: 'fixed_priority',
      contextSwitch: '0.5',
      tasks: [
        {
          name: 'legacy',
          period: '20',
          execution: '2',
          deadline: '20',
          priority: '4',
          preassigned: false,
        },
      ],
    };
    const model = normalizeVisualModel(legacy);
    expect(model.processors[0].name).toBe('cpu');
    expect(model.schedulers[0].policy).toBe('fixed_priority');
    expect(model.servers[0]).toMatchObject({
      name: 'legacy_server',
      priority: '4',
      preassigned: false,
    });
    expect(model.transactions[0].externalEvents[0].period).toBe('20');
    const generated = generateMastModel(model, 'legacy', '2026-12-25');
    expect(generated.text).toContain('Name => legacy_server');
    expect(generated.text).toContain('Preassigned => NO');
  });
});
