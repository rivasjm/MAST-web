import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

const RESIZER_WIDTH = 6;

interface ResizeState {
  startX: number;
  startWidth: number;
}

interface HorizontalResizerOptions {
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  minContentWidth: number;
  cssVariable: string;
  label: string;
  title: string;
  panelSide?: 'left' | 'right';
}

function clampWidth(
  parent: HTMLElement,
  proposed: number,
  minWidth: number,
  maxWidth: number,
  minContentWidth: number,
): number {
  const maxByParent = Math.max(
    minWidth,
    parent.clientWidth - RESIZER_WIDTH - minContentWidth,
  );
  const max = Math.min(maxWidth, maxByParent);
  return Math.max(minWidth, Math.min(max, Math.round(proposed)));
}

/**
 * Shared horizontal resize behavior for side panels.
 */
export function useHorizontalResizer({
  defaultWidth,
  minWidth,
  maxWidth,
  minContentWidth,
  cssVariable,
  label,
  title,
  panelSide = 'right',
}: HorizontalResizerOptions) {
  const [width, setWidth] = useState(defaultWidth);
  const [resizing, setResizing] = useState(false);
  const resizeRef = useRef<ResizeState | null>(null);
  const growSign = panelSide === 'left' ? 1 : -1;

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
      clampWidth(
        parent,
        state.startWidth + growSign * (event.clientX - state.startX),
        minWidth,
        maxWidth,
        minContentWidth,
      ),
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
    setWidth(clampWidth(parent, width + delta, minWidth, maxWidth, minContentWidth));
  };

  return {
    width,
    resizing,
    paneStyle: {
      [cssVariable]: `${width}px`,
    } as CSSProperties,
    resizerProps: {
      role: 'separator' as const,
      'aria-orientation': 'vertical' as const,
      'aria-label': label,
      'aria-valuemin': minWidth,
      'aria-valuemax': maxWidth,
      'aria-valuenow': Math.round(width),
      tabIndex: 0,
      title,
      onPointerDown: startResize,
      onPointerMove: moveResize,
      onPointerUp: endResize,
      onPointerCancel: endResize,
      onDoubleClick: () => setWidth(defaultWidth),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'ArrowLeft') nudgeResize(event, -growSign * 16);
        else if (event.key === 'ArrowRight') nudgeResize(event, growSign * 16);
        else if (event.key === 'Home') nudgeResize(event, -maxWidth);
        else if (event.key === 'End') nudgeResize(event, maxWidth);
      },
    },
  };
}

export function usePropertiesResizer() {
  return useHorizontalResizer({
    defaultWidth: 272,
    minWidth: 200,
    maxWidth: 620,
    minContentWidth: 240,
    cssVariable: '--visual-properties-width',
    label: 'Resize properties panel',
    title: 'Drag to resize the Properties panel. Double-click to reset.',
  });
}

export function useSystemsSidebarResizer() {
  return useHorizontalResizer({
    defaultWidth: 276,
    minWidth: 200,
    maxWidth: 560,
    minContentWidth: 360,
    cssVariable: '--systems-sidebar-width',
    label: 'Resize Systems sidebar',
    title: 'Drag to resize the Systems sidebar. Double-click to reset.',
    panelSide: 'left',
  });
}
