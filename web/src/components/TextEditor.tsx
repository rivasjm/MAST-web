import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { basicSetup } from 'codemirror';
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { Icon } from './Icon';

const MAST_KEYWORDS = new Set(
  [
    'Model',
    'Model_Name',
    'Model_Date',
    'System_Pip_Behaviour',
    'Processing_Resource',
    'Regular_Processor',
    'Scheduler',
    'Primary_Scheduler',
    'Policy',
    'Fixed_Priority',
    'EDF',
    'Worst_Context_Switch',
    'Avg_Context_Switch',
    'Best_Context_Switch',
    'Max_Priority',
    'Min_Priority',
    'Scheduling_Server',
    'Regular',
    'Server_Sched_Parameters',
    'Fixed_Priority_Policy',
    'EDF_Policy',
    'The_Priority',
    'Deadline',
    'Preassigned',
    'Operation',
    'Simple',
    'Enclosing',
    'Worst_Case_Execution_Time',
    'Avg_Case_Execution_Time',
    'Best_Case_Execution_Time',
    'Composite_Operation_List',
    'Shared_Resource',
    'SRP_Resource',
    'Immediate_Ceiling_Resource',
    'Ceiling',
    'Preemption_Level',
    'Shared_Resources_List',
    'Shared_Resources_To_Lock',
    'Shared_Resources_To_Unlock',
    'Transaction',
    'External_Events',
    'Internal_Events',
    'Event_Handlers',
    'Timing_Requirements',
    'Hard_Global_Deadline',
    'Soft_Global_Deadline',
    'Hard_Local_Deadline',
    'Referenced_Event',
    'referenced_event',
    'Periodic',
    'Sporadic',
    'Aperiodic',
    'Period',
    'Min_Interarrival',
    'Max_Interarrival',
    'Avg_Interarrival',
    'Max_Jitter',
    'Phase',
    'Distribution',
    'UNIFORM',
    'Activity',
    'Input_Event',
    'Output_Event',
    'Activity_Operation',
    'Activity_Server',
    'Network',
    'Scheduling_Server',
  ].map((word) => word.toLowerCase()),
);

const mastLanguage = StreamLanguage.define({
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match('--')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('=>')) return 'operator';
    if (stream.match(/^"(?:[^"\\]|\\.)*"/)) return 'string';
    if (stream.match(/^[0-9]+(?:\.[0-9]+)?(?:[Ee][+-]?[0-9]+)?/)) return 'number';
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const word = stream.current().toLowerCase();
      if (MAST_KEYWORDS.has(word)) return 'keyword';
      if (word === 'yes' || word === 'no' || word === 'strict') return 'atom';
      return null;
    }
    if (stream.match(/^[(),;:=%]/)) return 'punctuation';
    stream.next();
    return null;
  },
});

const mastHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--syntax-keyword)', fontWeight: '600' },
  { tag: tags.atom, color: 'var(--syntax-atom)', fontWeight: '600' },
  { tag: tags.string, color: 'var(--syntax-string)' },
  { tag: tags.number, color: 'var(--syntax-number)' },
  { tag: tags.comment, color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: tags.operator, color: 'var(--syntax-operator)' },
  { tag: tags.punctuation, color: 'var(--syntax-punctuation)' },
]);

interface TextEditorProps {
  value: string;
  onChange: (value: string) => void;
  onOpenFile?: (file: File) => void;
  onSave?: () => void;
  onDiscard?: () => void;
  onCopy?: () => void;
  onDownload?: () => void;
  saving?: boolean;
  dirty?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  /** Increment token to jump to a 1-based line number. */
  jumpToLine?: { line: number; token: number } | null;
}

