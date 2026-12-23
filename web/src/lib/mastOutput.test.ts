import { describe, expect, it } from 'vitest';
import {
  diffServerParameters,
  formatDuration,
  formatTimeValue,
  parseAssignedModel,
  parseMastOutput,
  parseModelServers,
  parsePercent,
  statusLabel,
  type RawRunResult,
} from './mastOutput';

const base = (overrides: Partial<RawRunResult> = {}): RawRunResult => ({
  exitCode: 0,
  stdout: '',
  stderr: '',
  durationMs: 12,
  ...overrides,
});

const SUCCESS_OUTPUT = `MAST Version: 1.7.0.1
Parsing input file: model.txt
Priorities are all in range
Calculating Ceilings
Warning: resource r1 has unoptimized ceiling
Final invocation of the analysis tool...
The system is schedulable
Results:
Real_Time_Situation (
   Model_Name         => demo_fp,
   Model_Date         => 2026-12-23,
   Generation_Tool    => "MAST Schedulability Analysis, version 1.7.0.1",
   Generation_Profile => "mast_analysis.wasm default -c -s model.txt",
   Generation_Date    => 2026-12-23T10:12:06,
   Results            => 
       ((Type   => Slack,
         Value  => 149.22%)));

Transaction (
   Name     => task_a,
   Results  => 
       ((Type   => Slack,
         Value  => 298.44%),
        (Type                          => Timing_Result,
         Event_Name                    => o_a,
         Num_Of_Suspensions            => 0,
         Worst_Blocking_Time           => 0.500,
         Worst_Global_Response_Times   => 
            ((Referenced_Event => e_a,
              Time_Value       => 2.000)),
         Best_Global_Response_Times    => 
            ((Referenced_Event => e_a,
              Time_Value       => 0.000)),
         Jitters                       => 
            ((Referenced_Event => e_a,
              Time_Value       => 2.000)))));

Transaction (
   Name     => task_b,
   Results  => 
       ((Type                          => Timing_Result,
         Event_Name                    => o_b,
         Num_Of_Suspensions            => 1,
         Worst_Blocking_Time           => 1.000,
         Worst_Global_Response_Times   => 
            ((Referenced_Event => e_b,
              Time_Value       => 1.000E+100)),
         Best_Global_Response_Times   => 
            ((Referenced_Event => e_b,
              Time_Value       => 0.000)),
         Jitters                       => 
            ((Referenced_Event => e_b,
              Time_Value       => 1.000E+100)))));

Processing_Resource (
   Name     => cpu_1,
   Results  => 
       ((Type   => Slack,
         Value  => 151.54%),
        (Type   => Utilization,
         Total  => 40.00%),
        (Type   => Ceiling,
         Value  => 30)));

Final analysis status: DONE
`;

