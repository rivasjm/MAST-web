import { describe, expect, it } from 'vitest';
import {
  buildTaskRows,
  getTransactionOutputEvents,
  isTransactionSchedulable,
  normalizePreassigned,
  parseModelStructure,
  resolveOutputEvent,
  resolveTransactionOutputResult,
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
      internalEventName: 'o_control',
      requirementType: 'Hard_Global_Deadline',
    });
  });

  it('resolves the single transaction output event, its deadline and status', () => {
    const structure = parseModelStructure(VISUAL_MODEL);
    const parsed = parseMastOutput(RESULTS, 'default');
    const control = structure.transactions.find((tx) => tx.name === 'control');
    expect(control).toBeDefined();
    if (!control) return;
    expect(getTransactionOutputEvents(control)).toEqual(['o_control']);
    const summary = resolveTransactionOutputResult(parsed.transactions[0], control);
    expect(summary).toMatchObject({
      outputEvent: 'o_control',
      deadline: '20.00',
      referencedEvent: 'e_control',
      worstResponse: '4.000',
      worstUnbounded: false,
      responseNumeric: 4,
      deadlineNumeric: 20,
    });
    expect(isTransactionSchedulable(parsed.transactions[0], control)).toBe(true);
  });

  it('hides output-level data without one unique output deadline but always computes status', () => {
    const model = `Transaction (
   Type => Regular,
   Name => t1,
   External_Events => ((Type => Periodic, Name => e1, Period => 100)),
   Internal_Events => (
      (Type => Regular, Name => o1,
       Timing_Requirements => (Type => Hard_Global_Deadline, Deadline => 5, Referenced_Event => e1)),
      (Type => Regular, Name => o2)),
   Event_Handlers => (
      (Type => Activity, Input_Event => e1, Output_Event => o1, Activity_Operation => op, Activity_Server => srv),
      (Type => Activity, Input_Event => o1, Output_Event => o2, Activity_Operation => op, Activity_Server => srv)));`;
    const stdout = `MAST Version: 1.7.0.1
The system is schedulable
Results:
Transaction (
   Name => t1,
   Results => (
      (Type => Timing_Result, Event_Name => o1,
       Worst_Global_Response_Times => ((Referenced_Event => e1, Time_Value => 6.000))),
      (Type => Timing_Result, Event_Name => o2,
       Worst_Global_Response_Times => ((Referenced_Event => e1, Time_Value => 7.000)))));
Final analysis status: DONE
`;
    const parsed = parseMastOutput(
      { exitCode: 1, stderr: '', durationMs: 5, stdout },
      'default',
    );
    const structure = parseModelStructure(model);
    const tx = structure.transactions[0];
    expect(getTransactionOutputEvents(tx)).toEqual(['o2']);
    // o2 has no deadline: output-level data is hidden at first level.
    expect(resolveTransactionOutputResult(parsed.transactions[0], tx)).toBeUndefined();
    // But o1's deadline (5) is violated by its response (6).
    expect(isTransactionSchedulable(parsed.transactions[0], tx)).toBe(false);
    // Meeting every transaction deadline makes the transaction schedulable,
    // even when the terminal output event has no deadline.
    const okStdout = stdout.replace('Time_Value => 6.000', 'Time_Value => 4.000');
    const okParsed = parseMastOutput(
      { exitCode: 0, stderr: '', durationMs: 5, stdout: okStdout },
      'default',
    );
    expect(isTransactionSchedulable(okParsed.transactions[0], tx)).toBe(true);
    // With a unique output deadline the output-level summary is available.
    const withOutputDeadline = model.replace(
      '(Type => Regular, Name => o2)',
      '(Type => Regular, Name => o2, Timing_Requirements => (Type => Hard_Global_Deadline, Deadline => 10, Referenced_Event => e1))',
    );
    const outputStructure = parseModelStructure(withOutputDeadline);
    const outputTx = outputStructure.transactions[0];
    const summary = resolveTransactionOutputResult(
      parsed.transactions[0],
      outputTx,
    );
    expect(summary).toMatchObject({
      outputEvent: 'o2',
      deadline: '10',
      worstResponse: '7.000',
      responseNumeric: 7,
      deadlineNumeric: 10,
    });
    expect(isTransactionSchedulable(parsed.transactions[0], outputTx)).toBe(false);
  });

  it('hides output-level data when the transaction has multiple output events', () => {
    const model = `Transaction (
   Type => Regular,
   Name => t1,
   External_Events => ((Type => Periodic, Name => e1, Period => 100)),
   Internal_Events => (
      (Type => Regular, Name => o1,
       Timing_Requirements => (Type => Hard_Global_Deadline, Deadline => 5, Referenced_Event => e1)),
      (Type => Regular, Name => o2)),
   Event_Handlers => (
      (Type => Activity, Input_Event => e1, Output_Event => o1, Activity_Operation => op, Activity_Server => srv),
      (Type => Activity, Input_Event => e1, Output_Event => o2, Activity_Operation => op, Activity_Server => srv)));`;
    const parsed = parseMastOutput(
      {
        exitCode: 0,
        stderr: '',
        durationMs: 5,
        stdout: `MAST Version: 1.7.0.1
The system is schedulable
Results:
Transaction (
   Name => t1,
   Results => ((Type => Timing_Result, Event_Name => o1,
      Worst_Global_Response_Times => ((Referenced_Event => e1, Time_Value => 4.000)))));
Final analysis status: DONE
`,
      },
      'default',
    );
    const structure = parseModelStructure(model);
    const tx = structure.transactions[0];
    expect(getTransactionOutputEvents(tx)).toEqual(['o1', 'o2']);
    expect(resolveTransactionOutputResult(parsed.transactions[0], tx)).toBeUndefined();
    expect(isTransactionSchedulable(parsed.transactions[0], tx)).toBe(true);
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

  it('joins result events case-insensitively when MAST lowercases identifiers', () => {
    const model = `Processing_Resource ( Type => Fixed_Priority_Processor, Name => CPU_1 );
Scheduling_Server ( Type => Fixed_Priority, Name => Task_1, Server_Sched_Parameters => ( Type => Fixed_Priority_policy, The_Priority => 60, Preassigned => No ), Server_Processing_Resource => CPU_1 );
Operation ( Type => Simple, Name => a1, Worst_Case_Execution_Time => 2 );
Transaction ( Type => Regular, Name => T1,
  External_Events => ( ( Type => Periodic, Name => E1, Period => 40 ) ),
  Internal_Events => ( ( Type => regular, Name => O1, Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 40, Referenced_Event => E1 ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => E1, Output_Event => O1, Activity_Operation => a1, Activity_Server => Task_1 ) ) );`;
    const raw: RawRunResult = {
      exitCode: 0,
      stderr: '',
      durationMs: 5,
      stdout: `MAST Version: 1.7.0.1
The system is schedulable
Results:
Real_Time_Situation (
   Model_Name => demo);
Transaction (
   Name => t1,
   Results =>
      ((Type => Timing_Result,
        Event_Name => o1,
        Worst_Global_Response_Times => ((Referenced_Event => e1, Time_Value => 20.000)),
        Best_Global_Response_Times => ((Referenced_Event => e1, Time_Value => 0.000)),
        Jitters => ((Referenced_Event => e1, Time_Value => 20.000)))));
Final analysis status: DONE
`,
    };
    const parsed = parseMastOutput(raw, 'default');
    const rows = buildTaskRows(parsed, model);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      resolved: true,
      flow: 't1',
      event: 'o1',
      transactionName: 'T1',
      taskName: 'Task_1',
      operation: 'a1',
      server: 'Task_1',
      period: '40',
      deadline: '40',
      execution: '2',
      worstResponse: '20.000',
    });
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
