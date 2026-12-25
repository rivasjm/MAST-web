import { useEffect, useMemo, useRef, useState } from 'react';
import type { SavedSystemRecord } from '../lib/storage';
import { Icon } from './Icon';

interface ExplorerProps {
  cases: SavedSystemRecord[];
  selectedCaseId: string | null;
  activeCaseId: string | null;
  problemCounts?: Record<string, { errors: number; warnings: number }>;
  onSelectCase: (id: string) => void;
  onOpenCase: (caseRecord: SavedSystemRecord) => void;
  onAnalyzeCase: (caseRecord: SavedSystemRecord) => void;
  onNewVisual: () => void;
  onNewBlankText: () => void;
  onImportFile: (file: File) => void;
  onRenameCase: (id: string, name: string) => void;
  onDuplicateCase: (caseRecord: SavedSystemRecord) => void;
  onDeleteCase: (caseRecord: SavedSystemRecord) => void;
  onDownloadCase: (caseRecord: SavedSystemRecord) => void;
  onClose?: () => void;
}

function modelKind(caseRecord: SavedSystemRecord): string {
  if (caseRecord.source === 'visual') return 'Visual model';
  const content = caseRecord.textContent || '';
  const transactions = (content.match(/\bTransaction\s*\(/gi) ?? []).length;
  const processors = (content.match(/\bProcessing_Resource\s*\(/gi) ?? []).length;
  const parts = ['Text model'];
  if (processors > 0) parts.push(`${processors} proc.`);
  if (transactions > 0) parts.push(`${transactions} flows`);
  if (parts.length === 1) {
    parts.push(`${content.split('\n').length} lines`);
  }
  return parts.join(' · ');
}

export function Explorer({
  cases,
  selectedCaseId,
  activeCaseId,
  problemCounts,
  onSelectCase,
  onOpenCase,
  onAnalyzeCase,
  onNewVisual,
  onNewBlankText,
  onImportFile,
  onRenameCase,
  onDuplicateCase,
  onDeleteCase,
  onDownloadCase,
  onClose,
}: ExplorerProps) {
  const [search, setSearch] = useState('');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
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
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuFor(null);
        setNewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [newMenuOpen, menuFor]);

  const query = search.trim().toLowerCase();
  const filteredCases = useMemo(() => {
    if (!query) return cases;
    return cases.filter((caseRecord) => {
      const haystack = `${caseRecord.name} ${caseRecord.source} ${caseRecord.textContent}`
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [cases, query]);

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

  return (
    <div className="explorer cases-view" id="cases-view" data-testid="explorer">
      <div className="explorer-head">
        <span className="explorer-title">
          Cases <span className="count-pill">{cases.length}</span>
        </span>
        {onClose && (
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-small explorer-close"
            onClick={onClose}
            aria-label="Close cases view"
          >
            <Icon name="x" size={15} />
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
            data-testid="new-case-button"
          >
            <Icon name="plus" size={14} />
            New case
          </button>
          {newMenuOpen && (
            <div className="explorer-new-menu" role="menu" data-testid="new-case-menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setNewMenuOpen(false);
                  onNewVisual();
                }}
                data-testid="new-visual-button"
              >
                <Icon name="sliders" size={14} />
                <span>
                  <strong>Visual template</strong>
                  <small>New case with the graphical editor</small>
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
                <Icon name="fileText" size={14} />
                <span>
                  <strong>Blank text model</strong>
                  <small>New empty MAST .txt case</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setNewMenuOpen(false);
                  importInputRef.current?.click();
                }}
                data-testid="new-import-button"
              >
                <Icon name="upload" size={14} />
                <span>
                  <strong>Import .txt…</strong>
                  <small>Add an existing MAST text model as a case</small>
                </span>
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => importInputRef.current?.click()}
          title="Import a MAST .txt model as a new case"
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
        <span className="visually-hidden">Filter cases</span>
        <Icon name="list" size={14} />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Filter cases…"
          data-testid="explorer-search-input"
        />
        {search && (
          <button
            type="button"
            className="explorer-search-clear"
            onClick={() => setSearch('')}
            aria-label="Clear filter"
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
              ? 'No cases yet. Create a visual case or import a .txt model.'
              : 'No cases match the filter.'}
          </div>
        ) : (
          <ul className="explorer-list" data-testid="cases-list">
            {filteredCases.map((caseRecord) => {
              const open = caseRecord.id === activeCaseId;
              const selected = caseRecord.id === selectedCaseId;
              const problems = problemCounts?.[caseRecord.id];
              return (
                <li
                  key={caseRecord.id}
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
                        aria-label="Case name"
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
                          <Icon
                            name={caseRecord.source === 'visual' ? 'sliders' : 'fileText'}
                            size={13}
                          />
                        </span>
                        <span className="case-name-text">{caseRecord.name || 'case'}</span>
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
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
