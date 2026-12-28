import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';

interface ScreenHelpProps {
  /** Name of the screen, shown as the popup heading. */
  title: string;
  /** Representative icon for the screen shown in the popup header. */
  icon: IconName;
  children: ReactNode;
  /** Optional prefix; renders `${testId}-button` and `${testId}-popup`. */
  testId?: string;
}

const POPUP_WIDTH = 320;
const POPUP_MARGIN = 8;

interface PopupPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

/**
 * Toolbar "Help" button that opens a click-to-open popup describing the
 * purpose of the current visual editor screen. The popup is portaled so it
 * is not clipped by the editor toolbar or canvas.
 */
export function ScreenHelp({ title, icon, children, testId }: ScreenHelpProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopupPosition>({
    left: POPUP_MARGIN,
    top: 0,
    width: POPUP_WIDTH,
    maxHeight: 320,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const popupId = useId();

  const updatePosition = () => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = Math.min(POPUP_WIDTH, window.innerWidth - POPUP_MARGIN * 2);
    const left = Math.max(
      POPUP_MARGIN,
      Math.min(rect.right - width, window.innerWidth - width - POPUP_MARGIN),
    );
    const top = rect.bottom + 5;
    setPosition({
      left,
      top,
      width,
      maxHeight: Math.max(120, window.innerHeight - top - POPUP_MARGIN),
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        buttonRef.current?.contains(target) ||
        popupRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => updatePosition();
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  return (
    <span className="screen-help">
      <button
        ref={buttonRef}
        type="button"
        className="btn btn-ghost btn-small screen-help-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        aria-label={`${title} help`}
        title={`About the ${title} screen`}
        data-testid={testId ? `${testId}-button` : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="help" size={14} />
        <span>Help</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={popupRef}
            id={popupId}
            className="screen-help-popup"
            role="dialog"
            aria-label={`${title} help`}
            style={{
              left: position.left,
              top: position.top,
              width: position.width,
              maxHeight: position.maxHeight,
            }}
            data-testid={testId ? `${testId}-popup` : undefined}
          >
            <div className="screen-help-head">
              <span className="screen-help-icon" aria-hidden="true">
                <Icon name={icon} size={16} />
              </span>
              <div className="screen-help-title">
                <p className="eyebrow">Screen help</p>
                <h3>{title}</h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-small"
                onClick={() => {
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                aria-label="Close help"
                title="Close"
                data-testid={testId ? `${testId}-close` : undefined}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
            <div className="screen-help-body">{children}</div>
          </div>,
          document.body,
        )}
    </span>
  );
}
