import { describe, expect, it } from 'vitest';
import {
  buildTaskRows,
  normalizePreassigned,
  parseModelStructure,
  resolveOutputEvent,
  summarizeModelStructure,
} from './modelStructure';
import { parseMastOutput, type RawRunResult } from './mastOutput';
import { createDefaultVisualModel, generateMastModel } from './mastModel';

const VISUAL_MODEL = generateMastModel(
  createDefaultVisualModel(),
  'demo',
  '2026-12-23',
).text;

const RESULTS: RawRunResult = {
  exitCode: 0,
  stderr: '',
  durationMs: 10,
  stdout: `MAST Version: 1.7.0.1
The system is schedulable
Results:
Real_Time_Situation (
   Model_Name => demo);
Transaction (
   Name => control,
   Results =>
      ((Type => Slack, Value => 120.00%),
       (Type => Timing_Result,
        Event_Name => o_control,
        Num_Of_Suspensions => 0,
        Worst_Blocking_Time => 0.500,
        Worst_Global_Response_Times => ((Referenced_Event => e_control, Time_Value => 4.000)),
        Best_Global_Response_Times => ((Referenced_Event => e_control, Time_Value => 1.000)),
        Jitters => ((Referenced_Event => e_control, Time_Value => 2.000)))));
Processing_Resource (
   Name => cpu_1,
   Results => ((Type => Utilization, Total => 50.00%)));
Final analysis status: DONE
`,
};

describe('MAST model structure parser and result join', () => {
  it('parses processors, servers, operations, transactions, and handlers', () => {
    const structure = parseModelStructure(VISUAL_MODEL);
    expect(structure.modelName).toBe('demo');
    expect(structure.processors).toEqual(['cpu_1']);
    expect(structure.servers).toHaveLength(3);
    expect(structure.operations.map((op) => op.name)).toEqual([
      'sensor_op',
      'control_op',
      'logging_op',
    ]);
    expect(structure.transactions).toHaveLength(3);
    const control = structure.transactions.find((tx) => tx.name === 'control');
    expect(control?.handlers[0]).toMatchObject({
      inputEvent: 'e_control',
      outputEvent: 'o_control',
      operation: 'control_op',
      server: 'control_server',
    });
    expect(control?.deadlines[0]).toMatchObject({
      deadline: '20.00',
      referencedEvent: 'e_control',
    });
  });

  it('joins output events to operations and servers without guessing', () => {
    const structure = parseModelStructure(VISUAL_MODEL);
    const resolved = resolveOutputEvent(structure, 'o_control');
    expect(resolved.resolved).toBe(true);
    expect(resolved.operation?.name).toBe('control_op');
    expect(resolved.server?.name).toBe('control_server');
    expect(resolved.period).toBe('20.00');
    expect(resolved.deadline).toBe('20.00');
    expect(resolved.execution).toBe('4.00');

    const missing = resolveOutputEvent(structure, 'o_does_not_exist');
    expect(missing.resolved).toBe(false);
    expect(missing.unresolvedReason).toContain('not found');
  });

  it('builds task rows with response/deadline data and explicit unresolved rows', () => {
    const parsed = parseMastOutput(RESULTS, 'default');
    const rows = buildTaskRows(parsed, VISUAL_MODEL);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      event: 'o_control',
      flow: 'control',
      resolved: true,
      operation: 'control_op',
      server: 'control_server',
      policy: 'Fixed_Priority_Policy',
      period: '20.00',
      execution: '4.00',
      deadline: '20.00',
      priority: '2',
      worstResponse: '4.000',
      bestResponse: '1.000',
      jitter: '2.000',
      blocking: '0.500',
      suspensions: '0',
      slack: '120.00%',
      utilizationPercent: 20,
      deadlineNumeric: 20,
      responseNumeric: 4,
    });

    const unresolved = buildTaskRows(parsed, 'Model ( Model_Name => empty);');
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0].resolved).toBe(false);
    expect(unresolved[0].unresolvedReason).toContain('o_control');
    expect(unresolved[0].operation).toBeUndefined();
    expect(unresolved[0].deadline).toBeUndefined();
  });

  it('uses assigned model parameters when present', () => {
    const parsed = parseMastOutput(RESULTS, 'default');
    const assigned = VISUAL_MODEL.replace(
      'The_Priority => 2,\n        Preassigned => YES',
      'The_Priority => 42,\n        Preassigned => NO',
    );
    const rows = buildTaskRows(parsed, VISUAL_MODEL, assigned);
    expect(rows[0].priority).toBe('42');
    expect(rows[0].preassigned).toBe('NO');
  });

  it('summarizes model structure and normalizes preassigned flags', () => {
    const summary = summarizeModelStructure(VISUAL_MODEL).join('\n');
    expect(summary).toContain('Model: demo');
    expect(summary).toContain('Processing resources: 1');
    expect(summary).toContain('Fixed_Priority');
    expect(summary).toContain('Transactions: 3');
    expect(normalizePreassigned('yes')).toBe('YES');
    expect(normalizePreassigned('No')).toBe('NO');
    expect(normalizePreassigned(undefined)).toBeUndefined();
  });
});
