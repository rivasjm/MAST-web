import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface HelpTipProps {
  /** Technical explanation shown in the popup. */
  text: string;
  /** Accessible label for the help button (for example a field label). */
  label?: string;
  /** Optional prefix; renders `${testId}-button` and `${testId}-tooltip`. */
  testId?: string;
}

interface TipPosition {
  left: number;
  top?: number;
  bottom?: number;
}

const TIP_WIDTH = 240;
const TIP_MARGIN = 8;

/**
 * Compact circular "?" button that reveals technical help on hover or
 * keyboard focus. The popup is portaled to the document body with fixed
 * positioning so it is not clipped by scrollable inspectors/sidebars.
 */
export function HelpTip({ text, label, testId }: HelpTipProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [position, setPosition] = useState<TipPosition>({ left: TIP_MARGIN, top: 0 });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const tooltipId = useId();
  const open = hovered || focused;

  const updatePosition = () => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const left = Math.max(
      TIP_MARGIN,
      Math.min(rect.left + rect.width / 2 - TIP_WIDTH / 2, viewportWidth - TIP_WIDTH - TIP_MARGIN),
    );
    if (rect.top > window.innerHeight / 2) {
      setPosition({
        left,
        bottom: Math.max(TIP_MARGIN, window.innerHeight - rect.top + 5),
      });
    } else {
      setPosition({ left, top: rect.bottom + 5 });
    }
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const close = () => {
      setHovered(false);
      setFocused(false);
    };
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  return (
    <span className={`help-tip ${open ? 'is-open' : ''}`}>
      <button
        ref={buttonRef}
        type="button"
        className="help-tip-button"
        aria-label={label ? `${label} help` : 'Help'}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        data-testid={testId ? `${testId}-button` : undefined}
        onMouseEnter={() => {
          updatePosition();
          setHovered(true);
        }}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => {
          updatePosition();
          setFocused(true);
        }}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setHovered(false);
            setFocused(false);
          }
        }}
        onClick={(event) => {
          // Prevent an enclosing <label> from activating its checkbox/input.
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        ?
      </button>
      {open &&
        createPortal(
          <span
            id={tooltipId}
            className="help-tip-popup"
            role="tooltip"
            style={{
              left: position.left,
              top: position.top,
              bottom: position.bottom,
            }}
            data-testid={testId ? `${testId}-tooltip` : undefined}
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}
