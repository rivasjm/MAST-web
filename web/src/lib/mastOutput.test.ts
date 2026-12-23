import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatTimeValue,
  parseMastOutput,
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

describe('interpretación de la salida de MAST', () => {
  it('interpreta una ejecución schedable con slack, utilización y transacciones', () => {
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

  it('interpreta NOT-SCHEDULABLE con código de salida 0 y resultados parciales', () => {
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

  it('interpreta una restricción no cumplida como ERROR', () => {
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
    expect(parsed.errorTitle).toBe('Restricción de MAST no cumplida');
    expect(parsed.errorMessage).toBe(
      'Classic Rate Monotonic Analysis Restrictions not met: Fixed_Priority_Only',
    );
    expect(parsed.finalStatus).toBe('ERROR (Restriction not met)');
  });

  it('interpreta errores de sintaxis con línea y columna', () => {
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
    expect(parsed.errorMessage).toContain('Línea 1, columna 30');
    expect(parsed.errorTitle).toBe('Error al leer el modelo');
  });

  it('interpreta un parse correcto', () => {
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

  it('gestiona cancelación, timeout y fallo del motor sin salida', () => {
    const cancelled = parseMastOutput(
      base({ exitCode: null, durationMs: 40, failure: 'cancelled', error: 'Cancelada' }),
    );
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.errorTitle).toBe('Ejecución cancelada');
    const timeout = parseMastOutput(
      base({ exitCode: null, durationMs: 10000, failure: 'timeout', error: 'Tiempo' }),
    );
    expect(timeout.status).toBe('TIMEOUT');
    expect(timeout.errorTitle).toBe('Tiempo de ejecución agotado');
    expect(timeout.errorMessage).toBe('Tiempo');
    const crash = parseMastOutput(
      base({ exitCode: null, failure: 'crash', error: 'Fallo del worker' }),
    );
    expect(crash.status).toBe('CRASH');
    expect(crash.errorMessage).toBe('Fallo del worker');
  });

  it('marca resultsParseFailed si la salida estructurada no se puede interpretar', () => {
    const stdout = `MAST Version: 1.7.0.1
The system is schedulable
Results:
Real_Time_Situation ( esto no es valido => (((
Final analysis status: DONE
`;
    const parsed = parseMastOutput(base({ stdout }), 'default');
    expect(parsed.status).toBe('DONE');
    expect(parsed.resultsParseFailed).toBe(true);
  });

  it('expone utilidades de formato', () => {
    expect(formatDuration(12)).toBe('12 ms');
    expect(formatDuration(1500)).toBe('1.50 s');
    expect(formatTimeValue('1.000E+100')).toBe('∞');
    expect(formatTimeValue('2.000')).toBe('2.000');
    expect(parsePercent('51.84%')).toBeCloseTo(51.84, 5);
    expect(parsePercent('n/a')).toBeNull();
    expect(statusLabel('NOT_SCHEDULABLE')).toBe('No schedulable');
  });
});
