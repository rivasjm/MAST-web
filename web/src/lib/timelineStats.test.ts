import { describe, expect, it } from 'vitest';
import {
  createDefaultVisualModel,
  createEmptyVisualModel,
  generateMastModel,
  type VisualModel,
} from './mastModel';
import { parseMastOutput, type RawRunResult } from './mastOutput';
import {
  addSimpleTask,
  projectSimpleTasks,
  updateSimpleTask,
} from './simpleTasks';
import { simulateTimeline } from './timeline';
import {
  analysisWcrtByTask,
  computeTimelineStats,
  lookupTaskWcrt,
} from './timelineStats';

interface TaskSpec {
  name: string;
  wcet: string;
  period: string;
  deadline: string;
  priority: string;
}

function buildModel(specs: TaskSpec[]): VisualModel {
  let model = createEmptyVisualModel();
  for (const spec of specs) {
    const added = addSimpleTask(model);
    model = updateSimpleTask(added.model, added.taskId, spec);
  }
  return model;
}

describe('timeline statistics', () => {
  it('aggregates processor, flow and task stats with worst observed response', () => {
    const model = buildModel([
      { name: 'high', wcet: '2', period: '4', deadline: '4', priority: '2' },
      { name: 'low', wcet: '3', period: '8', deadline: '8', priority: '1' },
    ]);
    const result = simulateTimeline(
      projectSimpleTasks(model),
      'fixed_priority',
      8,
    );
    const stats = computeTimelineStats(result);

    expect(stats.processor).toMatchObject({
      busy: 7,
      idle: 1,
      slices: 4,
      jobs: 3,
      completed: 3,
      missed: 0,
      unfinished: 0,
      worstResponse: 7,
      worstTaskName: 'low',
      worstJobNumber: 1,
    });
    expect(stats.processor.busyPercent).toBeCloseTo(87.5, 5);
    expect(stats.transactions).toHaveLength(2);
    expect(stats.transactions[0]).toMatchObject({
      jobs: 2,
      completed: 2,
      missed: 0,
      worstResponse: 2,
      worstJobNumber: 1,
    });
    expect(stats.transactions[1]).toMatchObject({
      jobs: 1,
      completed: 1,
      worstResponse: 7,
      worstJobNumber: 1,
    });

    const low = stats.tasks[1];
    expect(low.jobStats).toHaveLength(1);
    expect(low.jobStats[0]).toMatchObject({
      jobNumber: 1,
      release: 0,
      deadline: 8,
      start: 2,
      finish: 7,
      response: 7,
      execution: 3,
      sliceCount: 2,
      missed: false,
      unfinished: false,
      isWorstResponse: true,
    });
    const high = stats.tasks[0];
    expect(high.jobStats.map((job) => job.response)).toEqual([2, 2]);
    expect(high.jobStats.filter((job) => job.isWorstResponse)).toHaveLength(1);
    expect(high.jobStats[0].isWorstResponse).toBe(true);
    expect(stats.globalWorst).toMatchObject({
      taskName: 'low',
      jobNumber: 1,
      response: 7,
    });
  });

  it('counts deadline misses and excludes unfinished jobs from observed responses', () => {
    const model = buildModel([
      {
        name: 'overloaded',
        wcet: '5',
        period: '4',
        deadline: '4',
        priority: '1',
      },
    ]);
    const result = simulateTimeline(
      projectSimpleTasks(model),
      'fixed_priority',
      6,
    );
    const stats = computeTimelineStats(result);
    const task = stats.tasks[0];
    expect(stats.processor.jobs).toBe(2);
    expect(stats.processor.completed).toBe(1);
    expect(stats.processor.unfinished).toBe(1);
    expect(stats.processor.missed).toBe(1);
    expect(task.jobStats).toHaveLength(2);
    expect(task.jobStats[0]).toMatchObject({
      release: 0,
      deadline: 4,
      finish: 5,
      response: 5,
      missed: true,
      unfinished: false,
      isWorstResponse: true,
    });
    expect(task.jobStats[1]).toMatchObject({
      release: 4,
      finish: null,
      response: null,
      unfinished: true,
    });
    expect(task.worstResponse).toBe(5);
  });

  it('extracts MAST WCRT by flow, task, operation and server names', () => {
    const modelText = generateMastModel(
      createDefaultVisualModel(),
      'demo',
      '2026-12-23',
    ).text;
    const stdout = `MAST Version: 1.7.0.1
The system is schedulable
Results:
Real_Time_Situation (
   Model_Name => demo);
Transaction (
   Name => control,
   Results =>
      ((Type => Timing_Result,
        Event_Name => o_control,
        Worst_Global_Response_Times => ((Referenced_Event => e_control, Time_Value => 4.250)),
        Best_Global_Response_Times => ((Referenced_Event => e_control, Time_Value => 1.000)),
        Jitters => ((Referenced_Event => e_control, Time_Value => 2.000)))));
Transaction (
   Name => logging,
   Results =>
      ((Type => Timing_Result,
        Event_Name => o_logging,
        Worst_Global_Response_Times => ((Referenced_Event => e_logging, Time_Value => 1.000E+100)),
        Best_Global_Response_Times => ((Referenced_Event => e_logging, Time_Value => 0.000)),
        Jitters => ((Referenced_Event => e_logging, Time_Value => 1.000E+100)))));
Final analysis status: DONE
`;
    const raw: RawRunResult = {
      exitCode: 0,
      stdout,
      stderr: '',
      durationMs: 10,
    };
    const parsed = parseMastOutput(raw, 'default');
    const byTask = analysisWcrtByTask(parsed, modelText);
    expect(byTask.control).toEqual({ value: '4.250', unbounded: false });
    expect(byTask.control_op).toEqual({ value: '4.250', unbounded: false });
    expect(byTask.control_server).toEqual({ value: '4.250', unbounded: false });
    expect(byTask.logging).toEqual({ value: '1.000E+100', unbounded: true });

    const tasks = projectSimpleTasks(createDefaultVisualModel()).tasks;
    expect(lookupTaskWcrt(byTask, { ...fakeTask(tasks[1]) })).toEqual({
      value: '4.250',
      unbounded: false,
    });
    expect(lookupTaskWcrt(byTask, { ...fakeTask(tasks[2]) })).toEqual({
      value: '1.000E+100',
      unbounded: true,
    });
    expect(lookupTaskWcrt(undefined, { ...fakeTask(tasks[0]) })).toBeNull();
  });
});

function fakeTask(task: {
  id: string;
  name: string;
  wcet: string;
  period: string;
  deadline: string;
  priority: string;
  schedulingDeadline: string;
  sharedResources: string[];
}) {
  return {
    id: task.id,
    index: 0,
    name: task.name,
    color: '#2563eb',
    wcet: task.wcet,
    period: task.period,
    deadline: task.deadline,
    priority: task.priority,
    schedulingDeadline: task.schedulingDeadline,
    resourceIds: task.sharedResources,
    resourceNames: [],
    processorId: 'processor-0',
    processorIndex: 0,
    processorName: 'Processor',
    policy: 'fixed_priority' as const,
    serverPolicy: 'fixed_priority' as const,
    eventKind: 'periodic' as const,
    phase: 0,
  };
}
