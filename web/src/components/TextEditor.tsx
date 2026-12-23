import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { basicSetup } from 'codemirror';
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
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
  onOpenFile: (file: File) => void;
  onDownload: () => void;
  onNewModel: () => void;
  disabled?: boolean;
}

export function TextEditor({
  value,
  onChange,
  onOpenFile,
  onDownload,
  onNewModel,
  disabled = false,
}: TextEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onChangeRef = useRef(onChange);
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
          EditorView.contentAttributes.of({
            'aria-label': 'Editor de texto del modelo MAST',
            spellcheck: 'false',
            autocapitalize: 'off',
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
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
    // El editor se crea una sola vez; los cambios externos se sincronizan abajo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  const stats = useMemo(() => {
    const lines = value.length === 0 ? 0 : value.split('\n').length;
    return { lines, chars: value.length };
  }, [value]);

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    dragDepth.current += 1;
    if (event.dataTransfer.types.includes('Files')) setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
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
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) onOpenFile(file);
  };

  return (
    <div
      className={`text-editor ${dragging ? 'is-dragging' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="text-editor"
    >
      <div className="editor-toolbar">
        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => fileInputRef.current?.click()}
            title="Abrir un modelo MAST desde un fichero .txt"
          >
            <Icon name="folderOpen" size={16} />
            Abrir .txt
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.mast,.mst,text/plain"
            className="visually-hidden"
            aria-label="Abrir fichero de modelo MAST"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onOpenFile(file);
              event.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onDownload}
            title="Descargar el contenido actual como .txt"
          >
            <Icon name="download" size={16} />
            Descargar .txt
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={onNewModel}
            title="Reiniciar con una plantilla monoprocesador válida"
          >
            <Icon name="fileText" size={16} />
            Nueva plantilla
          </button>
        </div>
        <span className="editor-hint">Arrastra un .txt o pega aquí tu modelo</span>
      </div>
      <div className="editor-shell" data-testid="codemirror-shell">
        <div ref={containerRef} className="codemirror-host" />
        {dragging && (
          <div className="drop-overlay">
            <Icon name="upload" size={30} />
            <span>Suelta el fichero .txt para cargarlo en el editor</span>
          </div>
        )}
      </div>
      <div className="editor-status">
        <span>
          {stats.lines} líneas · {stats.chars} caracteres
        </span>
        <span>Formato MAST · texto plano</span>
      </div>
    </div>
  );
}
