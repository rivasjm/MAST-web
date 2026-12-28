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
  'linear_transactions_only',
  'simple_message',
  'scada_dist',
];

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

  it('parses Packet_Based_Network, drivers and Message_Transmission in simple_message and scada_dist', () => {
    const simple = parseMastToVisual(
      readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          'simple_message.txt',
        ),
        'utf8',
      ),
    );
    expect(simple.unsupported).toEqual([]);
    expect(simple.model.networks[0]).toMatchObject({
      name: 'net1',
      type: 'Packet_Based_Network',
      transmission: 'HALF_DUPLEX',
      throughput: '1000.0',
      maxPacketSize: '10000.0',
      minPacketSize: '10000.0',
      schedulerName: 'net1',
    });

    const scada = parseMastToVisual(
      readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          'scada_dist.txt',
        ),
        'utf8',
      ),
    );
    expect(scada.unsupported).toEqual([]);
    const canBus = scada.model.networks.find((network) => network.name === 'can_bus');
    expect(canBus).toMatchObject({
      type: 'Packet_Based_Network',
      throughput: '100.00',
      maxBlocking: '0.103000',
      maxPacketSize: '64.00',
      minPacketSize: '8.00',
      schedulerName: 'can_scheduler',
      packetOverheadMaxSize: '3.00',
    });
    expect(canBus?.drivers).toHaveLength(2);
    expect(canBus?.drivers[0]).toMatchObject({
      type: 'Packet_Driver',
      packetServer: 'can_bus_isr',
      packetSendOperation: 'can_send',
      packetReceiveOperation: 'can_receive',
      rtaOverheadModel: 'COUPLED',
    });
    expect(
      scada.model.operations.find((operation) => operation.name === 'temp_msg'),
    ).toMatchObject({
      type: 'Message_Transmission',
      maxMessageSize: '8.00',
      avgMessageSize: '8.00',
      minMessageSize: '8.00',
    });
    expect(
      scada.model.processors.find((processor) => processor.name === 'cpu1')
        ?.systemTimer,
    ).toMatchObject({ type: 'Alarm_Clock', worstOverhead: '0.003000' });
    expect(validateVisualModel(scada.model).errors).toEqual([]);
    // Regenerated text must be accepted by the real MAST parser (covered by the
    // bundled-example parser test above).
    expect(generateMastModel(scada.model, 'scada_dist').text).toContain(
      'Type                          => Packet_Based_Network',
    );
  });

  it('round-trips Fixed_Priority_Network List_of_Drivers for Packet, Character and RTEP drivers', () => {
    const text = `Model ( Model_Name => fpn_drivers );
Processing_Resource ( Type => Regular_Processor, Name => cpu1, Speed_Factor => 1 );
Processing_Resource ( Type => Regular_Processor, Name => cpu2, Speed_Factor => 1 );
Processing_Resource ( Type => Regular_Processor, Name => cpu3, Speed_Factor => 1 );
Scheduler ( Type => Primary_Scheduler, Name => sched1, Host => cpu1, Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduler ( Type => Primary_Scheduler, Name => sched2, Host => cpu2, Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduler ( Type => Primary_Scheduler, Name => sched3, Host => cpu3, Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Processing_Resource (
  Type => Fixed_Priority_Network,
  Name => net,
  Max_Priority => 600,
  Min_Priority => 1,
  Packet_Worst_Overhead => 25,
  Packet_Avg_Overhead => 20,
  Packet_Best_Overhead => 15,
  Transmission => Full_Duplex,
  Max_Blocking => 7.5,
  Max_Packet_Transmission_Time => 300,
  Min_Packet_Transmission_Time => 150,
  Speed_Factor => 2,
  List_of_Drivers => (
    ( Type => Packet_Driver, Message_Partitioning => YES, RTA_Overhead_Model => COUPLED,
      Packet_Server => pkt_srv1, Packet_Send_Operation => send1, Packet_Receive_Operation => recv1 ),
    ( Type => Character_Packet_Driver, Message_Partitioning => NO, RTA_Overhead_Model => DECOUPLED,
      Packet_Server => pkt_srv2, Packet_Send_Operation => send2, Packet_Receive_Operation => recv2,
      Character_Server => char_srv, Character_Send_Operation => char_send, Character_Receive_Operation => char_recv,
      Character_Transmission_Time => 12.5 ),
    ( Type => RTEP_Packet_Driver, Message_Partitioning => YES, RTA_Overhead_Model => COUPLED,
      Packet_Server => pkt_srv3, Packet_Send_Operation => send3, Packet_Receive_Operation => recv3,
      Number_Of_Stations => 10, Token_Delay => 2.5, Failure_Timeout => 100,
      Token_Transmission_Retries => 3, Packet_Transmission_Retries => 4,
      Packet_Interrupt_Server => char_srv, Packet_ISR_Operation => isr_op,
      Token_Check_Operation => tok_check, Token_Manage_Operation => tok_manage,
      Packet_Discard_Operation => pkt_discard, Token_Retransmission_Operation => tok_retx,
      Packet_Retransmission_Operation => pkt_retx )
  )
);
Scheduling_Server ( Type => Regular, Name => pkt_srv1, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 10, Preassigned => NO ), Scheduler => sched1 );
Scheduling_Server ( Type => Regular, Name => pkt_srv2, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 10, Preassigned => NO ), Scheduler => sched2 );
Scheduling_Server ( Type => Regular, Name => char_srv, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 9, Preassigned => NO ), Scheduler => sched2 );
Scheduling_Server ( Type => Regular, Name => pkt_srv3, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 10, Preassigned => NO ), Scheduler => sched3 );
Scheduling_Server ( Type => Fixed_Priority, Name => net_srv, Server_Sched_Parameters => ( Type => Non_Preemptible_FP_Policy, The_Priority => 5, Preassigned => NO ), Server_Processing_Resource => net );
Operation ( Type => Simple, Name => send1, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => recv1, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => send2, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => recv2, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => send3, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => recv3, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => char_send, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => char_recv, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => isr_op, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => tok_check, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => tok_manage, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => pkt_discard, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => tok_retx, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => pkt_retx, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => app_op, Worst_Case_Execution_Time => 5 );
Transaction ( Type => Regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => e, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => out, Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 100, Referenced_Event => e ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => e, Output_Event => out, Activity_Operation => app_op, Activity_Server => net_srv ) ) );`;
    const parsed = parseMastToVisual(text);
    expect(parsed.parsed).toBe(true);
    expect(parsed.error).toBeUndefined();
    expect(parsed.unsupported).toEqual([]);
    expect(parsed.unsupported.join('\n')).not.toContain(
      'List_of_Drivers on Fixed_Priority_Network is not supported',
    );
    const net = parsed.model.networks[0];
    expect(net).toMatchObject({
      name: 'net',
      type: 'Fixed_Priority_Network',
      maxPriority: '600',
      minPriority: '1',
      packetWorstOverhead: '25',
      packetAvgOverhead: '20',
      packetBestOverhead: '15',
      transmission: 'FULL_DUPLEX',
      maxBlocking: '7.5',
      speedFactor: '2',
      maxPacketTransmissionTime: '300',
      minPacketTransmissionTime: '150',
    });
    expect(net.drivers).toHaveLength(3);
    expect(net.drivers[0]).toMatchObject({
      type: 'Packet_Driver',
      messagePartitioning: true,
      rtaOverheadModel: 'COUPLED',
      packetServer: 'pkt_srv1',
      packetSendOperation: 'send1',
      packetReceiveOperation: 'recv1',
    });
    expect(net.drivers[1]).toMatchObject({
      type: 'Character_Packet_Driver',
      messagePartitioning: false,
      rtaOverheadModel: 'DECOUPLED',
      packetServer: 'pkt_srv2',
      characterServer: 'char_srv',
      characterSendOperation: 'char_send',
      characterReceiveOperation: 'char_recv',
      characterTransmissionTime: '12.5',
    });
    expect(net.drivers[2]).toMatchObject({
      type: 'RTEP_Packet_Driver',
      numberOfStations: '10',
      tokenDelay: '2.5',
      failureTimeout: '100',
      tokenTransmissionRetries: '3',
      packetTransmissionRetries: '4',
      packetInterruptServer: 'char_srv',
      packetIsrOperation: 'isr_op',
      tokenCheckOperation: 'tok_check',
      tokenManageOperation: 'tok_manage',
      packetDiscardOperation: 'pkt_discard',
      tokenRetransmissionOperation: 'tok_retx',
      packetRetransmissionOperation: 'pkt_retx',
    });
    expect(validateVisualModel(parsed.model).errors).toEqual([]);

    const generated = generateMastModel(parsed.model, 'fpn_drivers', '2026-12-28');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain(
      'Type                          => Fixed_Priority_Network',
    );
    expect(generated.text).toContain('Transmission                  => FULL_DUPLEX');
    expect(generated.text).toContain('Max_Blocking                  => 7.5');
    expect(generated.text).toContain('Speed_Factor                  => 2.00');
    expect(generated.text).toContain('List_of_Drivers');
    expect(generated.text).toContain('Type => Packet_Driver');
    expect(generated.text).toContain('Type => Character_Packet_Driver');
    expect(generated.text).toContain('Type => RTEP_Packet_Driver');
    expect(generated.text).toContain('Character_Transmission_Time => 12.5');
    expect(generated.text).toContain('Packet_Retransmission_Operation => pkt_retx');

    const reparsed = parseMastToVisual(generated.text);
    expect(reparsed.parsed).toBe(true);
    expect(reparsed.unsupported).toEqual([]);
    const reparsedNet = reparsed.model.networks[0];
    expect(reparsedNet).toMatchObject({
      type: 'Fixed_Priority_Network',
      transmission: 'FULL_DUPLEX',
      maxBlocking: '7.5',
      speedFactor: '2.00',
      packetWorstOverhead: '25.00',
      maxPacketTransmissionTime: '300.00',
      minPacketTransmissionTime: '150.00',
    });
    expect(reparsedNet.drivers).toHaveLength(3);
    expect(reparsedNet.drivers.map((driver) => driver.type)).toEqual([
      'Packet_Driver',
      'Character_Packet_Driver',
      'RTEP_Packet_Driver',
    ]);
    expect(reparsedNet.drivers[1]).toMatchObject({
      characterServer: 'char_srv',
      characterTransmissionTime: '12.5',
      messagePartitioning: false,
      rtaOverheadModel: 'DECOUPLED',
    });
    expect(reparsedNet.drivers[2]).toMatchObject({
      numberOfStations: '10',
      tokenDelay: '2.5',
      failureTimeout: '100.00',
      packetInterruptServer: 'char_srv',
      packetRetransmissionOperation: 'pkt_retx',
    });
    expect(validateVisualModel(reparsed.model).errors).toEqual([]);

    if (existsSync(WASM)) {
      const dir = mkdtempSync(path.join(tmpdir(), 'mast-fpn-drivers-'));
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

  it('parses inline driver servers and operations on Fixed_Priority_Network', () => {
    const text = `Model ( Model_Name => inline_drivers );
Processing_Resource ( Type => Fixed_Priority_Processor, Name => CPU_1, Max_Priority => 200, Min_Priority => 1 );
Processing_Resource (
  Type => Fixed_Priority_Network,
  Name => net,
  Max_Priority => 100,
  Min_Priority => 1,
  Packet_Worst_Overhead => 1,
  Packet_Avg_Overhead => 1,
  Packet_Best_Overhead => 1,
  Max_Packet_Transmission_Time => 10,
  Min_Packet_Transmission_Time => 10,
  List_of_Drivers => (
    ( Type => Packet_Driver, Message_Partitioning => NO, RTA_Overhead_Model => COUPLED,
      Packet_Server => ( Type => Fixed_Priority, Name => inline_srv,
        Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 5, Preassigned => NO ),
        Server_Processing_Resource => CPU_1 ),
      Packet_Send_Operation => ( Type => Simple, Name => inline_send, Worst_Case_Execution_Time => 2 ),
      Packet_Receive_Operation => ( Type => Simple, Name => inline_receive, Worst_Case_Execution_Time => 2 ) )
  )
);
Operation ( Type => Simple, Name => app_op, Worst_Case_Execution_Time => 1 );
Transaction ( Type => Regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => e, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => out, Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 100, Referenced_Event => e ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => e, Output_Event => out, Activity_Operation => app_op, Activity_Server => inline_srv ) ) );`;
    const parsed = parseMastToVisual(text);
    expect(parsed.parsed).toBe(true);
    expect(parsed.unsupported).toEqual([]);
    expect(parsed.model.servers.map((server) => server.name)).toContain('inline_srv');
    expect(parsed.model.operations.map((operation) => operation.name)).toEqual(
      expect.arrayContaining(['inline_send', 'inline_receive', 'app_op']),
    );
    expect(parsed.model.networks[0].drivers[0]).toMatchObject({
      type: 'Packet_Driver',
      packetServer: 'inline_srv',
      packetSendOperation: 'inline_send',
      packetReceiveOperation: 'inline_receive',
    });
    expect(validateVisualModel(parsed.model).errors).toEqual([]);
    const generated = generateMastModel(parsed.model, 'inline_drivers', '2026-12-28');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Name => inline_srv');
    expect(generated.text).toContain('Name => inline_send');
    expect(generated.text).toContain('Packet_Server => inline_srv');
    const reparsed = parseMastToVisual(generated.text);
    expect(reparsed.unsupported).toEqual([]);
    expect(reparsed.model.networks[0].drivers[0]).toMatchObject({
      packetServer: 'inline_srv',
      packetSendOperation: 'inline_send',
      packetReceiveOperation: 'inline_receive',
    });
    if (existsSync(WASM)) {
      const dir = mkdtempSync(path.join(tmpdir(), 'mast-fpn-inline-'));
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

  it('round-trips the linear_transactions_only network, system timers, servers and jitter', () => {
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
    const parsed = parseMastToVisual(text);
    expect(parsed.parsed).toBe(true);
    expect(parsed.error).toBeUndefined();
    expect(parsed.unsupported).toEqual([]);
    expect(parsed.model.processors.map((processor) => processor.name)).toEqual([
      'CPU_1',
      'CPU_2',
    ]);
    expect(parsed.model.processors[0].systemTimer).toMatchObject({
      type: 'Ticker',
      worstOverhead: '200',
      period: '2000',
    });
    expect(parsed.model.processors[1].systemTimer).toMatchObject({
      type: 'Ticker',
      worstOverhead: '200',
      period: '2000',
    });
    expect(parsed.model.networks).toHaveLength(1);
    expect(parsed.model.networks[0]).toMatchObject({
      name: 'RED_1',
      type: 'Fixed_Priority_Network',
      maxPriority: '512',
      minPriority: '1',
      packetWorstOverhead: '20',
      packetAvgOverhead: '15',
      packetBestOverhead: '10',
      maxPacketTransmissionTime: '200',
      minPacketTransmissionTime: '200',
    });
    const networkServers = parsed.model.servers
      .filter((server) => server.scheduler === 'RED_1')
      .map((server) => [server.name, server.policy]);
    expect(networkServers).toEqual([
      ['Mensaje_11', 'non_preemptible_fp'],
      ['Mensaje_21', 'non_preemptible_fp'],
      ['Mensaje_22', 'non_preemptible_fp'],
    ]);
    expect(
      parsed.model.transactions.find((tx) => tx.name === 'Trans_1')
        ?.externalEvents[0].maxJitter,
    ).toBe('50');
    const validation = validateVisualModel(parsed.model);
    expect(validation.errors).toEqual([]);

    const generated = generateMastModel(
      parsed.model,
      'linear_transactions_only',
      '2026-12-25',
    );
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Type                          => Fixed_Priority_Network');
    expect(generated.text).toContain('Name                          => RED_1');
    expect(generated.text).toContain('Packet_Worst_Overhead         => 20.00');
    expect(generated.text).toContain('Max_Packet_Transmission_Time  => 200.00');
    expect(generated.text).toContain('System_Timer');
    expect(generated.text).toContain('Worst_Overhead     => 200.00');
    expect(generated.text).toContain('Period             => 2000.00');
    expect(generated.text).toContain('Server_Processing_Resource => RED_1');
    expect(generated.text).toContain('Max_Jitter => 50.00');
    expect(generated.text).toContain('Worst_Context_Switch   => 150.00');
    expect(generated.text).toContain('Avg_Context_Switch     => 100.00');
    expect(generated.text).toContain('Best_Context_Switch    => 50.00');

    const reparsed = parseMastToVisual(generated.text);
    expect(reparsed.parsed).toBe(true);
    expect(reparsed.unsupported).toEqual([]);
    expect(reparsed.model.networks).toHaveLength(1);
    expect(reparsed.model.networks[0]).toMatchObject({
      name: 'RED_1',
      type: 'Fixed_Priority_Network',
      packetWorstOverhead: '20.00',
      packetAvgOverhead: '15.00',
      packetBestOverhead: '10.00',
      maxPacketTransmissionTime: '200.00',
      minPacketTransmissionTime: '200.00',
    });
    expect(reparsed.model.processors[0].systemTimer).toMatchObject({
      type: 'Ticker',
      worstOverhead: '200.00',
      period: '2000.00',
    });
    expect(
      reparsed.model.servers
        .filter((server) => server.scheduler === 'RED_1')
        .map((server) => server.name),
    ).toEqual(['Mensaje_11', 'Mensaje_21', 'Mensaje_22']);
    expect(
      reparsed.model.transactions.find((tx) => tx.name === 'Trans_1')
        ?.externalEvents[0].maxJitter,
    ).toBe('50.00');
    expect(
      reparsed.model.schedulers.find((scheduler) => scheduler.name === 'CPU_1'),
    ).toMatchObject({
      worstContextSwitch: '150.00',
      avgContextSwitch: '100.00',
      bestContextSwitch: '50.00',
    });
    expect(validateVisualModel(reparsed.model).errors).toEqual([]);

    if (existsSync(WASM)) {
      const dir = mkdtempSync(path.join(tmpdir(), 'mast-linear-'));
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

  it('round-trips Singular external events through MAST text and the real parser', () => {
    const text = `Model ( Model_Name => singular );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu,
  Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduling_Server ( Type => Regular, Name => srv,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 5, Preassigned => YES ),
  Scheduler => sched );
Operation ( Type => Simple, Name => op, Worst_Case_Execution_Time => 1.5 );
Transaction ( Type => Regular, Name => singular_tx,
  External_Events => ( ( Type => Singular, Name => one_shot, Phase => 10 ) ),
  Internal_Events => ( ( Type => Regular, Name => out,
    Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 5, Referenced_Event => one_shot ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => one_shot, Output_Event => out,
    Activity_Operation => op, Activity_Server => srv ) ) );`;
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(true);
    expect(result.unsupported).toEqual([]);
    expect(result.model.transactions[0].externalEvents[0]).toMatchObject({
      type: 'Singular',
      name: 'one_shot',
      phase: '10',
    });
    expect(validateVisualModel(result.model).errors).toEqual([]);
    const generated = generateMastModel(result.model, 'singular_rt', '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Type => Singular');
    expect(generated.text).toContain('Phase => 10.00');
    const reparsed = parseMastToVisual(generated.text);
    expect(reparsed.unsupported).toEqual([]);
    expect(reparsed.model.transactions[0].externalEvents[0]).toMatchObject({
      type: 'Singular',
      phase: '10.00',
    });
    if (existsSync(WASM)) {
      const dir = mkdtempSync(path.join(tmpdir(), 'mast-singular-'));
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

  it('round-trips all additional timing requirements and nested Composite through MAST text and the real parser', () => {
    const text = `Model ( Model_Name => timing_reqs );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu,
  Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduling_Server ( Type => Regular, Name => srv,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 5, Preassigned => YES ),
  Scheduler => sched );
Operation ( Type => Simple, Name => op, Worst_Case_Execution_Time => 1.5 );
Transaction ( Type => Regular, Name => t_global_ratio,
  External_Events => ( ( Type => Periodic, Name => e1, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => o1,
    Timing_Requirements => ( Type => Global_Max_Miss_Ratio, Deadline => 50, Referenced_Event => e1, Ratio => 7.5 ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => e1, Output_Event => o1, Activity_Operation => op, Activity_Server => srv ) ) );
Transaction ( Type => Regular, Name => t_local_ratio,
  External_Events => ( ( Type => Periodic, Name => e2, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => o2,
    Timing_Requirements => ( Type => Local_Max_Miss_Ratio, Deadline => 40, Ratio => 2.5 ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => e2, Output_Event => o2, Activity_Operation => op, Activity_Server => srv ) ) );
Transaction ( Type => Regular, Name => t_jitter,
  External_Events => ( ( Type => Periodic, Name => e3, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => o3,
    Timing_Requirements => ( Type => Max_Output_Jitter_Req, Referenced_Event => e3, Max_Output_Jitter => 4 ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => e3, Output_Event => o3, Activity_Operation => op, Activity_Server => srv ) ) );
Transaction ( Type => Regular, Name => t_composite,
  External_Events => ( ( Type => Periodic, Name => e4, Period => 100 ) ),
  Internal_Events => ( ( Type => Regular, Name => o4,
    Timing_Requirements => ( Type => Composite,
      Requirements_List => (
        ( Type => Hard_Global_Deadline, Deadline => 30, Referenced_Event => e4 ),
        ( Type => Global_Max_Miss_Ratio, Deadline => 30, Referenced_Event => e4, Ratio => 10 ),
        ( Type => Local_Max_Miss_Ratio, Deadline => 20, Ratio => 5 ),
        ( Type => Max_Output_Jitter_Req, Referenced_Event => e4, Max_Output_Jitter => 2 )
      ) ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => e4, Output_Event => o4, Activity_Operation => op, Activity_Server => srv ) ) );`;
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(true);
    expect(result.unsupported).toEqual([]);
    expect(result.model.transactions[0].internalEvents[0]).toMatchObject({
      timingType: 'Global_Max_Miss_Ratio',
      deadline: '50',
      referencedEvent: 'e1',
      ratio: '7.5',
    });
    expect(result.model.transactions[1].internalEvents[0]).toMatchObject({
      timingType: 'Local_Max_Miss_Ratio',
      deadline: '40',
      referencedEvent: '',
      ratio: '2.5',
    });
    expect(result.model.transactions[2].internalEvents[0]).toMatchObject({
      timingType: 'Max_Output_Jitter_Req',
      referencedEvent: 'e3',
      maxOutputJitter: '4',
    });
    const composite = result.model.transactions[3].internalEvents[0];
    expect(composite.timingType).toBe('Composite');
    expect(composite.compositeRequirements.map((item) => item.type)).toEqual([
      'Hard_Global_Deadline',
      'Global_Max_Miss_Ratio',
      'Local_Max_Miss_Ratio',
      'Max_Output_Jitter_Req',
    ]);
    expect(composite.compositeRequirements[1]).toMatchObject({
      deadline: '30',
      referencedEvent: 'e4',
      ratio: '10',
    });
    expect(composite.compositeRequirements[3]).toMatchObject({
      referencedEvent: 'e4',
      maxOutputJitter: '2',
    });
    expect(validateVisualModel(result.model).errors).toEqual([]);
    const generated = generateMastModel(result.model, 'timing_reqs', '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain('Type => Global_Max_Miss_Ratio');
    expect(generated.text).toContain('Type => Local_Max_Miss_Ratio');
    expect(generated.text).toContain('Type => Max_Output_Jitter_Req');
    expect(generated.text).toContain('Max_Output_Jitter => 4.00');
    expect(generated.text).toContain('Type => Composite');
    expect(generated.text).toContain('Requirements_List');
    expect(generated.text).toContain('Ratio => 7.5');
    const reparsed = parseMastToVisual(generated.text);
    expect(reparsed.parsed).toBe(true);
    expect(reparsed.unsupported).toEqual([]);
    expect(
      reparsed.model.transactions[3].internalEvents[0].compositeRequirements.map(
        (item) => item.type,
      ),
    ).toEqual([
      'Hard_Global_Deadline',
      'Global_Max_Miss_Ratio',
      'Local_Max_Miss_Ratio',
      'Max_Output_Jitter_Req',
    ]);
    expect(validateVisualModel(reparsed.model).errors).toEqual([]);
    if (existsSync(WASM)) {
      const dir = mkdtempSync(path.join(tmpdir(), 'mast-timing-reqs-'));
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

  it('parses and round-trips New_Sched_Parameters for all operation types through the real parser', () => {
    const text = `Model ( Model_Name => overrides );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu,
  Policy => ( Type => Fixed_Priority, Max_Priority => 1000, Min_Priority => 1 ) );
Scheduling_Server ( Type => Regular, Name => srv,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 10, Preassigned => NO ),
  Scheduler => sched );
Operation ( Type => Simple, Name => op_simple,
  New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 50 ),
  Worst_Case_Execution_Time => 1 );
Operation ( Type => Composite, Name => op_comp,
  New_Sched_Parameters => ( Type => Overridden_Permanent_FP, The_Priority => 60 ),
  Composite_Operation_List => ( op_simple ) );
Operation ( Type => Enclosing, Name => op_encl,
  New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 70 ),
  Worst_Case_Execution_Time => 2,
  Composite_Operation_List => ( op_simple ) );
Operation ( Type => Message_Transmission, Name => op_msg,
  New_Sched_Parameters => ( Type => Overridden_Permanent_FP, The_Priority => 80 ),
  Max_Message_Size => 128,
  Avg_Message_Size => 128,
  Min_Message_Size => 64 );
Transaction ( Type => Regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => ev, Period => 10 ) ),
  Internal_Events => ( ( Type => Regular, Name => out ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => ev, Output_Event => out,
    Activity_Operation => op_simple, Activity_Server => srv ) ) );`;
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(true);
    expect(result.unsupported).toEqual([]);
    expect(
      result.model.operations.map((operation) => ({
        name: operation.name,
        type: operation.type,
        overrideType: operation.newSchedParametersType,
        overridePriority: operation.newSchedParametersPriority,
      })),
    ).toEqual([
      {
        name: 'op_simple',
        type: 'Simple',
        overrideType: 'Overridden_Fixed_Priority',
        overridePriority: '50',
      },
      {
        name: 'op_comp',
        type: 'Composite',
        overrideType: 'Overridden_Permanent_FP',
        overridePriority: '60',
      },
      {
        name: 'op_encl',
        type: 'Enclosing',
        overrideType: 'Overridden_Fixed_Priority',
        overridePriority: '70',
      },
      {
        name: 'op_msg',
        type: 'Message_Transmission',
        overrideType: 'Overridden_Permanent_FP',
        overridePriority: '80',
      },
    ]);
    expect(validateVisualModel(result.model).errors).toEqual([]);
    const generated = generateMastModel(result.model, 'overrides_rt', '2026-12-25');
    expect(generated.validation.errors).toEqual([]);
    expect(generated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 50 )',
    );
    expect(generated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Permanent_FP, The_Priority => 60 )',
    );
    expect(generated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 70 )',
    );
    expect(generated.text).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Permanent_FP, The_Priority => 80 )',
    );
    const reparsed = parseMastToVisual(generated.text);
    expect(reparsed.parsed).toBe(true);
    expect(reparsed.unsupported).toEqual([]);
    expect(
      Object.fromEntries(
        reparsed.model.operations.map((operation) => [
          operation.name,
          [operation.newSchedParametersType, operation.newSchedParametersPriority],
        ]),
      ),
    ).toEqual({
      op_simple: ['Overridden_Fixed_Priority', '50'],
      op_comp: ['Overridden_Permanent_FP', '60'],
      op_encl: ['Overridden_Fixed_Priority', '70'],
      op_msg: ['Overridden_Permanent_FP', '80'],
    });
    if (existsSync(WASM)) {
      const dir = mkdtempSync(path.join(tmpdir(), 'mast-overrides-'));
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

  it('parses the bundled overridden-priority examples and round-trips them through MAST', () => {
    for (const [example, expectedType, expectedPriority] of [
      ['test_overridden', 'Overridden_Fixed_Priority', '50'],
      ['test_overridden_permanent', 'Overridden_Permanent_FP', '50'],
      ['example_6_5_10_1a', 'Overridden_Permanent_FP', '190'],
    ] as const) {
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
      expect(result.parsed, example).toBe(true);
      expect(result.unsupported, example).toEqual([]);
      expect(
        result.model.operations.some(
          (operation) =>
            operation.newSchedParametersType === expectedType &&
            operation.newSchedParametersPriority === expectedPriority,
        ),
        example,
      ).toBe(true);
      expect(validateVisualModel(result.model).errors, example).toEqual([]);
      const generated = generateMastModel(result.model, `${example}_rt`, '2026-12-25');
      expect(generated.validation.errors, example).toEqual([]);
      expect(generated.text).toContain(
        `New_Sched_Parameters => ( Type => ${expectedType}, The_Priority => ${expectedPriority} )`,
      );
      const reparsed = parseMastToVisual(generated.text);
      expect(reparsed.parsed, example).toBe(true);
      expect(reparsed.unsupported, example).toEqual([]);
      if (existsSync(WASM)) {
        const dir = mkdtempSync(path.join(tmpdir(), 'mast-overrides-bundled-'));
        try {
          writeFileSync(path.join(dir, 'model.txt'), generated.text);
          const run = spawnSync(
            process.execPath,
            ['--no-warnings', RUN_WASI, WASM, 'parse', 'model.txt'],
            { cwd: dir, encoding: 'utf8', timeout: 30_000 },
          );
          expect(run.status, `${example}\n${run.stdout}\n${run.stderr}`).toBe(0);
          expect(run.stdout).toContain('Final analysis status: DONE');
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
    }
  });

  it('reports unknown New_Sched_Parameters types as unsupported', () => {
    const text = `Model ( Model_Name => unknown_override );
Operation ( Type => Simple, Name => op,
  New_Sched_Parameters => ( Type => Overridden_Deadline, The_Priority => 10 ),
  Worst_Case_Execution_Time => 1 );`;
    const result = parseMastToVisual(text);
    expect(result.parsed).toBe(true);
    expect(result.unsupported.join('\n')).toContain(
      'unsupported New_Sched_Parameters type "Overridden_Deadline"',
    );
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
