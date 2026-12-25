import { useEffect, useMemo, useRef, useState } from 'react';
import type { SavedSystemRecord } from '../lib/storage';
import type { ExampleMeta } from '../lib/examples';
import { Icon } from './Icon';

interface ExplorerProps {
  systems: SavedSystemRecord[];
  examples: ExampleMeta[];
  examplesError: string | null;
  activeSystemId: string | null;
  selectedExampleId: string | null;
  onOpenSystem: (system: SavedSystemRecord) => void;
  onOpenExample: (exampleId: string) => void;
  onNewVisual: () => void;
  onNewBlankText: () => void;
  onImportFile: (file: File) => void;
  onRenameSystem: (id: string, name: string) => void;
  onDuplicateSystem: (system: SavedSystemRecord) => void;
  onDeleteSystem: (system: SavedSystemRecord) => void;
  onDownloadSystem: (system: SavedSystemRecord) => void;
  onClose?: () => void;
}

function describeSystem(system: SavedSystemRecord): string[] {
  const content = system.textContent || '';
  const parts: string[] = [];
  if (system.source === 'visual') {
    parts.push('Visual');
  } else if (/EDF/.test(content) && /Fixed_Priority|Non_Preemptible_FP/i.test(content)) {
    parts.push('Mixed policy');
  } else if (/EDF/.test(content)) {
    parts.push('EDF');
  } else if (/Fixed_Priority|Non_Preemptible_FP/i.test(content)) {
    parts.push('Fixed priority');
  } else {
    parts.push('Text');
  }
  const processors = (content.match(/\bProcessing_Resource\s*\(/gi) ?? []).length;
  if (processors > 1) parts.push(`${processors} processors`);
  else if (processors === 1) parts.push('1 processor');
  return parts;
}

function lineCount(content: string): number {
  if (!content) return 0;
  return content.split('\n').length;
}

export function Explorer({
  systems,
  examples,
  examplesError,
  activeSystemId,
  selectedExampleId,
  onOpenSystem,
  onOpenExample,
  onNewVisual,
  onNewBlankText,
  onImportFile,
  onRenameSystem,
  onDuplicateSystem,
  onDeleteSystem,
  onDownloadSystem,
  onClose,
}: ExplorerProps) {
  const [search, setSearch] = useState('');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [selectedRow, setSelectedRow] = useState<{
    kind: 'system' | 'example';
    id: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const newMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!newMenuOpen && !menuFor) return;
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (newMenuOpen && newMenuRef.current && target && !newMenuRef.current.contains(target)) {
        setNewMenuOpen(false);
      }
      if (menuFor && target instanceof Element && !target.closest('.explorer-row-menu-wrap')) {
        setMenuFor(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [newMenuOpen, menuFor]);

  const query = search.trim().toLowerCase();
  const filteredSystems = useMemo(() => {
    if (!query) return systems;
    return systems.filter((system) => {
      const haystack = `${system.name} ${system.source} ${system.textContent}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [systems, query]);

  const filteredExamples = useMemo(() => {
    if (!query) return examples;
    return examples.filter((example) => {
      const haystack = [
        example.id,
        example.title,
        example.description,
        example.scheduler ?? '',
        ...(example.tags ?? []),
        ...(example.tools ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [examples, query]);

  const startRename = (system: SavedSystemRecord) => {
    setRenamingId(system.id);
    setRenameValue(system.name);
    setMenuFor(null);
  };

  const commitRename = (system: SavedSystemRecord) => {
    const next = renameValue.trim();
    if (next && next !== system.name) onRenameSystem(system.id, next);
    setRenamingId(null);
  };

  return (
    <div className="explorer" id="system-explorer" data-testid="explorer">
      <div className="explorer-head">
        <span className="explorer-title">Systems</span>
        {onClose && (
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-small explorer-close"
            onClick={onClose}
            aria-label="Close systems sidebar"
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      <div className="explorer-actions">
        <div className="explorer-new-wrap" ref={newMenuRef}>
          <button
            type="button"
            className="btn btn-primary btn-small explorer-new-button"
            onClick={() => setNewMenuOpen((open) => !open)}
            aria-expanded={newMenuOpen}
            aria-haspopup="menu"
            data-testid="new-system-button"
          >
            <Icon name="plus" size={15} />
            New system
          </button>
          {newMenuOpen && (
            <div className="explorer-new-menu" role="menu" data-testid="new-system-menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setNewMenuOpen(false);
                  onNewVisual();
                }}
                data-testid="new-visual-button"
              >
                <Icon name="sliders" size={15} />
                <span>
                  <strong>Visual template</strong>
                  <small>Single processor, fixed priority or EDF</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setNewMenuOpen(false);
                  onNewBlankText();
                }}
                data-testid="new-blank-button"
              >
                <Icon name="fileText" size={15} />
                <span>
                  <strong>Blank text model</strong>
                  <small>Write any MAST .txt model</small>
                </span>
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => importInputRef.current?.click()}
          title="Import a .txt model as a new system"
          data-testid="import-txt-button"
        >
          <Icon name="upload" size={15} />
          Import .txt
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept=".txt,.mast,.mst,text/plain"
          className="visually-hidden"
          aria-label="Import MAST model file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onImportFile(file);
            event.target.value = '';
          }}
        />
      </div>

      <label className="explorer-search">
        <span className="visually-hidden">Search systems and examples</span>
        <Icon name="list" size={15} />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search systems and examples…"
          data-testid="explorer-search-input"
        />
        {search && (
          <button
            type="button"
            className="explorer-search-clear"
            onClick={() => setSearch('')}
            aria-label="Clear search"
          >
            <Icon name="x" size={14} />
          </button>
        )}
      </label>

      <div className="explorer-scroll">
        <section className="explorer-section" aria-label="My systems">
          <h2 className="explorer-section-title">
            My systems <span className="count-pill">{filteredSystems.length}</span>
          </h2>
          {filteredSystems.length === 0 ? (
            <p className="explorer-empty">
              {systems.length === 0
                ? 'No saved systems yet. Create a new system or import a .txt model.'
                : 'No systems match the search.'}
            </p>
          ) : (
            <ul className="explorer-list" data-testid="my-systems-list">
              {filteredSystems.map((system) => {
                const active = system.id === activeSystemId;
                const selected =
                  selectedRow?.kind === 'system' && selectedRow.id === system.id;
                const meta = describeSystem(system);
                return (
                  <li
                    key={system.id}
                    className={`explorer-row ${active ? 'open' : ''} ${selected ? 'selected' : ''}`}
                    data-testid="my-system-item"
                    data-system-id={system.id}
                  >
                    {renamingId === system.id ? (
                      <form
                        className="explorer-rename-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          commitRename(system);
                        }}
                      >
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(event) => setRenameValue(event.target.value)}
                          onBlur={() => commitRename(system)}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') setRenamingId(null);
                          }}
                          aria-label="System name"
                          autoFocus
                          data-testid="rename-system-input"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="explorer-row-main"
                        onClick={() =>
                          setSelectedRow({ kind: 'system', id: system.id })
                        }
                        onDoubleClick={() => {
                          setSelectedRow({ kind: 'system', id: system.id });
                          onOpenSystem(system);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            onOpenSystem(system);
                          }
                        }}
                        aria-current={active ? 'true' : undefined}
                        title="Click to select, double-click (or Enter) to open in the editor"
                        data-testid={`open-system-${system.id}`}
                      >
                        <span className="explorer-row-name">
                          {system.name || 'model'}
                          {active && <span className="explorer-row-open-tag">open</span>}
                        </span>
                        <span className="explorer-row-meta">
                          {meta.join(' · ')} · {lineCount(system.textContent)} lines
                        </span>
                      </button>
                    )}
                    <div className="explorer-row-menu-wrap">
                      <button
                        type="button"
                        className="explorer-row-menu-button"
                        onClick={() =>
                          setMenuFor((current) => (current === system.id ? null : system.id))
                        }
                        aria-label={`Actions for ${system.name}`}
                        aria-expanded={menuFor === system.id}
                        aria-haspopup="menu"
                        data-testid={`system-menu-button-${system.id}`}
                      >
                        <span aria-hidden="true">⋮</span>
                      </button>
                      {menuFor === system.id && (
                        <div className="explorer-row-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuFor(null);
                              onOpenSystem(system);
                            }}
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => startRename(system)}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuFor(null);
                              onDuplicateSystem(system);
                            }}
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuFor(null);
                              onDownloadSystem(system);
                            }}
                          >
                            Download
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="danger-text"
                            onClick={() => {
                              setMenuFor(null);
                              onDeleteSystem(system);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="explorer-section" aria-label="Examples">
          <h2 className="explorer-section-title">
            Examples <span className="count-pill">{filteredExamples.length}</span>
          </h2>
          <p className="explorer-dblclick-hint">Double-click an example to open it in the editor</p>
          {examplesError && (
            <p className="explorer-empty" role="alert">
              {examplesError}
            </p>
          )}
          {!examplesError && examples.length === 0 && (
            <p className="explorer-empty">Examples are not available.</p>
          )}
          <ul className="explorer-list" data-testid="examples-list">
            {filteredExamples.map((example) => {
              const active = selectedExampleId === example.id;
              const selected =
                selectedRow?.kind === 'example' && selectedRow.id === example.id;
              return (
                <li
                  key={example.id}
                  className={`explorer-row example-row ${active ? 'open' : ''} ${selected ? 'selected' : ''}`}
                  data-testid="example-item"
                  data-example-id={example.id}
                >
                  <button
                    type="button"
                    className="explorer-row-main"
                    onClick={() =>
                      setSelectedRow({ kind: 'example', id: example.id })
                    }
                    onDoubleClick={() => {
                      setSelectedRow({ kind: 'example', id: example.id });
                      onOpenExample(example.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        onOpenExample(example.id);
                      }
                    }}
                    aria-current={active ? 'true' : undefined}
                    title="Click to select, double-click (or Enter) to open in the editor"
                    data-testid={`open-example-${example.id}`}
                  >
                    <span className="explorer-row-name">
                      {example.title.split(' · ')[0] || example.id}
                      <span className="badge badge-small tone-neutral">Example</span>
                    </span>
                    <span className="explorer-row-meta">
                      {[
                        example.scheduler === 'edf'
                          ? 'EDF'
                          : example.scheduler === 'fixed_priority'
                            ? 'Fixed priority'
                            : example.scheduler === 'mixed'
                              ? 'Mixed'
                              : null,
                        example.transactions ? `${example.transactions} flows` : null,
                        example.assignmentRecommended ? 'assignment' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
