import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface CanvasNode {
  key: string;
  kind: string;
  name: string;
  title: string;
  subtitle?: string;
  meta?: string[];
  icon: IconName;
  x: number;
  y: number;
  width: number;
  height: number;
  accent?: 'blue' | 'violet' | 'green' | 'amber' | 'slate' | 'red';
  className?: string;
  selected?: boolean;
  selectable?: boolean;
  draggable?: boolean;
  testId?: string;
  customBody?: ReactNode;
  onSelect?: () => void;
  onOpen?: () => void;
  onContextMenu?: (x: number, y: number) => void;
}

export interface CanvasLink {
  key: string;
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}

interface VisualCanvasBoardProps {
  nodes: CanvasNode[];
  links: CanvasLink[];
  onMoveNode?: (key: string, x: number, y: number) => void;
  ariaLabel: string;
}

interface DragState {
  key: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  x: number;
  y: number;
  moved: boolean;
}

export function VisualCanvasBoard({
  nodes,
  links,
  onMoveNode,
  ariaLabel,
}: VisualCanvasBoardProps) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const movedRef = useRef(false);

  const effectiveNodes = useMemo(
    () =>
      nodes.map((node) =>
        drag && drag.key === node.key
          ? { ...node, x: drag.x, y: drag.y }
          : node,
      ),
    [nodes, drag],
  );

  const positions = useMemo(() => {
    const map = new Map<string, CanvasNode>();
    for (const node of effectiveNodes) map.set(node.key, node);
    return map;
  }, [effectiveNodes]);

  const width = Math.max(
    700,
    ...effectiveNodes.map((node) => node.x + node.width + 60),
  );
  const height = Math.max(
    290,
    ...effectiveNodes.map((node) => node.y + node.height + 60),
  );

  const handlePointerDown = (
    event: PointerEvent<HTMLDivElement>,
    node: CanvasNode,
  ) => {
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    if (event.button !== 0 || node.draggable === false || !onMoveNode) {
      if (node.selectable !== false) node.onSelect?.();
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    movedRef.current = false;
    setDrag({
      key: node.key,
      startX: event.clientX,
      startY: event.clientY,
      origX: node.x,
      origY: node.y,
      x: node.x,
      y: node.y,
      moved: false,
    });
    if (node.selectable !== false) node.onSelect?.();
  };

  const handlePointerMove = (
    event: PointerEvent<HTMLDivElement>,
    node: CanvasNode,
  ) => {
    if (!drag || drag.key !== node.key) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const moved = drag.moved || Math.abs(dx) > 2 || Math.abs(dy) > 2;
    movedRef.current = moved;
    setDrag({
      ...drag,
      x: Math.max(4, drag.origX + dx),
      y: Math.max(4, drag.origY + dy),
      moved,
    });
  };

  const handlePointerUp = (
    event: PointerEvent<HTMLDivElement>,
    node: CanvasNode,
  ) => {
    if (!drag || drag.key !== node.key) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag.moved && onMoveNode) {
      onMoveNode(node.key, drag.x, drag.y);
    }
    setDrag(null);
  };

  const markerId = 'visual-canvas-arrow';
  const isDragging = (key: string) => Boolean(drag && drag.key === key);

  return (
    <div className="visual-canvas-scroll" data-testid="visual-canvas">
      <div
        className="visual-canvas"
        role="application"
        aria-label={ariaLabel}
        style={{ width, height }}
      >
        <svg
          className="visual-canvas-links"
          width={width}
          height={height}
          aria-hidden="true"
        >
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" />
            </marker>
          </defs>
          {links.map((link) => {
            const from = positions.get(link.from);
            const to = positions.get(link.to);
            if (!from || !to) return null;
            const x1 = from.x + from.width;
            const y1 = from.y + from.height / 2;
            const x2 = to.x - 4;
            const y2 = to.y + to.height / 2;
            const midX = x1 + Math.max(24, (x2 - x1) / 2);
            const path =
              x2 >= x1
                ? `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`
                : `M ${x1} ${y1} C ${x1 + 40} ${y1}, ${x2 - 40} ${y2}, ${x2} ${y2}`;
            return (
              <g key={link.key} className="visual-link">
                <path
                  d={path}
                  fill="none"
                  strokeDasharray={link.dashed ? '5 4' : undefined}
                  markerEnd={`url(#${markerId})`}
                />
                {link.label && (
                  <text
                    x={(x1 + x2) / 2}
                    y={(y1 + y2) / 2 - 5}
                    textAnchor="middle"
                  >
                    {link.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {effectiveNodes.map((node) => {
          const selectable = node.selectable !== false;
          const nodeClass = [
            'visual-node',
            `visual-node-${node.kind}`,
            node.className ?? '',
            `visual-accent-${node.accent ?? 'blue'}`,
            node.selected ? 'selected' : '',
            isDragging(node.key) ? 'dragging' : '',
            selectable ? '' : 'context-node',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div
              key={node.key}
              className={nodeClass}
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                minHeight: node.height,
              }}
              data-testid={node.testId}
              data-node-kind={node.kind}
              data-node-name={node.name}
              role={selectable ? 'button' : undefined}
              tabIndex={selectable ? 0 : undefined}
              aria-pressed={selectable ? node.selected : undefined}
              aria-label={`${node.kind}: ${node.name}`}
              title={
                selectable
                  ? 'Click or right-click to edit properties; drag to move'
                  : node.name
              }
              onPointerDown={(event) => handlePointerDown(event, node)}
              onPointerMove={(event) => handlePointerMove(event, node)}
              onPointerUp={(event) => handlePointerUp(event, node)}
              onPointerCancel={(event) => handlePointerUp(event, node)}
              onContextMenu={(event) => {
                if (node.onContextMenu) {
                  event.preventDefault();
                  node.onContextMenu(event.clientX, event.clientY);
                } else if (selectable) {
                  event.preventDefault();
                  node.onSelect?.();
                }
              }}
              onDoubleClick={(event) => {
                if (!selectable) return;
                event.preventDefault();
                node.onSelect?.();
                node.onOpen?.();
              }}
              onKeyDown={(event) => {
                if (!selectable) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  node.onSelect?.();
                  if (event.key === 'Enter') node.onOpen?.();
                }
              }}
            >
              {node.customBody ? (
                <>
                  <div className="visual-node-head">
                    <span className="visual-node-icon">
                      <Icon name={node.icon} size={14} />
                    </span>
                    <span className="visual-node-title">{node.title}</span>
                  </div>
                  {node.customBody}
                </>
              ) : (
                <>
                  <div className="visual-node-head">
                    <span className="visual-node-icon">
                      <Icon name={node.icon} size={14} />
                    </span>
                    <span className="visual-node-title">{node.title}</span>
                  </div>
                  {node.subtitle && (
                    <div className="visual-node-subtitle">{node.subtitle}</div>
                  )}
                  {node.meta && node.meta.length > 0 && (
                    <div className="visual-node-meta">
                      {node.meta.map((item) => (
                        <span key={item}>{item}</span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
