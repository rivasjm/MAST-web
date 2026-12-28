import { useEffect, useMemo, useState } from 'react';
import type { VisualModel, VisualValidation } from '../lib/mastModel';
import {
  addSimpleResource,
  addSimpleTask,
  autoAssignSimpleScheduling,
  deleteSimpleResource,
  deleteSimpleTask,
  renameSimpleResource,
  setSimpleSchedulerPolicy,
  updateSimpleTask,
  type SimpleTaskProjection,
} from '../lib/simpleTasks';
import { Icon } from './Icon';
import { ScreenHelp } from './ScreenHelp';
import { usePropertiesResizer } from './usePropertiesResizer';

interface SimpleContextMenu {
  kind: 'task' | 'resource' | 'canvas';
  id: string;
  x: number;
  y: number;
}

interface SimpleTasksEditorProps {
  model: VisualModel;
  projection: SimpleTaskProjection;
  validation: VisualValidation;
  dirty: boolean;
  saving: boolean;
  onChange: (model: VisualModel) => void;
  onSave: () => void;
  onDiscard: () => void;
  onCopy: () => void;
  onDownload: () => void;
}

export function SimpleTasksEditor({
  model,
  projection,
  validation,
  dirty,
  saving,
  onChange,
  onSave,
  onDiscard,
  onCopy,
  onDownload,
}: SimpleTasksEditorProps) {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<SimpleContextMenu | null>(null);
  const propertiesResizer = usePropertiesResizer();

  const selectedTask = projection.tasks.find((task) => task.id === selectedTaskId);
  const selectedResource = projection.resources.find(
    (resource) => resource.id === selectedResourceId,
  );
  const resourceNameById = useMemo(
    () => new Map(projection.resources.map((resource) => [resource.id, resource.name])),
    [projection.resources],
  );

  useEffect(() => {
    if (selectedTaskId && !projection.tasks.some((task) => task.id === selectedTaskId)) {
      setSelectedTaskId(null);
    }
  }, [projection.tasks, selectedTaskId]);

  useEffect(() => {
    if (
      selectedResourceId &&
      !projection.resources.some((resource) => resource.id === selectedResourceId)
    ) {
      setSelectedResourceId(null);
    }
  }, [projection.resources, selectedResourceId]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.tx-context-menu')) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', close, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('wheel', close);
    };
  }, [contextMenu]);

  const focusField = (testId: string) => {
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(
        `[data-testid="${testId}"]`,
      );
      input?.focus();
      input?.select();
    }, 0);
  };

  const openContextMenu = (
    kind: 'task' | 'resource' | 'canvas',
    id: string,
    clientX: number,
    clientY: number,
  ) => {
    const maxX = window.innerWidth - 236;
    const maxY = window.innerHeight - 140;
    setContextMenu({
      kind,
      id,
      x: Math.max(6, Math.min(clientX, maxX)),
      y: Math.max(6, Math.min(clientY, maxY)),
    });
  };

  const selectTask = (taskId: string) => {
    setContextMenu(null);
    setSelectedTaskId(taskId);
    setSelectedResourceId(null);
  };

  const selectResource = (resourceId: string) => {
    setContextMenu(null);
    setSelectedResourceId(resourceId);
    setSelectedTaskId(null);
  };

  const schedulerPolicy =
    model.schedulers[0]?.policy === 'edf' ? 'edf' : 'fixed_priority';

  const handleAddTask = () => {
    const result = addSimpleTask(model);
    onChange(result.model);
    selectTask(result.taskId);
  };

  const handleAddResource = () => {
    const result = addSimpleResource(model);
    onChange(result.model);
    selectResource(result.resourceId);
  };

  const activeErrors = validation.errors;

  return (
    <div className="simple-editor" data-testid="simple-editor">
      <div
        className="editor-toolbar simple-editor-toolbar"
        data-testid="simple-editor-toolbar"
      >
        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={onSave}
            disabled={saving || !dirty}
            title="Save the simple task system"
            data-testid="save-simple-button"
          >
            <Icon name="save" size={16} />
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onDiscard}
            disabled={saving || !dirty}
            title="Discard unsaved changes and restore the last saved system"
            data-testid="discard-simple-button"
          >
            <Icon name="x" size={14} />
            Discard unsaved changes
          </button>
          {dirty && (
            <span className="editor-dirty-label" data-testid="simple-dirty-label">
              Unsaved changes
            </span>
          )}
        </div>
        <div className="toolbar-group editor-toolbar-actions">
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
        </div>
      </div>

      <div className="visual-page-toolbar simple-page-toolbar">
        <div className="visual-toolbar-actions">
          <label
            className="simple-policy-control"
            title="Scheduling policy applied to all periodic tasks"
          >
            <span>Scheduling policy</span>
            <select
              value={schedulerPolicy}
              onChange={(event) =>
                onChange(
                  setSimpleSchedulerPolicy(
                    model,
                    event.target.value as 'fixed_priority' | 'edf',
                  ),
                )
              }
              aria-label="Scheduling policy"
              data-testid="simple-policy-select"
            >
              <option value="fixed_priority">Fixed Priority</option>
              <option value="edf">Earliest Deadline First (EDF)</option>
            </select>
          </label>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => onChange(autoAssignSimpleScheduling(model))}
            disabled={projection.tasks.length === 0}
            title={
              schedulerPolicy === 'edf'
                ? 'Assign each EDF scheduling deadline equal to its task deadline'
                : 'Assign fixed priorities automatically by rate-monotonic order (shorter period = higher priority)'
            }
            data-testid="simple-auto-assign-button"
          >
            <Icon name="sparkles" size={13} />
            {schedulerPolicy === 'edf' ? 'Assign task deadlines' : 'RM priorities'}
          </button>
          <span
            className="simple-toolbar-separator"
            role="separator"
            aria-orientation="vertical"
          />
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={handleAddTask}
            data-testid="add-simple-task-button"
          >
            <Icon name="plus" size={13} />
            New Task
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={handleAddResource}
            data-testid="add-simple-resource-button"
          >
            <Icon name="plus" size={13} />
            New Shared Resource
          </button>
        </div>
        <ScreenHelp title="Simple tasks" icon="clock" testId="simple-help">
          <p>
            This screen is a compact editor for systems made of periodic tasks
            and shared resources. Each task is shown as a rectangle with its
            timing parameters.
          </p>
          <p>
            Select a task to edit its WCET, period, deadline and scheduling
            parameters. Shared resources use immediate ceiling semantics and
            can be assigned to tasks.
          </p>
          <ul>
            <li>Use the scheduling policy selector and RM priorities to configure the scheduler.</li>
            <li>Right-click the canvas or a task to add, rename or delete elements.</li>
          </ul>
        </ScreenHelp>
      </div>

      <div className="simple-editor-body" style={propertiesResizer.paneStyle}>
        <div className="simple-editor-main">
          <div
            className="simple-task-canvas"
            data-testid="simple-task-canvas"
            onContextMenu={(event) => {
              const target = event.target as HTMLElement;
              if (target.closest('.simple-task-box, button')) return;
              event.preventDefault();
              event.stopPropagation();
              openContextMenu('canvas', '', event.clientX, event.clientY);
            }}
          >
            {projection.tasks.length === 0 ? (
              <div className="simple-empty" data-testid="simple-empty-tasks">
                <Icon name="clock" size={24} />
                <p>No periodic tasks yet. Use “New Task” to add one.</p>
              </div>
            ) : (
              <div className="simple-task-grid">
                {projection.tasks.map((task, index) => {
                  const selected = task.id === selectedTaskId;
                  const resourceNames = task.sharedResources
                    .map((id) => resourceNameById.get(id))
                    .filter((name): name is string => Boolean(name));
                  return (
                    <button
                      type="button"
                      key={task.id}
                      className={`simple-task-box ${selected ? 'selected' : ''}`}
                      data-testid={`simple-task-box-${index}`}
                      onClick={() => selectTask(task.id)}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setSelectedTaskId(task.id);
                        setSelectedResourceId(null);
                        openContextMenu('task', task.id, event.clientX, event.clientY);
                      }}
                    >
                      <span className="simple-task-box-head">
                        <span className="simple-task-box-icon">
                          <Icon name="clock" size={13} />
                        </span>
                        <strong>{task.name || '(unnamed task)'}</strong>
                      </span>
                      <span className="simple-task-metrics">
                        <span className="simple-task-metric">
                          <em>WCET</em>
                          <span>{task.wcet || '—'}</span>
                        </span>
                        <span className="simple-task-metric">
                          <em>Period</em>
                          <span>{task.period || '—'}</span>
                        </span>
                        <span className="simple-task-metric">
                          <em>Deadline</em>
                          <span>{task.deadline || '—'}</span>
                        </span>
                        {schedulerPolicy === 'edf' ? (
                          <span className="simple-task-metric">
                            <em>Sched. deadline</em>
                            <span>{task.schedulingDeadline || '—'}</span>
                          </span>
                        ) : (
                          <span className="simple-task-metric">
                            <em>Priority</em>
                            <span>{task.priority || '—'}</span>
                          </span>
                        )}
                      </span>
                      {resourceNames.length > 0 && (
                        <span className="simple-task-resources">
                          {resourceNames.map((name) => (
                            <span className="simple-resource-badge" key={name}>
                              {name}
                            </span>
                          ))}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {activeErrors.length > 0 && (
              <div className="simple-errors" role="status" data-testid="simple-errors">
                <Icon name="alertTriangle" size={13} />
                <span>
                  {activeErrors.length} model problem
                  {activeErrors.length === 1 ? '' : 's'}: {activeErrors[0]}
                </span>
              </div>
            )}
          </div>

          <div className="simple-resources-panel" data-testid="simple-resources-panel">
            <div className="simple-resources-head">
              <h4>Shared resources</h4>
              <span className="field-hint">
                Select a resource to rename or delete it
              </span>
            </div>
            {projection.resources.length === 0 ? (
              <p className="field-hint">No shared resources defined yet.</p>
            ) : (
              <div className="simple-resource-list">
                {projection.resources.map((resource, index) => (
                  <button
                    type="button"
                    key={resource.id}
                    className={`simple-resource-chip ${
                      resource.id === selectedResourceId ? 'selected' : ''
                    }`}
                    data-testid={`simple-resource-chip-${index}`}
                    onClick={() => selectResource(resource.id)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setSelectedResourceId(resource.id);
                      setSelectedTaskId(null);
                      openContextMenu(
                        'resource',
                        resource.id,
                        event.clientX,
                        event.clientY,
                      );
                    }}
                  >
                    <Icon name="database" size={12} />
                    {resource.name || '(unnamed resource)'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          className={`visual-properties-resizer${
            propertiesResizer.resizing ? ' resizing' : ''
          }`}
          data-testid="simple-properties-resizer"
          {...propertiesResizer.resizerProps}
        />
        <aside
          className="visual-properties simple-properties"
          data-testid="simple-properties"
        >
          {selectedTask ? (
            <>
              <div className="visual-properties-head">
                <div>
                  <p className="eyebrow">Properties</p>
                  <h3>{selectedTask.name || '(unnamed task)'}</h3>
                  <p
                    className="visual-properties-type"
                    data-testid="simple-element-type"
                  >
                    Periodic Task
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-small visual-properties-delete"
                  onClick={() => {
                    onChange(deleteSimpleTask(model, selectedTask.id));
                    setSelectedTaskId(null);
                  }}
                  title="Delete selected task"
                  aria-label={`Delete task ${selectedTask.name}`}
                  data-testid="simple-delete-task-button"
                >
                  <Icon name="trash" size={21} />
                </button>
              </div>
              <div className="visual-properties-body">
                <div className="visual-properties-fieldset">
                  <label className="field visual-field">
                    <span>Task name</span>
                    <input
                      type="text"
                      value={selectedTask.name}
                      onChange={(event) =>
                        onChange(
                          updateSimpleTask(model, selectedTask.id, {
                            name: event.target.value,
                          }),
                        )
                      }
                      spellCheck={false}
                      data-testid="simple-task-name"
                    />
                  </label>
                  <div className="visual-field-grid simple-fields-3">
                    <label className="field visual-field">
                      <span>WCET (C)</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={selectedTask.wcet}
                        onChange={(event) =>
                          onChange(
                            updateSimpleTask(model, selectedTask.id, {
                              wcet: event.target.value,
                            }),
                          )
                        }
                        data-testid="simple-task-wcet"
                      />
                    </label>
                    <label className="field visual-field">
                      <span>Period (T)</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={selectedTask.period}
                        onChange={(event) =>
                          onChange(
                            updateSimpleTask(model, selectedTask.id, {
                              period: event.target.value,
                            }),
                          )
                        }
                        data-testid="simple-task-period"
                      />
                    </label>
                    <label className="field visual-field">
                      <span>Deadline (D)</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={selectedTask.deadline}
                        onChange={(event) =>
                          onChange(
                            updateSimpleTask(model, selectedTask.id, {
                              deadline: event.target.value,
                            }),
                          )
                        }
                        data-testid="simple-task-deadline"
                      />
                    </label>
                  </div>
                  {schedulerPolicy === 'edf' ? (
                    <label className="field visual-field">
                      <span>Scheduling deadline</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={selectedTask.schedulingDeadline}
                        onChange={(event) =>
                          onChange(
                            updateSimpleTask(model, selectedTask.id, {
                              schedulingDeadline: event.target.value,
                            }),
                          )
                        }
                        data-testid="simple-task-scheduling-deadline"
                      />
                    </label>
                  ) : (
                    <label className="field visual-field">
                      <span>Fixed priority</span>
                      <input
                        type="number"
                        step="1"
                        value={selectedTask.priority}
                        onChange={(event) =>
                          onChange(
                            updateSimpleTask(model, selectedTask.id, {
                              priority: event.target.value,
                            }),
                          )
                        }
                        data-testid="simple-task-priority"
                      />
                    </label>
                  )}
                  <div className="simple-resource-usage">
                    <span className="visual-group-label">Shared resources used</span>
                    {projection.resources.length === 0 ? (
                      <p className="field-hint">No shared resources defined yet.</p>
                    ) : (
                      projection.resources.map((resource) => (
                        <label className="option-row" key={resource.id}>
                          <input
                            type="checkbox"
                            checked={selectedTask.sharedResources.includes(resource.id)}
                            onChange={(event) => {
                              const next = event.target.checked
                                ? [...selectedTask.sharedResources, resource.id]
                                : selectedTask.sharedResources.filter(
                                    (id) => id !== resource.id,
                                  );
                              onChange(
                                updateSimpleTask(model, selectedTask.id, {
                                  sharedResources: next,
                                }),
                              );
                            }}
                            data-testid={`simple-task-resource-${resource.id}`}
                          />
                          <span>
                            <strong>{resource.name}</strong>
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : selectedResource ? (
            <>
              <div className="visual-properties-head">
                <div>
                  <p className="eyebrow">Properties</p>
                  <h3>{selectedResource.name || '(unnamed resource)'}</h3>
                  <p
                    className="visual-properties-type"
                    data-testid="simple-element-type"
                  >
                    Immediate Ceiling Resource
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-small visual-properties-delete"
                  onClick={() => {
                    onChange(deleteSimpleResource(model, selectedResource.id));
                    setSelectedResourceId(null);
                  }}
                  title="Delete selected shared resource"
                  aria-label={`Delete shared resource ${selectedResource.name}`}
                  data-testid="simple-delete-resource-button"
                >
                  <Icon name="trash" size={21} />
                </button>
              </div>
              <div className="visual-properties-body">
                <div className="visual-properties-fieldset">
                  <label className="field visual-field">
                    <span>Resource name</span>
                    <input
                      type="text"
                      value={selectedResource.name}
                      onChange={(event) =>
                        onChange(
                          renameSimpleResource(
                            model,
                            selectedResource.id,
                            event.target.value,
                          ),
                        )
                      }
                      spellCheck={false}
                      data-testid="simple-resource-name"
                    />
                  </label>
                  <p className="field-hint">
                    Shared resources are modeled as Immediate_Ceiling_Resource.
                    Select which tasks use each resource in the task properties.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="visual-properties-body">
              <div className="visual-inspector-empty">
                <Icon name="clock" size={22} />
                <p>
                  Select a task rectangle to edit its WCET, period and deadline, or
                  select a shared resource to rename it.
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>

      {contextMenu && (
        <div
          className="tx-context-menu"
          role="menu"
          aria-label="Simple editor actions"
          data-testid="simple-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {contextMenu.kind === 'canvas' ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="tx-context-menu-item"
                data-testid="simple-canvas-menu-new-task"
                onClick={() => {
                  setContextMenu(null);
                  handleAddTask();
                }}
              >
                <Icon name="plus" size={12} />
                New task
              </button>
              <button
                type="button"
                role="menuitem"
                className="tx-context-menu-item"
                data-testid="simple-canvas-menu-new-resource"
                onClick={() => {
                  setContextMenu(null);
                  handleAddResource();
                }}
              >
                <Icon name="plus" size={12} />
                New shared resource
              </button>
            </>
          ) : contextMenu.kind === 'resource' ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="tx-context-menu-item"
                data-testid="simple-menu-rename-resource"
                onClick={() => {
                  const id = contextMenu.id;
                  setContextMenu(null);
                  setSelectedResourceId(id);
                  setSelectedTaskId(null);
                  focusField('simple-resource-name');
                }}
              >
                <Icon name="fileText" size={12} />
                Rename resource
              </button>
              <button
                type="button"
                role="menuitem"
                className="tx-context-menu-item"
                data-testid="simple-menu-new-resource"
                onClick={() => {
                  setContextMenu(null);
                  handleAddResource();
                }}
              >
                <Icon name="plus" size={12} />
                New shared resource
              </button>
              <div className="tx-context-menu-separator" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="tx-context-menu-item danger"
                data-testid="simple-menu-delete-resource"
                onClick={() => {
                  onChange(deleteSimpleResource(model, contextMenu.id));
                  setSelectedResourceId(null);
                  setContextMenu(null);
                }}
              >
                <Icon name="trash" size={12} />
                Delete shared resource
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="tx-context-menu-item"
                data-testid="simple-menu-rename-task"
                onClick={() => {
                  const id = contextMenu.id;
                  setContextMenu(null);
                  setSelectedTaskId(id);
                  setSelectedResourceId(null);
                  focusField('simple-task-name');
                }}
              >
                <Icon name="fileText" size={12} />
                Rename task
              </button>
              <div className="tx-context-menu-separator" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="tx-context-menu-item danger"
                data-testid="simple-menu-delete-task"
                onClick={() => {
                  onChange(deleteSimpleTask(model, contextMenu.id));
                  setSelectedTaskId(null);
                  setContextMenu(null);
                }}
              >
                <Icon name="trash" size={12} />
                Delete task
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
