import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMastToVisual } from './mastToVisual';
import { generateMastModel, validateVisualModel } from './mastModel';

const WASM = path.resolve(process.cwd(), 'public', 'mast_analysis.wasm');
const RUN_WASI = path.resolve(process.cwd(), '..', 'tests', 'parity', 'run-wasi.mjs');

const EXAMPLES = [
  'e1',
  'e2',
  'caseva_example',
  'edf_example',
  'example_5_3_5_4',
  'example_5_2_4_1',
  'example_5_3_5_2',
  'np_example1_mast',
  'np_table_16',
  'aperiodic_example',
  'example_5_1_2_2',
  'lehoczky_example_3',
  'edf_uni_processor_3_tasks',
  'example_5_3_5_1',
  'example_5_3_5_3',
  'example_5_3_6_4',
  'example_5_3_7_1',
  'polling_server_example',
  'sporadic_server_example',
  'example_5_2_4_2',
  'controller',
  'caseva_multi',
  'example_EDF_3Proc_6Tran',
  'example_EDF_5Proc_8Tran',
  'di_natale_preemptible',
  'di_natale_non_preemptible',
  'di_natale_w_shared_resource',
  'simple_fork_join_3proc',
  'simple_fork_merge_3proc',
  'example_with_offsets',
  'example_with_delays',
  'example_rate_divisor_1',
  'simple_fork',
  'simple_fork_join',
  'example_8_3_1',
  'example_9_3_4',
];

const READ_ONLY_EXAMPLES = ['simple_message', 'linear_transactions_only', 'scada_dist'];

