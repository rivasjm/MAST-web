import { describe, expect, it } from 'vitest';
import {
  createDefaultVisualModel,
  createEmptyVisualModel,
  createVisualNetwork,
  createVisualNetworkDriver,
  generateMastModel,
  validateVisualModel,
} from './mastModel';
import {
  addSimpleResource,
  addSimpleTask,
  autoAssignSimpleScheduling,
  deleteSimpleResource,
  deleteSimpleTask,
  projectSimpleTasks,
  renameSimpleResource,
  setSimpleSchedulerPolicy,
  updateSimpleTask,
} from './simpleTasks';

describe('simple periodic task projection and edits', () => {
  it('projects the default uniprocessor periodic model', () => {
    const projection = projectSimpleTasks(createDefaultVisualModel());
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks.map((task) => task.name)).toEqual([
      'sensor',
      'control',
      'logging',
    ]);
    expect(projection.tasks[0]).toMatchObject({
      wcet: '2',
      period: '10',
      deadline: '10',
      sharedResources: [],
    });
  });

  it('rejects Fixed_Priority_Network models with drivers from the Simple editor', () => {
    const model = createDefaultVisualModel();
    const network = createVisualNetwork({
      name: 'fpn',
      type: 'Fixed_Priority_Network',
    });
    network.drivers = [
      createVisualNetworkDriver({
        type: 'Packet_Driver',
        packetServer: model.servers[0].name,
        packetSendOperation: model.operations[0].name,
        packetReceiveOperation: model.operations[0].name,
      }),
    ];
    model.networks = [network];
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(false);
    expect(projection.reasons).toContain(
      'Simple editor does not support network resources (found 1).',
    );
  });

  it('treats empty models as eligible and materialises a canonical platform on add', () => {
    const empty = createEmptyVisualModel();
    expect(projectSimpleTasks(empty)).toMatchObject({
      eligible: true,
      tasks: [],
      resources: [],
    });
    const added = addSimpleTask(empty);
    expect(projectSimpleTasks(added.model).eligible).toBe(true);
    expect(added.model.processors).toHaveLength(1);
    expect(added.model.schedulers).toHaveLength(1);
    expect(added.model.transactions[0].name).toBe('task_1');
    expect(projectSimpleTasks(added.model).tasks[0].id).toBe(added.taskId);
  });

  it('edits WCET, period, deadline and resource usage while keeping valid MAST', () => {
    let model = createDefaultVisualModel();
    const sensorId = projectSimpleTasks(model).tasks[0].id;
    const resource = addSimpleResource(model);
    model = renameSimpleResource(resource.model, resource.resourceId, 'bus');
    model = updateSimpleTask(model, sensorId, {
      wcet: '2.5',
      period: '12',
      deadline: '15',
      sharedResources: [resource.resourceId],
    });
    model = updateSimpleTask(model, sensorId, { name: 'sensor_fast' });
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(true);
    expect(projection.tasks[0]).toMatchObject({
      name: 'sensor_fast',
      wcet: '2.5',
      period: '12',
      deadline: '15',
      sharedResources: [resource.resourceId],
    });
    expect(validateVisualModel(model).errors).toEqual([]);
    const generated = generateMastModel(model, 'simple_edited', '2026-12-26').text.replace(
      /\s+/g,
      ' ',
    );
    expect(generated).toContain('Name => sensor_fast');
    expect(generated).toContain('Period => 12.00');
    expect(generated).toContain('Deadline => 15.00');
    expect(generated).toContain('Worst_Case_Execution_Time => 2.5');
    expect(generated).toContain('Shared_Resources_List => (bus)');
  });

  it('adds and deletes tasks and shared resources without leftovers', () => {
    let model = createDefaultVisualModel();
    const addedTask = addSimpleTask(model);
    model = addedTask.model;
    expect(projectSimpleTasks(model).tasks).toHaveLength(4);
    expect(validateVisualModel(model).errors).toEqual([]);
    model = deleteSimpleTask(model, addedTask.taskId);
    expect(projectSimpleTasks(model).tasks).toHaveLength(3);

    const resource = addSimpleResource(model);
    model = updateSimpleTask(
      model,
      projectSimpleTasks(model).tasks[0].id,
      { sharedResources: [resource.resourceId] },
    );
    model = deleteSimpleResource(model, resource.resourceId);
    expect(projectSimpleTasks(model).resources).toEqual([]);
    expect(projectSimpleTasks(model).tasks[0].sharedResources).toEqual([]);
    expect(
      model.operations.every((operation) => operation.sharedResources.length === 0),
    ).toBe(true);
  });

  it('converts every task server between Fixed Priority and EDF', () => {
    let model = createDefaultVisualModel();
    model = setSimpleSchedulerPolicy(model, 'edf');
    expect(projectSimpleTasks(model).eligible).toBe(true);
    expect(model.schedulers[0].policy).toBe('edf');
    expect(model.servers.every((server) => server.policy === 'edf')).toBe(true);
    expect(model.servers.every((server) => server.preassigned === false)).toBe(true);
    expect(
      model.servers.map((server) => server.deadline),
    ).toEqual(['10', '20', '50']);
    expect(validateVisualModel(model).errors).toEqual([]);

    model = setSimpleSchedulerPolicy(model, 'fixed_priority');
    expect(projectSimpleTasks(model).eligible).toBe(true);
    expect(model.schedulers[0].policy).toBe('fixed_priority');
    expect(
      model.servers.every(
        (server) => server.policy === 'fixed_priority' && server.preassigned,
      ),
    ).toBe(true);
    expect(model.servers.map((server) => server.priority)).toEqual(['3', '2', '1']);
    expect(validateVisualModel(model).errors).toEqual([]);
  });

  it('edits fixed priorities and EDF scheduling deadlines and auto-assigns them', () => {
    let model = createDefaultVisualModel();
    const sensorId = projectSimpleTasks(model).tasks[0].id;

    // Fixed priority is exposed and preserved on unrelated edits.
    expect(projectSimpleTasks(model).tasks[0].priority).toBe('3');
    model = updateSimpleTask(model, sensorId, { priority: '9', period: '11' });
    expect(projectSimpleTasks(model).tasks[0].priority).toBe('9');
    expect(projectSimpleTasks(model).tasks[0].schedulingDeadline).toBe('10');

    // RM priorities follow shorter-period-higher-priority order.
    model = autoAssignSimpleScheduling(model);
    expect(
      projectSimpleTasks(model).tasks.map((task) => [task.name, task.priority]),
    ).toEqual([
      ['sensor', '3'],
      ['control', '2'],
      ['logging', '1'],
    ]);

    // EDF exposes the scheduling deadline independently from task deadline.
    model = setSimpleSchedulerPolicy(model, 'edf');
    expect(projectSimpleTasks(model).tasks[0].schedulingDeadline).toBe('10');
    model = updateSimpleTask(model, sensorId, {
      deadline: '17',
      schedulingDeadline: '30',
    });
    expect(projectSimpleTasks(model).tasks[0].deadline).toBe('17');
    expect(projectSimpleTasks(model).tasks[0].schedulingDeadline).toBe('30');

    // EDF auto-assign copies each task deadline into its scheduling deadline.
    model = autoAssignSimpleScheduling(model);
    expect(
      projectSimpleTasks(model).tasks.map((task) => task.schedulingDeadline),
    ).toEqual(['17', '20', '50']);
    expect(validateVisualModel(model).errors).toEqual([]);
  });

  it('rejects multi-processor, non-periodic and complex models with reasons', () => {
    const multi = createDefaultVisualModel();
    multi.processors.push({ ...multi.processors[0], id: 'extra-cpu', name: 'cpu_2' });
    expect(projectSimpleTasks(multi)).toMatchObject({
      eligible: false,
    });
    expect(projectSimpleTasks(multi).reasons.join(' ')).toContain(
      'exactly one processor',
    );

    const sporadic = createDefaultVisualModel();
    sporadic.transactions[0].externalEvents[0].type = 'Sporadic';
    expect(projectSimpleTasks(sporadic).eligible).toBe(false);
    expect(projectSimpleTasks(sporadic).reasons.join(' ')).toContain('Periodic');

    const singular = createDefaultVisualModel();
    singular.transactions[0].externalEvents[0].type = 'Singular';
    expect(projectSimpleTasks(singular).eligible).toBe(false);
    expect(projectSimpleTasks(singular).reasons.join(' ')).toContain(
      'must be Periodic (found Singular)',
    );

    for (const timingType of [
      'Global_Max_Miss_Ratio',
      'Local_Max_Miss_Ratio',
      'Max_Output_Jitter_Req',
      'Composite',
    ] as const) {
      const specialTiming = createDefaultVisualModel();
      specialTiming.transactions[0].internalEvents[0].timingType = timingType;
      const projection = projectSimpleTasks(specialTiming);
      expect(projection.eligible).toBe(false);
      expect(projection.reasons.join(' ')).toContain(
        'must have a Hard_Global_Deadline timing requirement',
      );
    }

    const composite = createDefaultVisualModel();
    composite.operations[0].type = 'Composite';
    composite.operations[0].compositeOperations = [composite.operations[1].name];
    expect(projectSimpleTasks(composite).eligible).toBe(false);
    expect(projectSimpleTasks(composite).reasons.join(' ')).toContain(
      'Simple operation',
    );

    const extraServer = createDefaultVisualModel();
    extraServer.servers.push({ ...extraServer.servers[0], id: 'extra-srv', name: 'extra' });
    expect(projectSimpleTasks(extraServer).eligible).toBe(false);
    expect(projectSimpleTasks(extraServer).reasons.join(' ')).toContain(
      'scheduling server',
    );

    const overridden = createDefaultVisualModel();
    overridden.operations[0].newSchedParametersType = 'Overridden_Fixed_Priority';
    overridden.operations[0].newSchedParametersPriority = '50';
    const overrideProjection = projectSimpleTasks(overridden);
    expect(overrideProjection.eligible).toBe(false);
    expect(overrideProjection.reasons.join(' ')).toContain(
      'overridden scheduling parameters (New_Sched_Parameters)',
    );
  });
});
