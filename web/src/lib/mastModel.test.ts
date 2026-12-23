import { describe, expect, it } from 'vitest';
import {
  assignRateMonotonicPriorities,
  computeUtilization,
  createDefaultVisualModel,
  createVisualTask,
  generateMastModel,
  validateVisualModel,
  type VisualModel,
} from './mastModel';

describe('visual editor: MAST model generation', () => {
  it('generates a valid Fixed_Priority model with the default tasks', () => {
    const model = createDefaultVisualModel();
    const generated = generateMastModel(model, 'demo_fp', '2026-12-23');
    expect(generated.validation.valid).toBe(true);
    expect(generated.validation.errors).toEqual([]);
    expect(generated.validation.utilization).toBeCloseTo(50, 5);
    expect(generated.text).toContain('Model_Name => demo_fp');
    expect(generated.text).toContain('Model_Date => 2026-12-23');
    expect(generated.text).toContain('Type => Regular_Processor');
    expect(generated.text).toContain('Type => Fixed_Priority');
    expect(generated.text).toContain('Type => Fixed_Priority_Policy');
    expect(generated.text).toContain('The_Priority => 3');
    expect(generated.text).toContain('Preassigned => YES');
    expect(generated.text).toContain('Name => sched_cpu_1');
    expect(generated.validation.warnings.join('\n')).toMatch(/All tasks are Fixed/);
    for (const task of model.tasks) {
      expect(generated.text).toContain(`Name => ${task.name}`);
      expect(generated.text).toContain(`Name => ${task.name}_server`);
      expect(generated.text).toContain(`Name => ${task.name}_op`);
      expect(generated.text).toContain(`Name => e_${task.name}`);
      expect(generated.text).toContain(`Name => o_${task.name}`);
      expect(generated.text).toContain('Timing_Requirements =>');
      expect(generated.text).toContain('Type => Hard_Global_Deadline');
    }
  });

  it('generates an EDF model with EDF_Policy and deadlines, without priorities', () => {
    const model: VisualModel = {
      processorName: 'cpu',
      schedulerPolicy: 'edf',
      contextSwitch: '0.5',
      tasks: [
        createVisualTask({
          name: 't1',
          period: '10',
          execution: '2',
          deadline: '8',
          priority: '99',
        }),
      ],
    };
    const generated = generateMastModel(model, 'demo_edf', '2026-12-23');
    expect(generated.validation.valid).toBe(true);
    expect(generated.text).toContain('Type => EDF,');
    expect(generated.text).toContain('Type => EDF_Policy');
    expect(generated.text).toContain('Deadline => 8.00');
    expect(generated.text).toContain('Preassigned => NO');
    expect(generated.text).not.toContain('The_Priority');
    expect(generated.text).not.toContain('Fixed_Priority');
  });

  it('detects invalid names, duplicates, collisions, and out-of-range numbers', () => {
    const model: VisualModel = {
      processorName: 'cpu 1',
      schedulerPolicy: 'fixed_priority',
      contextSwitch: '-1',
      tasks: [
        createVisualTask({ name: '1task', period: '0', execution: '-1', deadline: '5', priority: '0' }),
        createVisualTask({ name: 'duplicate' }),
        createVisualTask({ name: 'duplicate' }),
        createVisualTask({ name: 'other', deadline: '50', priority: '1001' }),
      ],
    };
    const validation = validateVisualModel(model);
    expect(validation.valid).toBe(false);
    const joined = validation.errors.join('\n');
    expect(joined).toMatch(/processor/);
    expect(joined).toMatch(/context switch/);
    expect(joined).toMatch(/period T/);
    expect(joined).toMatch(/execution time C/);
    expect(joined).toMatch(/deadline D/);
    expect(joined).toMatch(/duplicated/);
    expect(joined).toMatch(/priority/);
  });

  it('detects D > T and collisions between derived identifiers', () => {
    const model: VisualModel = {
      processorName: 'cpu',
      schedulerPolicy: 'fixed_priority',
      contextSwitch: '0',
      tasks: [
        createVisualTask({ name: 'x', period: '10', deadline: '20' }),
        createVisualTask({ name: 'x_op', period: '20', deadline: '20' }),
      ],
    };
    const validation = validateVisualModel(model);
    expect(validation.valid).toBe(false);
    expect(validation.errors.join('\n')).toMatch(/cannot exceed period/);
    expect(validation.errors.join('\n')).toMatch(/collides with another generated identifier/);
  });

  it('warns when utilization exceeds 100 % or C > D', () => {
    const model: VisualModel = {
      processorName: 'cpu',
      schedulerPolicy: 'fixed_priority',
      contextSwitch: '0',
      tasks: [
        createVisualTask({ name: 'a', period: '10', execution: '9', deadline: '10', priority: '1' }),
        createVisualTask({ name: 'b', period: '10', execution: '5', deadline: '10', priority: '2' }),
      ],
    };
    const validation = validateVisualModel(model);
    expect(validation.valid).toBe(true);
    expect(validation.utilization).toBeGreaterThan(100);
    expect(validation.warnings.join('\n')).toMatch(/Total utilization/);
  });

  it('assigns RM priorities: shorter period, higher priority', () => {
    const tasks = [
      createVisualTask({ name: 'slow', period: '50', priority: '9' }),
      createVisualTask({ name: 'fast', period: '10', priority: '9' }),
      createVisualTask({ name: 'medium', period: '20', priority: '9' }),
    ];
    const assigned = assignRateMonotonicPriorities(tasks);
    expect(assigned.find((task) => task.name === 'fast')?.priority).toBe('3');
    expect(assigned.find((task) => task.name === 'medium')?.priority).toBe('2');
    expect(assigned.find((task) => task.name === 'slow')?.priority).toBe('1');
  });

  it('computes utilization ignoring non-numeric values', () => {
    const model: VisualModel = {
      processorName: 'cpu',
      schedulerPolicy: 'fixed_priority',
      contextSwitch: '0',
      tasks: [
        createVisualTask({ period: '10', execution: '1' }),
        createVisualTask({ period: 'abc', execution: '2' }),
      ],
    };
    expect(computeUtilization(model)).toBeCloseTo(10, 5);
  });

  it('supports per-task preassigned flags and warns only when all tasks are fixed', () => {
    const model: VisualModel = {
      processorName: 'cpu',
      schedulerPolicy: 'fixed_priority',
      contextSwitch: '0',
      tasks: [
        createVisualTask({
          name: 'fixed_task',
          period: '10',
          execution: '2',
          deadline: '10',
          priority: '5',
          preassigned: true,
        }),
        createVisualTask({
          name: 'assigned_task',
          period: '20',
          execution: '4',
          deadline: '20',
          priority: '1',
          preassigned: false,
        }),
      ],
    };
    const generated = generateMastModel(model, 'mixed', '2026-12-23');
    expect(generated.validation.valid).toBe(true);
    expect(generated.validation.warnings.join('\n')).not.toMatch(/All tasks are Fixed/);
    const fixedBlock = generated.text.slice(
      generated.text.indexOf('Name => fixed_task_server'),
      generated.text.indexOf('Scheduling_Server (', generated.text.indexOf('Name => fixed_task_server')),
    );
    const assignedBlock = generated.text.slice(
      generated.text.indexOf('Name => assigned_task_server'),
      generated.text.indexOf('Scheduling_Server (', generated.text.indexOf('Name => assigned_task_server')),
    );
    expect(fixedBlock).toContain('Preassigned => YES');
    expect(assignedBlock).toContain('Preassigned => NO');

    const allFixed = generateMastModel(
      {
        ...model,
        tasks: model.tasks.map((task) => ({ ...task, preassigned: true })),
      },
      'all_fixed',
      '2026-12-23',
    );
    expect(allFixed.validation.warnings.join('\n')).toMatch(/All tasks are Fixed/);
  });

  it('treats old visual tasks without preassigned as fixed', () => {
    const legacyTask = createVisualTask({ name: 'legacy' });
    delete legacyTask.preassigned;
    const generated = generateMastModel(
      {
        processorName: 'cpu',
        schedulerPolicy: 'fixed_priority',
        contextSwitch: '0',
        tasks: [legacyTask],
      },
      'legacy',
      '2026-12-23',
    );
    expect(generated.text).toContain('Preassigned => YES');
  });
});