describe('MAST text to visual model parser', () => {
  it.each(EXAMPLES)('parses bundled example %s into a valid graphical model', (example) => {
    const text = readFileSync(
      path.resolve(process.cwd(), '..', 'third_party', 'mast', 'examples', `${example}.txt`),
      'utf8',
    );
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.unsupported).toEqual([]);
    expect(result.model.processors.length).toBeGreaterThan(0);
    expect(result.model.schedulers.length).toBeGreaterThan(0);
    expect(result.model.servers.length).toBeGreaterThan(0);
    expect(result.model.operations.length).toBeGreaterThan(0);
    expect(result.model.transactions.length).toBeGreaterThan(0);
    const validation = validateVisualModel(result.model);
    expect(validation.errors).toEqual([]);
    const generated = generateMastModel(result.model, example, '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Transaction (');
  });

  it.each(READ_ONLY_EXAMPLES)(
    'keeps network constructs in %s as unsupported read-only items',
    (example) => {
      const text = readFileSync(
        path.resolve(process.cwd(), '..', 'third_party', 'mast', 'examples', `${example}.txt`),
        'utf8',
      );
      const result = parseMastToVisual(text);
      expect(result.parsed).toBe(true);
      expect(result.error).toBeUndefined();
      expect(result.unsupported.length).toBeGreaterThan(0);
      expect(result.model.processors.length).toBeGreaterThan(0);
      expect(result.model.transactions.length).toBeGreaterThan(0);
    },
  );

  it.skipIf(!existsSync(WASM))(
    'generates text that the real MAST parser accepts for every bundled example',
    () => {
      for (const example of EXAMPLES) {
        const text = readFileSync(
          path.resolve(process.cwd(), '..', 'third_party', 'mast', 'examples', `${example}.txt`),
          'utf8',
        );
        const parsed = parseMastToVisual(text);
        const generated = generateMastModel(parsed.model, example, '2026-12-25');
        const dir = mkdtempSync(path.join(tmpdir(), 'mast-reverse-'));
        try {
          writeFileSync(path.join(dir, 'model.txt'), generated.text);
          const result = spawnSync(
            process.execPath,
            ['--no-warnings', RUN_WASI, WASM, 'parse', 'model.txt'],
            { cwd: dir, encoding: 'utf8', timeout: 30_000 },
          );
          expect(result.status, `${example}: ${result.stdout}\n${result.stderr}`).toBe(0);
          expect(result.stdout).toContain('Final analysis status: DONE');
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
    },
    120_000,
  );

  const HANDLER_EXAMPLES = [
    'example_with_delays',
    'example_with_offsets',
    'example_rate_divisor_1',
    'check_offset',
    'dron-100-merge',
  ];

  it.each(HANDLER_EXAMPLES)(
    'parses, validates and round-trips handler types in %s',
    (example) => {
      const text = readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          `${example}.txt`,
        ),
        'utf8',
      );
      const result = parseMastToVisual(text);
      expect(result.parsed).toBe(true);
      expect(result.unsupported).toEqual([]);
      const types = new Set(
        result.model.transactions.flatMap((tx) =>
          tx.handlers.map((handler) => handler.type),
        ),
      );
      expect(types.size).toBeGreaterThan(0);
      expect(validateVisualModel(result.model).errors).toEqual([]);
      const safeName = example.replace(/[^A-Za-z0-9_]/g, '_');
      const generated = generateMastModel(result.model, safeName, '2026-12-25');
      expect(generated.validation.errors).toEqual([]);
      if (existsSync(WASM)) {
        const dir = mkdtempSync(path.join(tmpdir(), 'mast-handlers-'));
        try {
          writeFileSync(path.join(dir, 'model.txt'), generated.text);
          const run = spawnSync(
            process.execPath,
            ['--no-warnings', RUN_WASI, WASM, 'parse', 'model.txt'],
            { cwd: dir, encoding: 'utf8', timeout: 30_000 },
          );
          expect(run.status, `${example}: ${run.stdout}\n${run.stderr}`).toBe(0);
          expect(run.stdout).toContain('Final analysis status: DONE');
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
    },
  );

  it('round-trips all handler types through MAST text and the real parser', () => {
    const text = `Model ( Model_Name => handlers );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu, Policy => ( Type => Fixed_Priority ) );
Scheduling_Server ( Type => Regular, Name => srv, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 5, Preassigned => NO ), Scheduler => sched );
Operation ( Type => Simple, Name => op, Worst_Case_Execution_Time => 1.5 );
Transaction ( Type => Regular, Name => fork_join,
  External_Events => ( ( Type => Periodic, Name => e, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => i1 ), ( Type => Regular, Name => i2 ), ( Type => Regular, Name => i3 ), ( Type => Regular, Name => o ) ),
  Event_Handlers => (
    ( Type => Activity, Input_Event => e, Output_Event => i1, Activity_Operation => op, Activity_Server => srv ),
    ( Type => Multicast, Input_Event => i1, Output_Events_List => ( i2, i3 ) ),
    ( Type => Concentrator, Output_Event => o, Input_Events_List => ( i2, i3 ) ) ) );
Transaction ( Type => Regular, Name => delivery_barrier,
  External_Events => ( ( Type => Periodic, Name => e, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => i1 ), ( Type => Regular, Name => i2 ), ( Type => Regular, Name => i3 ), ( Type => Regular, Name => o ) ),
  Event_Handlers => (
    ( Type => Activity, Input_Event => e, Output_Event => i1, Activity_Operation => op, Activity_Server => srv ),
    ( Type => Delivery_Server, Input_Event => i1, Output_Events_List => ( i2, i3 ), Delivery_Policy => RANDOM ),
    ( Type => Barrier, Output_Event => o, Input_Events_List => ( i2, i3 ) ) ) );
Transaction ( Type => Regular, Name => query_barrier,
  External_Events => ( ( Type => Periodic, Name => e, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => i1 ), ( Type => Regular, Name => i2 ), ( Type => Regular, Name => i3 ), ( Type => Regular, Name => o ) ),
  Event_Handlers => (
    ( Type => Activity, Input_Event => e, Output_Event => i1, Activity_Operation => op, Activity_Server => srv ),
    ( Type => Query_Server, Input_Event => i1, Output_Events_List => ( i2, i3 ), Request_Policy => FIFO ),
    ( Type => Barrier, Output_Event => o, Input_Events_List => ( i2, i3 ) ) ) );
Transaction ( Type => Regular, Name => timing_handlers,
  External_Events => ( ( Type => Periodic, Name => e, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => i1 ), ( Type => Regular, Name => i2 ), ( Type => Regular, Name => i3 ), ( Type => Regular, Name => i4 ), ( Type => Regular, Name => i5 ), ( Type => Regular, Name => o ) ),
  Event_Handlers => (
    ( Type => Rate_Divisor, Input_Event => e, Output_Event => i1, Rate_Factor => 2 ),
    ( Type => Activity, Input_Event => i1, Output_Event => i2, Activity_Operation => op, Activity_Server => srv ),
    ( Type => Delay, Input_Event => i2, Output_Event => i3, Delay_Min_Interval => 1, Delay_Max_Interval => 2 ),
    ( Type => Activity, Input_Event => i3, Output_Event => i4, Activity_Operation => op, Activity_Server => srv ),
    ( Type => Offset, Input_Event => i4, Output_Event => i5, Delay_Min_Interval => 0, Delay_Max_Interval => 1, Referenced_Event => e ),
    ( Type => System_Timed_Activity, Input_Event => i5, Output_Event => o, Activity_Operation => op, Activity_Server => srv ) ) );`;
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(true);
    expect(result.unsupported).toEqual([]);
    const types = result.model.transactions.flatMap((tx) =>
      tx.handlers.map((handler) => handler.type),
    );
    expect(new Set(types)).toEqual(
      new Set([
        'Activity',
        'System_Timed_Activity',
        'Concentrator',
        'Barrier',
        'Delivery_Server',
        'Query_Server',
        'Multicast',
        'Rate_Divisor',
        'Delay',
        'Offset',
      ]),
    );
    expect(validateVisualModel(result.model).errors).toEqual([]);
    const generated = generateMastModel(result.model, 'handlers', '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Type => Delivery_Server');
    expect(generated.text).toContain('Delivery_Policy => RANDOM');
    expect(generated.text).toContain('Request_Policy => FIFO');
    expect(generated.text).toContain('Rate_Factor => 2');
    if (existsSync(WASM)) {
      const dir = mkdtempSync(path.join(tmpdir(), 'mast-handlers-all-'));
      try {
        writeFileSync(path.join(dir, 'model.txt'), generated.text);
        const run = spawnSync(
          process.execPath,
          ['--no-warnings', RUN_WASI, WASM, 'parse', 'model.txt'],
          { cwd: dir, encoding: 'utf8', timeout: 30_000 },
        );
        expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
        expect(run.stdout).toContain('Final analysis status: DONE');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('parses periodic, sporadic and optional timing requirements', () => {
    const text = `Model ( Model_Name => p );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu,
  Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1));
Scheduling_Server ( Type => Regular, Name => srv,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 5, Preassigned => NO ),
  Scheduler => sched);
Operation ( Type => Simple, Name => op, Worst_Case_Execution_Time => 1.5 );
Transaction ( Type => regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => ev, Period => 10 ),
                       ( Type => Sporadic, Name => sp, Min_Interarrival => 20 ) ),
  Internal_Events => ( ( Type => Regular, Name => out ),
                       ( Type => Regular, Name => dl,
                         Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 10, Referenced_Event => ev ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => sp, Output_Event => out,
                        Activity_Operation => op, Activity_Server => srv ) ) );`;
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(true);
    expect(result.unsupported).toEqual([]);
    expect(result.model.transactions[0].externalEvents.map((event) => event.type)).toEqual([
      'Periodic',
      'Sporadic',
    ]);
    expect(result.model.transactions[0].internalEvents[0].timingType).toBe('');
    expect(result.model.transactions[0].internalEvents[1].timingType).toBe(
      'Hard_Global_Deadline',
    );
    expect(validateVisualModel(result.model).errors).toEqual([]);
  });

  it('reports unsupported constructs instead of silently dropping them', () => {
    const text = `Model ( Model_Name => weird );
Network ( Type => Packet_Based_Network, Name => net );`;
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(false);
  });

  it('returns a parse error for an empty or malformed model', () => {
    expect(parseMastToVisual('').parsed).toBe(false);
    expect(parseMastToVisual('Model ( Model_Name => x').parsed).toBe(false);
  });
});
