import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExampleCatalog } from '../lib/examples';
import { formatDateTime } from '../lib/mastOutput';
import type { SavedSystemRecord } from '../lib/storage';
import { Icon } from './Icon';

interface ExplorerProps {
  cases: SavedSystemRecord[];
  exampleCatalog: ExampleCatalog;
  selectedCaseId: string | null;
  activeCaseId: string | null;
  problemCounts?: Record<string, { errors: number; warnings: number }>;
  onSelectCase: (id: string) => void;
  onOpenCase: (caseRecord: SavedSystemRecord) => void;
  onAnalyzeCase: (caseRecord: SavedSystemRecord) => void;
  onNewSystem: () => void;
  onImportFile: (file: File) => void;
  onRenameCase: (id: string, name: string) => void;
  onDuplicateCase: (caseRecord: SavedSystemRecord) => void;
  onDeleteCase: (caseRecord: SavedSystemRecord) => void;
  onDownloadCase: (caseRecord: SavedSystemRecord) => void;
  onCollapse?: () => void;
}

function isBuiltInCase(caseRecord: SavedSystemRecord): boolean {
  return Boolean(caseRecord.origin?.startsWith('builtin:'));
}

function caseTimestampLabel(caseRecord: SavedSystemRecord): string {
  const modified = caseRecord.updatedAt > caseRecord.createdAt;
  const timestamp = modified ? caseRecord.updatedAt : caseRecord.createdAt;
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  return `${modified ? 'Modified' : 'Created'} ${formatDateTime(timestamp)}`;
}

