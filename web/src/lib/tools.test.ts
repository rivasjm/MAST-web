import { describe, expect, it } from 'vitest';
import {
  ASSIGN_TECHNIQUES,
  TOOLS,
  buildToolOptions,
  formatOptions,
  getTechniqueLabel,
  getTechniqueInfo,
  optionsFromArgs,
  summarizeRunConfig,
  type RunOptionsState,
} from './tools';

const baseOptions: RunOptionsState = {
  verbose: false,
  slacks: false,
  ceilings: false,
  assign: false,
  technique: 'default',
  local: false,
  forceGlobal: false,
  scaleVd: '',
  stopFactor: '',
};

describe('tool catalog and run options', () => {
  it('uses correct technique labels from the MAST documentation', () => {
    expect(getTechniqueLabel('pd')).toBe('Proportional Deadline (PD)');
    expect(getTechniqueLabel('npd')).toBe('Normalized Proportional Deadline (NPD)');
    expect(getTechniqueLabel('ud')).toBe('Ultimate Deadline (UD)');
    expect(getTechniqueLabel('ed')).toBe('Effective Deadline (ED)');
    expect(getTechniqueLabel('monoprocessor')).toBe('Monoprocessor');
    expect(getTechniqueLabel('hospa')).toBe('HOSPA');
    expect(getTechniqueInfo('hospa').description).toContain(
      'Heuristic Optimized Scheduling Parameters Assignment',
    );
    expect(getTechniqueLabel('annealing')).toBe('Simulated annealing');
    expect(ASSIGN_TECHNIQUES.map((item) => item.id)).toEqual([
      'default',
      'monoprocessor',
      'hospa',
      'pd',
      'npd',
      'ud',
      'ed',
      'eqs',
      'eqf',
      'annealing',
    ]);
  });

  it('exposes every mast_analysis analysis tool', () => {
    expect(TOOLS.map((item) => item.id)).toEqual([
      'default',
      'classic_rm',
      'non_preemptive_rm',
      'edf_monoprocessor',
      'non_preemptive_regions',
      'varying_priorities',
      'edf_within_priorities',
      'offset_based',
      'offset_based_slanted',
      'offset_based_approx_w_pr',
      'offset_based_approx',
      'offset_based_brute_force',
      'holistic',
      'parse',
    ]);
  });

  it('builds human option flags including assignment technique and description file', () => {
    expect(buildToolOptions('parse', { ...baseOptions, assign: true })).toEqual([]);
    expect(buildToolOptions('default', baseOptions)).toEqual([]);
    expect(
      buildToolOptions('holistic', {
        ...baseOptions,
        verbose: true,
        slacks: true,
        ceilings: true,
        assign: true,
        technique: 'annealing',
      }),
    ).toEqual(['-v', '-c', '-s', '-p', '-t', 'annealing', '-d', 'assigned_model.txt']);

    // Assignment implies ceilings even if the ceilings flag is stale/false.
    expect(
      buildToolOptions('holistic', {
        ...baseOptions,
        slacks: true,
        ceilings: false,
        assign: true,
        technique: 'pd',
      }),
    ).toEqual(['-c', '-s', '-p', '-t', 'pd', '-d', 'assigned_model.txt']);

    expect(
      buildToolOptions('holistic', {
        ...baseOptions,
        assign: true,
        technique: 'default',
      }),
    ).toEqual(['-c', '-p', '-d', 'assigned_model.txt']);

    expect(
      buildToolOptions('holistic', {
        ...baseOptions,
        local: true,
        forceGlobal: true,
        scaleVd: '2',
        stopFactor: '5',
      }),
    ).toEqual(['-l', '-gsd', '-ds', '2', '-f', '5']);
    expect(
      buildToolOptions('holistic', {
        ...baseOptions,
        scaleVd: '0',
        stopFactor: 'abc',
      }),
    ).toEqual([]);
  });

  it('parses options back from CLI arguments and round-trips', () => {
    const args = ['-v', '-c', '-s', '-p', '-t', 'npd', '-d', 'assigned_model.txt'];
    expect(optionsFromArgs(args)).toEqual({
      verbose: true,
      slacks: true,
      operationSlack: '',
      ceilings: true,
      assign: true,
      technique: 'npd',
      local: false,
      forceGlobal: false,
      scaleVd: '',
      stopFactor: '',
    });
    expect(optionsFromArgs(['-p', '-d', 'assigned_model.txt'])).toEqual({
      verbose: false,
      slacks: false,
      operationSlack: '',
      ceilings: false,
      assign: true,
      technique: 'default',
      local: false,
      forceGlobal: false,
      scaleVd: '',
      stopFactor: '',
    });
    expect(optionsFromArgs(['-t', 'pd'])).toEqual({
      verbose: false,
      slacks: false,
      operationSlack: '',
      ceilings: false,
      assign: false,
      technique: 'default',
      local: false,
      forceGlobal: false,
      scaleVd: '',
      stopFactor: '',
    });
    const advanced = optionsFromArgs(['-l', '-gsd', '-ds', '2', '-f', '5']);
    expect(advanced).toMatchObject({
      local: true,
      forceGlobal: true,
      scaleVd: '2',
      stopFactor: '5',
    });
    expect(buildToolOptions('holistic', advanced)).toEqual([
      '-l',
      '-gsd',
      '-ds',
      '2',
      '-f',
      '5',
    ]);
    expect(optionsFromArgs(['-os', 'servo_control'])).toMatchObject({
      operationSlack: 'servo_control',
    });
    expect(
      buildToolOptions('holistic', {
        ...baseOptions,
        operationSlack: 'servo_control',
      }),
    ).toEqual(['-os', 'servo_control']);
    const options = optionsFromArgs(['-c', '-s', '-p', '-t', 'ed', '-d', 'assigned_model.txt']);
    expect(buildToolOptions('holistic', options)).toEqual([
      '-c',
      '-s',
      '-p',
      '-t',
      'ed',
      '-d',
      'assigned_model.txt',
    ]);
  });

  it('formats options and the compact configuration summary', () => {
    expect(formatOptions(['-c', '-s', '-p', '-t', 'npd', '-d', 'assigned_model.txt'])).toBe(
      'ceilings, slack, assign, Normalized Proportional Deadline (NPD)',
    );
    expect(
      summarizeRunConfig({
        ...baseOptions,
        slacks: true,
        ceilings: false,
        assign: true,
        technique: 'pd',
      }),
    ).toBe('Assignment: Proportional Deadline (PD) · Slack: On · Ceilings: On');
    expect(formatOptions(['-l', '-gsd', '-ds', '2', '-f', '5'])).toBe(
      'local, force global, virtual deadline scale: 2, stop factor: 5',
    );
    expect(
      summarizeRunConfig({
        ...baseOptions,
        local: true,
        forceGlobal: true,
        scaleVd: '2',
        stopFactor: '5',
      }),
    ).toBe(
      'Assignment: Off · Slack: Off · Local analysis · Force global · Scale VD: 2 · Stop factor: 5',
    );
  });
});