describe('MAST output parsing', () => {
  it('parses a schedulable run with slack, utilization, and transactions', () => {
    const parsed = parseMastOutput(base({ stdout: SUCCESS_OUTPUT }), 'default');
    expect(parsed.status).toBe('DONE');
    expect(parsed.schedulable).toBe(true);
    expect(parsed.version).toBe('1.7.0.1');
    expect(parsed.exitCode).toBe(0);
    expect(parsed.system.modelName).toBe('demo_fp');
    expect(parsed.system.slack).toBe('149.22%');
    expect(parsed.system.metadata.Generation_Tool).toContain('MAST Schedulability');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0]).toMatchObject({
      name: 'task_a',
      slack: '298.44%',
    });
    expect(parsed.transactions[0].timingResults).toHaveLength(1);
    expect(parsed.transactions[0].timingResults[0]).toMatchObject({
      eventName: 'o_a',
      numSuspensions: '0',
      worstBlockingTime: '0.500',
    });
    expect(parsed.transactions[0].timingResults[0].worstResponseTimes).toEqual([
      { event: 'e_a', value: '2.000' },
    ]);
    expect(parsed.transactions[0].timingResults[0].jitters).toEqual([
      { event: 'e_a', value: '2.000' },
    ]);
    expect(parsed.transactions[1].timingResults[0].worstResponseTimes[0].value).toBe(
      '1.000E+100',
    );
    expect(parsed.resources).toHaveLength(1);
    expect(parsed.resources[0]).toMatchObject({
      name: 'cpu_1',
      slack: '151.54%',
      utilization: '40.00%',
    });
    expect(parsed.resources[0].extra).toEqual([
      { type: 'Ceiling', label: 'Value', value: '30' },
    ]);
    expect(parsed.warnings).toContain('Warning: resource r1 has unoptimized ceiling');
    expect(parsed.resultsParseFailed).toBe(false);
  });

  it('parses NOT-SCHEDULABLE with exit code 0 and partial results', () => {
    const stdout = `MAST Version: 1.7.0.1
Parsing input file: model.txt
Priorities are all in range
Final invocation of the analysis tool...
Processor cpu_1 exceeds 100% utilization
------------------------------------
   WARNING: UTILIZATION OVER 100%
------------------------------------
Timing requirements not met
Results:
Real_Time_Situation (
   Model_Name         => overload,
   Model_Date         => 2026-12-23);

Processing_Resource (
   Name     => cpu_1,
   Results  => 
       ((Type   => Utilization,
         Total  => 100.00%)));

Final analysis status: NOT-SCHEDULABLE
`;
    const parsed = parseMastOutput(base({ stdout }), 'default');
    expect(parsed.status).toBe('NOT_SCHEDULABLE');
    expect(parsed.schedulable).toBe(false);
    expect(parsed.exitCode).toBe(0);
    expect(parsed.resources[0].utilization).toBe('100.00%');
    expect(parsed.transactions).toEqual([]);
    expect(parsed.warnings.join('\n')).toMatch(/UTILIZATION OVER 100%/);
  });

  it('parses a restriction not met as ERROR', () => {
    const stdout = `MAST Version: 1.7.0.1
Parsing input file: model.txt
Priorities are all in range
Final invocation of the analysis tool...
Restriction Not Met
Classic Rate Monotonic Analysis Restrictions not met: Fixed_Priority_Only

Final analysis status: ERROR (Restriction not met)
`;
    const parsed = parseMastOutput(base({ exitCode: 1, stdout }), 'classic_rm');
    expect(parsed.status).toBe('ERROR');
    expect(parsed.errorTitle).toBe('MAST restriction not met');
    expect(parsed.errorMessage).toBe(
      'Classic Rate Monotonic Analysis Restrictions not met: Fixed_Priority_Only',
    );
    expect(parsed.finalStatus).toBe('ERROR (Restriction not met)');
  });

  it('parses syntax errors with line and column', () => {
    const stdout = `MAST Version: 1.7.0.1
Parsing input file: model.txt
  Error at line 1 Col: 30- 0: Syntax Error
******************************************
Error list output in file: mast_parser.lis
In: /
******************************************
`;
    const parsed = parseMastOutput(base({ exitCode: 1, stdout }), 'parse');
    expect(parsed.status).toBe('PARSE_ERROR');
    expect(parsed.parseError).toMatchObject({ line: 1, col: 30, message: 'Syntax Error' });
    expect(parsed.errorMessage).toContain('Line 1, column 30');
    expect(parsed.errorTitle).toBe('Error reading the model');
  });

  it('parses successful parse output', () => {
    const stdout = `MAST Version: 1.7.0.1
Parsing input file: model.txt
Priorities are all in range
Final analysis status: DONE
`;
    const parsed = parseMastOutput(base({ stdout }), 'parse');
    expect(parsed.status).toBe('DONE');
    expect(parsed.schedulable).toBeNull();
    expect(parsed.transactions).toEqual([]);
    expect(parsed.version).toBe('1.7.0.1');
  });

  it('handles cancellation, timeout, and engine failure without output', () => {
    const cancelled = parseMastOutput(
      base({ exitCode: null, durationMs: 40, failure: 'cancelled', error: 'Cancelled' }),
    );
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.errorTitle).toBe('Run cancelled');
    const timeout = parseMastOutput(
      base({ exitCode: null, durationMs: 10000, failure: 'timeout', error: 'Timeout' }),
    );
    expect(timeout.status).toBe('TIMEOUT');
    expect(timeout.errorTitle).toBe('Execution timed out');
    expect(timeout.errorMessage).toBe('Timeout');
    const crash = parseMastOutput(
      base({ exitCode: null, failure: 'crash', error: 'Worker failure' }),
    );
    expect(crash.status).toBe('CRASH');
    expect(crash.errorMessage).toBe('Worker failure');
  });

  it('sets resultsParseFailed when structured output cannot be parsed', () => {
    const stdout = `MAST Version: 1.7.0.1
The system is schedulable
Results:
Real_Time_Situation ( this is not valid => (((
Final analysis status: DONE
`;
    const parsed = parseMastOutput(base({ stdout }), 'default');
    expect(parsed.status).toBe('DONE');
    expect(parsed.resultsParseFailed).toBe(true);
  });

  it('parses assigned scheduling parameters from a dumped model', () => {
    const text = `Scheduling_Server (
   Type                       => Regular,
   Name                       => task_1,
   Server_Sched_Parameters    =>
      ( Type         => Fixed_Priority_Policy,
        The_Priority => 27306,
        Preassigned  => NO),
   Scheduler                  => cpu_1);

Scheduling_Server (
   Type                       => Regular,
   Name                       => task_2,
   Server_Sched_Parameters    =>
      ( Type         => EDF_Policy,
        Deadline     => 12.500,
        Preassigned  => NO),
   Scheduler                  => cpu_1);
`;
    expect(parseAssignedModel(text)).toEqual([
      {
        name: 'task_1',
        policy: 'Fixed_Priority_Policy',
        priority: '27306',
        deadline: undefined,
        preassigned: 'NO',
        scheduler: 'cpu_1',
      },
      {
        name: 'task_2',
        policy: 'EDF_Policy',
        priority: undefined,
        deadline: '12.500',
        preassigned: 'NO',
        scheduler: 'cpu_1',
      },
    ]);
  });

  it('exposes formatting utilities', () => {
    expect(formatDuration(12)).toBe('12 ms');
    expect(formatDuration(1500)).toBe('1.50 s');
    expect(formatTimeValue('1.000E+100')).toBe('∞');
    expect(formatTimeValue('2.000')).toBe('2.000');
    expect(parsePercent('51.84%')).toBeCloseTo(51.84, 5);
    expect(parsePercent('n/a')).toBeNull();
    expect(statusLabel('NOT_SCHEDULABLE')).toBe('Not schedulable');
  });

  it('parses servers in arbitrary models, including lowercase policy names', () => {
    const text = `Scheduling_Server (
   Type => Fixed_Priority,
   Name => Task_1,
   Server_Sched_Parameters => (
      Type => Fixed_Priority_policy,
      The_Priority => 60,
      Preassigned => No),
   Server_Processing_Resource => CPU_1);`;
    const servers = parseModelServers(text);
    expect(servers).toHaveLength(1);
    expect(servers[0]).toMatchObject({
      name: 'Task_1',
      policy: 'Fixed_Priority_policy',
      priority: '60',
      preassigned: 'No',
      scheduler: 'CPU_1',
    });
  });

  it('diffs scheduling parameters before and after assignment', () => {
    const before = [
      { name: 'a', policy: 'Fixed_Priority_Policy', priority: '1', preassigned: 'NO' },
      { name: 'b', policy: 'Fixed_Priority_Policy', priority: '2', preassigned: 'YES' },
    ];
    const unchanged = [
      { name: 'a', policy: 'Fixed_Priority_Policy', priority: '1.00', preassigned: 'NO' },
      { name: 'b', policy: 'Fixed_Priority_Policy', priority: '2', preassigned: 'YES' },
    ];
    const same = diffServerParameters(before, unchanged);
    expect(same.compared).toBe(true);
    expect(same.hasChanges).toBe(false);
    expect(same.rows.every((row) => !row.changed)).toBe(true);

    const after = [
      { name: 'a', policy: 'Fixed_Priority_Policy', priority: '15', preassigned: 'NO' },
      { name: 'b', policy: 'Fixed_Priority_Policy', priority: '2', preassigned: 'YES' },
    ];
    const changed = diffServerParameters(before, after);
    expect(changed.hasChanges).toBe(true);
    const row = changed.rows.find((item) => item.server === 'a');
    expect(row?.changed).toBe(true);
    expect(row?.changes).toEqual([{ field: 'priority', before: '1', after: '15' }]);
    expect(changed.rows.find((item) => item.server === 'b')?.changed).toBe(false);

    expect(diffServerParameters([], []).compared).toBe(false);
  });
});