function modelKind(caseRecord: SavedSystemRecord): string {
  const content = caseRecord.textContent || '';
  const model = caseRecord.visualModel;
  const transactions = model
    ? model.transactions.length
    : (content.match(/\bTransaction\s*\(/gi) ?? []).length;
  const processors = model
    ? model.processors.length
    : (content.match(/\bProcessing_Resource\s*\(/gi) ?? []).length;
  const parts: string[] = [];
  if (processors > 0) parts.push(`${processors} proc.`);
  if (transactions > 0) parts.push(`${transactions} flows`);
  if (parts.length === 0) {
    if (content.trim()) {
      parts.push(`${content.split('\n').length} lines`);
    } else {
      parts.push('Empty system');
    }
  }
  return parts.join(' · ');
}

export function Explorer({
  cases,
  exampleCatalog,
  selectedCaseId,
  activeCaseId,
  problemCounts,
  onSelectCase,
  onOpenCase,
  onAnalyzeCase,
  onNewSystem,
  onImportFile,
  onRenameCase,
  onDuplicateCase,
  onDeleteCase,
  onDownloadCase,
  onCollapse,
}: ExplorerProps) {
  const [search, setSearch] = useState('');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() => new Set());
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const activeRowRef = useRef<HTMLLIElement | null>(null);

  const activeCaseRecordForTree = useMemo(
    () => cases.find((caseRecord) => caseRecord.id === activeCaseId) ?? null,
    [cases, activeCaseId],
  );
  const activeExampleCategory = useMemo(() => {
    if (
      !activeCaseRecordForTree ||
      !isBuiltInCase(activeCaseRecordForTree)
    ) {
      return null;
    }
    const meta = exampleCatalog.byOrigin[activeCaseRecordForTree.origin ?? ''];
    return meta?.category ?? 'other';
  }, [activeCaseRecordForTree, exampleCatalog]);

  useEffect(() => {
    if (!activeCaseId || !activeExampleCategory) return;
    setExpandedDirs((previous) => {
      const groupKey = `group:${activeExampleCategory}`;
      if (previous.has('root') && previous.has(groupKey)) return previous;
      const next = new Set(previous);
      next.add('root');
      next.add(groupKey);
      return next;
    });
  }, [activeCaseId, activeExampleCategory]);

  useEffect(() => {
    if (!activeCaseId) return;
    const active = cases.find((caseRecord) => caseRecord.id === activeCaseId);
    if (!active) return;
    setSearch((previous) => {
      const filter = previous.trim().toLowerCase();
      if (!filter) return previous;
      const haystack =
        `${active.name} ${active.source} ${active.textContent}`.toLowerCase();
      return haystack.includes(filter) ? previous : '';
    });
  }, [activeCaseId]);

  useEffect(() => {
    if (!menuFor) return;
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (menuFor && target instanceof Element && !target.closest('.explorer-row-menu-wrap')) {
        setMenuFor(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuFor(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuFor]);

  const query = search.trim().toLowerCase();
  const filteredCases = useMemo(() => {
    if (!query) return cases;
    return cases.filter((caseRecord) => {
      const haystack = `${caseRecord.name} ${caseRecord.source} ${caseRecord.textContent}`
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [cases, query]);

  const userCases = useMemo(
    () => filteredCases.filter((caseRecord) => !isBuiltInCase(caseRecord)),
    [filteredCases],
  );

  const exampleGroups = useMemo(() => {
    const grouped = new Map<
      string,
      { id: string; label: string; cases: SavedSystemRecord[] }
    >();
    for (const caseRecord of filteredCases) {
      if (!isBuiltInCase(caseRecord)) continue;
      const meta = exampleCatalog.byOrigin[caseRecord.origin ?? ''];
      const category = meta?.category ?? 'other';
      const label = meta?.label ?? 'Other';
      let entry = grouped.get(category);
      if (!entry) {
        entry = { id: category, label, cases: [] };
        grouped.set(category, entry);
      }
      entry.cases.push(caseRecord);
    }
    const ordered: Array<{ id: string; label: string; cases: SavedSystemRecord[] }> = [];
    for (const group of exampleCatalog.groups) {
      const entry = grouped.get(group.id);
      if (entry) {
        ordered.push(entry);
        grouped.delete(group.id);
      }
    }
    for (const entry of grouped.values()) ordered.push(entry);
    return ordered;
  }, [filteredCases, exampleCatalog]);

  const searching = query.length > 0;
  const rootCollapsed = !searching && !expandedDirs.has('root');
  const exampleCount = exampleGroups.reduce((total, group) => total + group.cases.length, 0);

  useEffect(() => {
    if (!activeCaseId) return;
    const frame = window.requestAnimationFrame(() => {
      activeRowRef.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeCaseId, expandedDirs, searching]);

  const toggleDir = (key: string) => {
    setExpandedDirs((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const startRename = (caseRecord: SavedSystemRecord) => {
    setRenamingId(caseRecord.id);
    setRenameValue(caseRecord.name);
    setMenuFor(null);
  };

  const commitRename = (caseRecord: SavedSystemRecord) => {
    const next = renameValue.trim();
    if (next && next !== caseRecord.name) onRenameCase(caseRecord.id, next);
    setRenamingId(null);
  };

  const renderCaseRow = (caseRecord: SavedSystemRecord) => {
    const open = caseRecord.id === activeCaseId;
    const selected = caseRecord.id === selectedCaseId;
    const problems = problemCounts?.[caseRecord.id];
    const timestampLabel = caseTimestampLabel(caseRecord);
    return (
      <li
        key={caseRecord.id}
        ref={open ? activeRowRef : undefined}
        className={`explorer-row case-row ${open ? 'open' : ''} ${selected ? 'selected' : ''}`}
        data-testid="case-item"
        data-case-id={caseRecord.id}
        data-case-name={caseRecord.name}
      >
        {renamingId === caseRecord.id ? (
          <form
            className="explorer-rename-form"
            onSubmit={(event) => {
              event.preventDefault();
              commitRename(caseRecord);
            }}
          >
            <input
              type="text"
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              onBlur={() => commitRename(caseRecord)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setRenamingId(null);
              }}
              aria-label="System name"
              autoFocus
              data-testid="rename-case-input"
            />
          </form>
        ) : (
          <button
            type="button"
            className="explorer-row-main"
            onClick={() => onSelectCase(caseRecord.id)}
            onDoubleClick={() => onOpenCase(caseRecord)}
            onContextMenu={(event) => {
              event.preventDefault();
              onSelectCase(caseRecord.id);
              setMenuFor(caseRecord.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onOpenCase(caseRecord);
              } else if (event.key === 'F2') {
                event.preventDefault();
                startRename(caseRecord);
              }
            }}
            aria-current={open ? 'true' : undefined}
            title="Click to select · double-click (Enter) to open · F2 to rename"
            data-testid={`open-case-${caseRecord.id}`}
          >
            <span className="explorer-row-name">
              <span className="case-kind-icon" aria-hidden="true">
                <Icon name="sliders" size={13} />
              </span>
              <span className="case-name-text">{caseRecord.name || 'system'}</span>
              {open && <span className="explorer-row-open-tag">open</span>}
            </span>
            <span className="explorer-row-meta">
              {modelKind(caseRecord)}
              {problems && (problems.errors > 0 || problems.warnings > 0) && (
                <>
                  {' · '}
                  {problems.errors > 0 && (
                    <span className="case-problem-count errors">
                      {problems.errors} err
                    </span>
                  )}
                  {problems.errors > 0 && problems.warnings > 0 && ' '}
                  {problems.warnings > 0 && (
                    <span className="case-problem-count warnings">
                      {problems.warnings} warn
                    </span>
                  )}
                </>
              )}
            </span>
            {timestampLabel && (
              <span className="explorer-row-timestamp">{timestampLabel}</span>
            )}
          </button>
        )}
        <div className="explorer-row-menu-wrap">
          <button
            type="button"
            className="explorer-row-menu-button"
            onClick={() => {
              onSelectCase(caseRecord.id);
              setMenuFor((current) =>
                current === caseRecord.id ? null : caseRecord.id,
              );
            }}
            aria-label={`Actions for ${caseRecord.name}`}
            aria-expanded={menuFor === caseRecord.id}
            aria-haspopup="menu"
            data-testid={`case-menu-button-${caseRecord.id}`}
          >
            <span aria-hidden="true">⋮</span>
          </button>
          {menuFor === caseRecord.id && (
            <div className="explorer-row-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuFor(null);
                  onOpenCase(caseRecord);
                }}
              >
                Open
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuFor(null);
                  onAnalyzeCase(caseRecord);
                }}
              >
                Analyze
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => startRename(caseRecord)}
              >
                Rename
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuFor(null);
                  onDuplicateCase(caseRecord);
                }}
              >
                Duplicate
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuFor(null);
                  onDownloadCase(caseRecord);
                }}
              >
                Download .txt
              </button>
              <button
                type="button"
                role="menuitem"
                className="danger-text"
                onClick={() => {
                  setMenuFor(null);
                  onDeleteCase(caseRecord);
                }}
              >
                Delete
              </button>
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="explorer cases-view" id="cases-view" data-testid="explorer">
      <div className="explorer-head">
        <span className="explorer-title">
          Systems <span className="count-pill">{cases.length}</span>
        </span>
        {onCollapse && (
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-small explorer-collapse"
            onClick={onCollapse}
            title="Hide Systems view"
            aria-label="Hide Systems view"
            data-testid="sidebar-collapse-button"
          >
            <Icon name="chevronLeft" size={15} />
          </button>
        )}
      </div>

      <div className="explorer-actions">
        <button
          type="button"
          className="btn btn-primary btn-small explorer-new-button"
          onClick={onNewSystem}
          data-testid="new-case-button"
        >
          <Icon name="plus" size={14} />
          New system
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => importInputRef.current?.click()}
          title="Import a MAST .txt model as a new system"
          data-testid="import-txt-button"
        >
          <Icon name="upload" size={14} />
          Import .txt
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept=".txt,.mast,.mst,text/plain"
          multiple
          className="visually-hidden"
          aria-label="Import MAST model file"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            for (const file of files) onImportFile(file);
            event.target.value = '';
          }}
        />
      </div>

      <label className="explorer-search">
        <span className="visually-hidden">Filter systems</span>
        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Filter systems…"
          data-testid="explorer-search-input"
        />
        {search.length > 0 && (
          <button
            type="button"
            className="explorer-search-clear"
            onClick={() => setSearch('')}
            aria-label="Clear filter"
            data-testid="explorer-search-clear"
          >
            <Icon name="x" size={13} />
          </button>
        )}
      </label>

      <p className="explorer-dblclick-hint">
        Double-click to open · right-click for actions
      </p>

      <div className="explorer-scroll">
        {filteredCases.length === 0 ? (
          <div className="explorer-empty" data-testid="cases-empty">
            {cases.length === 0
              ? 'No systems yet. Create a system or import a .txt model.'
              : 'No systems match the filter.'}
          </div>
        ) : (
          <>
            {(userCases.length > 0 || !query) && (
              <section
                className="explorer-section explorer-user-section"
                data-testid="user-systems-section"
              >
                {userCases.length === 0 ? (
                  <div className="explorer-empty explorer-empty-inline">
                    No user systems yet. Create a system or import a .txt model.
                  </div>
                ) : (
                  <ul
                    className="explorer-list explorer-system-list"
                    data-testid="cases-list"
                  >
                    {userCases.map((caseRecord) => renderCaseRow(caseRecord))}
                  </ul>
                )}
              </section>
            )}

            {exampleGroups.length > 0 && (
              <section
                className="explorer-section explorer-examples-section"
                data-testid="examples-directory"
              >
                <button
                  type="button"
                  className="explorer-dir-toggle explorer-dir-root"
                  onClick={() => toggleDir('root')}
                  aria-expanded={!rootCollapsed}
                  data-testid="example-dir-toggle-root"
                >
                  <span className="explorer-dir-chevron" aria-hidden="true">
                    <Icon name={rootCollapsed ? 'chevronRight' : 'chevronDown'} size={12} />
                  </span>
                  <span className="explorer-dir-icon" aria-hidden="true">
                    <Icon name="folderOpen" size={14} />
                  </span>
                  <span className="explorer-dir-label">examples</span>
                  <span className="count-pill">{exampleCount}</span>
                </button>
                {!rootCollapsed && (
                  <div className="explorer-dir-children explorer-examples-children">
                    {exampleGroups.map((group) => {
                      const dirKey = `group:${group.id}`;
                      const collapsed = !searching && !expandedDirs.has(dirKey);
                      return (
                        <div
                          className="explorer-dir"
                          key={group.id}
                          data-testid={`example-dir-${group.id}`}
                        >
                          <button
                            type="button"
                            className="explorer-dir-toggle"
                            onClick={() => toggleDir(dirKey)}
                            aria-expanded={!collapsed}
                            data-testid={`example-dir-toggle-${group.id}`}
                          >
                            <span className="explorer-dir-chevron" aria-hidden="true">
                              <Icon
                                name={collapsed ? 'chevronRight' : 'chevronDown'}
                                size={12}
                              />
                            </span>
                            <span className="explorer-dir-icon" aria-hidden="true">
                              <Icon name="folderOpen" size={13} />
                            </span>
                            <span className="explorer-dir-label">{group.label}</span>
                            <span className="count-pill">{group.cases.length}</span>
                          </button>
                          {!collapsed && (
                            <ul
                              className="explorer-list explorer-dir-list explorer-system-list"
                              data-testid={`example-dir-list-${group.id}`}
                            >
                              {group.cases.map((caseRecord) => renderCaseRow(caseRecord))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