export function TextEditor({
  value,
  onChange,
  onOpenFile,
  onSave,
  onDiscard,
  onCopy,
  onDownload,
  saving = false,
  dirty = false,
  disabled = false,
  readOnly = false,
  jumpToLine = null,
}: TextEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const syncingRef = useRef(false);
  const readOnlyCompartment = useRef(new Compartment());
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!containerRef.current) return;
    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          mastLanguage,
          syntaxHighlighting(mastHighlight),
          EditorView.lineWrapping,
          readOnlyCompartment.current.of([
            EditorState.readOnly.of(readOnly),
            EditorView.editable.of(!readOnly),
          ]),
          EditorView.contentAttributes.of({
            'aria-label': readOnly
              ? 'MAST model read-only preview'
              : 'MAST model text editor',
            spellcheck: 'false',
            autocapitalize: 'off',
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !syncingRef.current && !readOnly) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
        ],
      }),
      parent: containerRef.current,
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor is created once; external changes are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    syncingRef.current = true;
    view.dispatch({
      effects: readOnlyCompartment.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
    syncingRef.current = false;
  }, [readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      syncingRef.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
      syncingRef.current = false;
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jumpToLine) return;
    const lineNumber = Math.max(1, Math.min(view.state.doc.lines, jumpToLine.line));
    const line = view.state.doc.line(lineNumber);
    view.dispatch({
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
    view.focus();
  }, [jumpToLine]);

  const stats = useMemo(() => {
    const lines = value.length === 0 ? 0 : value.split('\n').length;
    return { lines, chars: value.length };
  }, [value]);

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled || readOnly) return;
    dragDepth.current += 1;
    if (event.dataTransfer.types.includes('Files')) setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = disabled || readOnly ? 'none' : 'copy';
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (disabled || readOnly) return;
    const file = event.dataTransfer.files?.[0];
    if (file && onOpenFile) onOpenFile(file);
  };

  const toolbarActions =
    onCopy || onDownload ? (
      <div className="toolbar-group editor-toolbar-actions">
        {onCopy && (
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onCopy}
            title="Copy the MAST model text to the clipboard"
            data-testid="copy-mast-button"
          >
            <Icon name="copy" size={14} />
            Copy MAST
          </button>
        )}
        {onDownload && (
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onDownload}
            title="Download the current MAST model as a .txt file"
            data-testid="download-mast-button"
          >
            <Icon name="download" size={14} />
            Download .txt
          </button>
        )}
      </div>
    ) : null;

  return (
    <div
      className={`text-editor ${dragging ? 'is-dragging' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="text-editor"
    >
      {!readOnly && (
        <div className="editor-toolbar">
          <div className="toolbar-group">
            {onSave && (
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={onSave}
                disabled={saving || !dirty}
                title="Validate MAST syntax, update the system and show changes in the Visual page"
                data-testid="save-text-button"
              >
                <Icon name="save" size={16} />
                {saving ? 'Saving…' : 'Save'}
              </button>
            )}
            {onDiscard && (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={onDiscard}
                disabled={saving || !dirty}
                title="Discard unsaved changes and restore the last saved system"
                data-testid="discard-text-button"
              >
                <Icon name="x" size={14} />
                Discard unsaved changes
              </button>
            )}
            {dirty && (
              <span className="editor-dirty-label" data-testid="text-dirty-label">
                Unsaved changes
              </span>
            )}
          </div>
          {toolbarActions}
        </div>
      )}
      {readOnly && (
        <div className="editor-toolbar editor-toolbar-readonly">
          <span className="editor-hint">
            Read-only text preview.
          </span>
          {toolbarActions}
        </div>
      )}
      <div className="editor-shell" data-testid="codemirror-shell">
        <div ref={containerRef} className="codemirror-host" />
        {dragging && !readOnly && (
          <div className="drop-overlay">
            <Icon name="upload" size={30} />
            <span>Drop the .txt file to load it into the editor</span>
          </div>
        )}
      </div>
      <div className="editor-status">
        <span>
          {stats.lines} lines · {stats.chars} characters
        </span>
        <span>{readOnly ? 'MAST format · read-only' : 'MAST format · plain text'}</span>
      </div>
    </div>
  );
}
