import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXAMPLE_CATALOG,
  VISUAL_TEMPLATE_ORIGIN,
  catalogFromExamplesIndex,
  type ExampleMeta,
} from './examples';

function meta(overrides: Partial<ExampleMeta> & Pick<ExampleMeta, 'id'>): ExampleMeta {
  return {
    file: `${overrides.id}.txt`,
    title: overrides.id,
    description: '',
    tools: ['default'],
    category: 'fixed-priority',
    categoryLabel: 'Fixed priority',
    lines: 10,
    bytes: 100,
    ...overrides,
  };
}

describe('example catalog grouping', () => {
  it('groups built-in origins by category in first-seen order', () => {
    const catalog = catalogFromExamplesIndex([
      meta({ id: 'a', category: 'fixed-priority', categoryLabel: 'Fixed priority' }),
      meta({ id: 'b', category: 'edf', categoryLabel: 'EDF scheduling' }),
      meta({ id: 'c', category: 'fixed-priority', categoryLabel: 'Fixed priority' }),
    ]);
    expect(catalog.groups).toEqual([
      { id: 'templates', label: 'Templates' },
      { id: 'fixed-priority', label: 'Fixed priority' },
      { id: 'edf', label: 'EDF scheduling' },
    ]);
    expect(catalog.byOrigin[VISUAL_TEMPLATE_ORIGIN]).toEqual({
      category: 'templates',
      label: 'Templates',
    });
    expect(catalog.byOrigin['builtin:a']).toEqual({
      category: 'fixed-priority',
      label: 'Fixed priority',
    });
    expect(catalog.byOrigin['builtin:c']).toEqual({
      category: 'fixed-priority',
      label: 'Fixed priority',
    });
    expect(catalog.byOrigin['builtin:b']).toEqual({
      category: 'edf',
      label: 'EDF scheduling',
    });
  });

  it('falls back to an Other folder when metadata is missing', () => {
    const catalog = catalogFromExamplesIndex([
      meta({ id: 'x', category: '', categoryLabel: '' }),
    ]);
    expect(catalog.groups).toContainEqual({ id: 'other', label: 'other' });
    expect(catalog.byOrigin['builtin:x']).toEqual({ category: 'other', label: 'other' });
  });

  it('keeps the visual template folder in the default catalog', () => {
    expect(DEFAULT_EXAMPLE_CATALOG.groups).toEqual([
      { id: 'templates', label: 'Templates' },
    ]);
    expect(DEFAULT_EXAMPLE_CATALOG.byOrigin[VISUAL_TEMPLATE_ORIGIN]).toEqual({
      category: 'templates',
      label: 'Templates',
    });
  });
});
