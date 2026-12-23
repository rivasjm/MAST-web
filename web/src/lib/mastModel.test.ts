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

describe('editor visual: generación de modelos MAST', () => {
  it('genera un modelo Fixed_Priority válido con las tareas por defecto', () => {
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

  it('genera un modelo EDF con EDF_Policy y plazos, sin prioridades', () => {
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

  it('detecta nombres inválidos, duplicados, colisiones y números fuera de rango', () => {
    const model: VisualModel = {
      processorName: 'cpu 1',
      schedulerPolicy: 'fixed_priority',
      contextSwitch: '-1',
      tasks: [
        createVisualTask({ name: '1tarea', period: '0', execution: '-1', deadline: '5', priority: '0' }),
        createVisualTask({ name: 'repetida' }),
        createVisualTask({ name: 'repetida' }),
        createVisualTask({ name: 'otra', deadline: '50', priority: '1001' }),
      ],
    };
    const validation = validateVisualModel(model);
    expect(validation.valid).toBe(false);
    const joined = validation.errors.join('\n');
    expect(joined).toMatch(/procesador/);
    expect(joined).toMatch(/cambio de contexto/);
    expect(joined).toMatch(/periodo T/);
    expect(joined).toMatch(/ejecución C/);
    expect(joined).toMatch(/plazo D/);
    expect(joined).toMatch(/repetido/);
    expect(joined).toMatch(/prioridad/);
  });

  it('detecta D > T y colisiones entre identificadores derivados', () => {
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
    expect(validation.errors.join('\n')).toMatch(/no puede superar el periodo/);
    expect(validation.errors.join('\n')).toMatch(/coincide con otro identificador/);
  });

  it('avisa si la utilización supera el 100 % o C > D', () => {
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
    expect(validation.warnings.join('\n')).toMatch(/utilización total/);
  });

  it('asigna prioridades RM: menor periodo, mayor prioridad', () => {
    const tasks = [
      createVisualTask({ name: 'lenta', period: '50', priority: '9' }),
      createVisualTask({ name: 'rápida', period: '10', priority: '9' }),
      createVisualTask({ name: 'media', period: '20', priority: '9' }),
    ];
    const assigned = assignRateMonotonicPriorities(tasks);
    expect(assigned.find((task) => task.name === 'rápida')?.priority).toBe('3');
    expect(assigned.find((task) => task.name === 'media')?.priority).toBe('2');
    expect(assigned.find((task) => task.name === 'lenta')?.priority).toBe('1');
  });

  it('calcula utilización ignorando valores no numéricos', () => {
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
});
