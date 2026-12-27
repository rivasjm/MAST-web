export interface ExampleMeta {
  id: string;
  file: string;
  title: string;
  description: string;
  tools: string[];
  category: string;
  categoryLabel: string;
  scheduler?: string;
  processors?: number;
  transactions?: number;
  assignableServers?: number;
  assignmentRecommended?: boolean;
  tags?: string[];
  lines: number;
  bytes: number;
}

export const VISUAL_TEMPLATE_ORIGIN = 'builtin:visual_template';

export interface ExampleCategoryMeta {
  id: string;
  label: string;
}

export interface ExampleCatalog {
  /** Category folders shown in the Systems explorer, in display order. */
  groups: ExampleCategoryMeta[];
  /** Built-in origin (e.g. builtin:e1) -> category folder metadata. */
  byOrigin: Record<string, { category: string; label: string }>;
}

const TEMPLATES_GROUP: ExampleCategoryMeta = { id: 'templates', label: 'Templates' };

export const DEFAULT_EXAMPLE_CATALOG: ExampleCatalog = {
  groups: [TEMPLATES_GROUP],
  byOrigin: {
    [VISUAL_TEMPLATE_ORIGIN]: { category: TEMPLATES_GROUP.id, label: TEMPLATES_GROUP.label },
  },
};

export function catalogFromExamplesIndex(index: ExampleMeta[]): ExampleCatalog {
  const groups: ExampleCategoryMeta[] = [TEMPLATES_GROUP];
  const byOrigin: ExampleCatalog['byOrigin'] = {
    [VISUAL_TEMPLATE_ORIGIN]: { category: TEMPLATES_GROUP.id, label: TEMPLATES_GROUP.label },
  };
  for (const example of Array.isArray(index) ? index : []) {
    if (!example || typeof example.id !== 'string') continue;
    const category = example.category?.trim() || 'other';
    const label = example.categoryLabel?.trim() || category;
    byOrigin[`builtin:${example.id}`] = { category, label };
    if (!groups.some((group) => group.id === category)) {
      groups.push({ id: category, label });
    }
  }
  return { groups, byOrigin };
}

/**
 * Stable fingerprint of the bundled example catalog. Used as the seed marker
 * so adding/removing/reclassifying examples re-runs initial seeding and adds
 * only the missing built-ins (existing/deleted built-ins are not re-added
 * until the catalog itself changes or Restore/Reset is requested).
 */
export function examplesIndexSignature(index: ExampleMeta[]): string {
  let hash = 5381;
  let count = 0;
  for (const example of Array.isArray(index) ? index : []) {
    if (!example || typeof example.id !== 'string') continue;
    count += 1;
    const part = `${example.id}:${example.category ?? ''}:${example.categoryLabel ?? ''};`;
    for (let i = 0; i < part.length; i += 1) {
      hash = ((hash * 33) ^ part.charCodeAt(i)) >>> 0;
    }
  }
  return `catalog-${count}-${hash.toString(36)}`;
}

let examplesIndexPromise: Promise<ExampleMeta[]> | null = null;

export function fetchExamplesIndex(): Promise<ExampleMeta[]> {
  if (!examplesIndexPromise) {
    examplesIndexPromise = fetch(new URL('examples/index.json', document.baseURI).href, {
      cache: 'no-store',
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<ExampleMeta[]>;
      })
      .catch((error) => {
        examplesIndexPromise = null;
        throw error;
      });
  }
  return examplesIndexPromise;
}
