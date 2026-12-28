import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

const DEFAULT_WIDTH = 272;
const MIN_WIDTH = 200;
const MAX_WIDTH = 620;
const MIN_CANVAS_WIDTH = 240;
const RESIZER_WIDTH = 6;

interface ResizeState {
  startX: number;
  startWidth: number;
}

function clampWidth(parent: HTMLElement, proposed: number): number {
  const maxByParent = Math.max(
    MIN_WIDTH,
    parent.clientWidth - RESIZER_WIDTH - MIN_CANVAS_WIDTH,
  );
  const max = Math.min(MAX_WIDTH, maxByParent);
  return Math.max(MIN_WIDTH, Math.min(max, Math.round(proposed)));
}

/**
 * Shared horizontal resize behavior for the Properties sidebar used by the
 * visual and simple editors.
 */
export function usePropertiesResizer() {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [resizing, setResizing] = useState(false);
  const resizeRef = useRef<ResizeState | null>(null);

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const parent = event.currentTarget.parentElement;
    if (!parent) return;
    event.preventDefault();
    resizeRef.current = { startX: event.clientX, startWidth: width };
    event.currentTarget.setPointerCapture(event.pointerId);
    setResizing(true);
  };

  const moveResize = (event: PointerEvent<HTMLDivElement>) => {
    const state = resizeRef.current;
    if (!state) return;
    const parent = event.currentTarget.parentElement;
    if (!parent) return;
    setWidth(
      clampWidth(parent, state.startWidth + (state.startX - event.clientX)),
    );
  };

  const endResize = (event: PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const nudgeResize = (
    event: KeyboardEvent<HTMLDivElement>,
    delta: number,
  ) => {
    const parent = event.currentTarget.parentElement;
    if (!parent) return;
    event.preventDefault();
    setWidth(clampWidth(parent, width + delta));
  };

  return {
    width,
    resizing,
    paneStyle: {
      '--visual-properties-width': `${width}px`,
    } as CSSProperties,
    resizerProps: {
      role: 'separator' as const,
      'aria-orientation': 'vertical' as const,
      'aria-label': 'Resize properties panel',
      'aria-valuemin': MIN_WIDTH,
      'aria-valuemax': MAX_WIDTH,
      'aria-valuenow': Math.round(width),
      tabIndex: 0,
      title: 'Drag to resize the Properties panel. Double-click to reset.',
      onPointerDown: startResize,
      onPointerMove: moveResize,
      onPointerUp: endResize,
      onPointerCancel: endResize,
      onDoubleClick: () => setWidth(DEFAULT_WIDTH),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'ArrowLeft') nudgeResize(event, 16);
        else if (event.key === 'ArrowRight') nudgeResize(event, -16);
        else if (event.key === 'Home') nudgeResize(event, -MAX_WIDTH);
        else if (event.key === 'End') nudgeResize(event, MAX_WIDTH);
      },
    },
  };
}
