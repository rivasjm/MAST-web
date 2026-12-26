import { describe, expect, it } from 'vitest';
import {
  createDefaultVisualModel,
  createEmptyVisualModel,
  type VisualModel,
} from './mastModel';
import {
  addSimpleResource,
  addSimpleTask,
  projectSimpleTasks,
  renameSimpleResource,
  setSimpleSchedulerPolicy,
  updateSimpleTask,
} from './simpleTasks';
import {
  defaultTimelineHorizon,
  hyperperiodTimelineHorizon,
  MAX_TIMELINE_HORIZON,
  simulateTimeline,
} from './timeline';

interface TaskSpec {
  name: string;
  wcet: string;
  period: string;
  deadline: string;
  priority?: string;
  schedulingDeadline?: string;
  sharedResources?: string[];
}

function buildModel(specs: TaskSpec[]): VisualModel {
  let model = createEmptyVisualModel();
  for (const spec of specs) {
    const added = addSimpleTask(model);
    model = updateSimpleTask(added.model, added.taskId, {
      name: spec.name,
      wcet: spec.wcet,
      period: spec.period,
      deadline: spec.deadline,
      priority: spec.priority ?? '1',
      schedulingDeadline: spec.schedulingDeadline ?? spec.deadline,
      sharedResources: spec.sharedResources ?? [],
    });
  }
  return model;
}

function flatSlices(
  result: ReturnType<typeof simulateTimeline>,
): Array<[string, number, number]> {
  return result.slices.map((slice) => [
    result.tasks[slice.taskIndex]?.name ?? '',
    Number(slice.start.toFixed(6)),
    Number(slice.end.toFixed(6)),
  ]);
}

describe('timeline simulator', () => {
  it('computes a hyperperiod default horizon and falls back for huge LCMs', () => {
    const defaultProjection = projectSimpleTasks(createDefaultVisualModel());
    expect(defaultTimelineHorizon(defaultProjection)).toBe(100);

    const huge = buildModel([
      { name: 'a', wcet: '1', period: '7', deadline: '7' },
      { name: 'b', wcet: '1', period: '11', deadline: '11' },
      { name: 'c', wcet: '1', period: '13', deadline: '13' },
    ]);
    expect(defaultTimelineHorizon(projectSimpleTasks(huge))).toBe(26);
    expect(hyperperiodTimelineHorizon(projectSimpleTasks(huge))).toEqual({
      value: 1001,
      capped: false,
    });
    expect(
      hyperperiodTimelineHorizon(projectSimpleTasks(createEmptyVisualModel())),
    ).toBeNull();

    const tooLarge = buildModel([
      { name: 'a', wcet: '1', period: '17', deadline: '17' },
      { name: 'b', wcet: '1', period: '19', deadline: '19' },
      { name: 'c', wcet: '1', period: '23', deadline: '23' },
    ]);
    expect(
      hyperperiodTimelineHorizon(projectSimpleTasks(tooLarge)),
    ).toEqual({ value: MAX_TIMELINE_HORIZON, capped: true });
  });

  it('simulates fixed-priority preemption deterministically', () => {
    const model = buildModel([
      { name: 'high', wcet: '2', period: '4', deadline: '4', priority: '2' },
      { name: 'low', wcet: '3', period: '8', deadline: '8', priority: '1' },
    ]);
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimeline(projection, 'fixed_priority', 8);
    expect(result.jobs).toHaveLength(3);
    expect(flatSlices(result)).toEqual([
      ['high', 0, 2],
      ['low', 2, 4],
      ['high', 4, 6],
      ['low', 6, 7],
    ]);
    expect(result.finishCount).toBe(3);
    expect(result.jobs.every((job) => !job.missed)).toBe(true);
    expect(result.truncated).toBe(false);
  });

  it('uses the EDF scheduling deadline to order jobs', () => {
    let model = buildModel([
      { name: 'first', wcet: '2', period: '10', deadline: '10' },
      { name: 'second', wcet: '2', period: '10', deadline: '10' },
    ]);
    model = setSimpleSchedulerPolicy(model, 'edf');
    const tasks = projectSimpleTasks(model).tasks;
    model = updateSimpleTask(model, tasks[0].id, {
      schedulingDeadline: '50',
    });
    model = updateSimpleTask(model, tasks[1].id, {
      schedulingDeadline: '5',
    });
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimeline(projection, 'edf', 10);
    expect(result.jobs).toHaveLength(2);
    // "second" releases after "first" in model order but has an earlier
    // EDF scheduling deadline, so it must execute first.
    expect(flatSlices(result)).toEqual([
      ['second', 0, 2],
      ['first', 2, 4],
    ]);
  });

  it('implements immediate-ceiling resource locking and blocking', () => {
    let model = buildModel([
      { name: 'high', wcet: '1', period: '4', deadline: '4', priority: '2' },
      { name: 'low', wcet: '5', period: '6', deadline: '6', priority: '1' },
    ]);
    const resource = addSimpleResource(model);
    model = renameSimpleResource(resource.model, resource.resourceId, 'bus');
    const tasks = projectSimpleTasks(model).tasks;
    model = updateSimpleTask(model, tasks[0].id, {
      sharedResources: [resource.resourceId],
    });
    model = updateSimpleTask(model, tasks[1].id, {
      sharedResources: [resource.resourceId],
    });
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimeline(projection, 'fixed_priority', 8);
    // high(0) locks and releases the bus at t=1. low also needs the bus, so it
    // locks it from t=1. When high releases again at t=4 it is blocked by the
    // immediate ceiling / held resource until low finishes at t=6.
    expect(flatSlices(result)).toEqual([
      ['high', 0, 1],
      ['low', 1, 6],
      ['high', 6, 7],
      ['low', 7, 8],
    ]);
    expect(result.slices[1].resources).toEqual(['bus']);
    expect(result.jobs[0].missed).toBe(false);
    expect(result.jobs[1].missed).toBe(false);
  });

  it('marks jobs that overrun their deadline', () => {
    const model = buildModel([
      { name: 'overloaded', wcet: '5', period: '4', deadline: '4', priority: '1' },
    ]);
    const projection = projectSimpleTasks(model);
    const result = simulateTimeline(projection, 'fixed_priority', 6);
    expect(result.jobs).toHaveLength(2);
    expect(result.jobs[0]).toMatchObject({
      release: 0,
      deadline: 4,
      finish: 5,
      missed: true,
    });
    expect(flatSlices(result)[0]).toEqual(['overloaded', 0, 5]);
  });

  it('returns an empty timeline when the saved model has no tasks', () => {
    const projection = projectSimpleTasks(createEmptyVisualModel());
    const result = simulateTimeline(projection, 'fixed_priority', 100);
    expect(result.jobs).toEqual([]);
    expect(result.slices).toEqual([]);
    expect(result.tasks).toEqual([]);
    expect(result.horizon).toBe(100);
  });
});
