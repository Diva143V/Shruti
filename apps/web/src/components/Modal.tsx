import { useEffect, useRef, type FormEvent, type ReactNode, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

let nextModalId = 1;
const activeModalStack: number[] = [];

function getVisibleFocusables(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.getClientRects().length > 0 || el === document.activeElement
  );
}

export interface ModalProps {
  ariaLabelledBy: string;
  onClose: () => void;
  children: ReactNode;
  backdropClassName?: string;
  className?: string;
  as?: "div" | "form";
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnBackdropClick?: boolean;
}

/**
 * Accessible modal primitive with:
 * - Tab / Shift+Tab focus trap
 * - Escape key close isolated via stopPropagation()
 * - Optional backdrop click dismissal
 * - isConnected-guarded focus restoration on unmount
 */
export function Modal({
  ariaLabelledBy,
  onClose,
  children,
  backdropClassName = "recap-backdrop",
  className = "recap-modal",
  as = "div",
  onSubmit,
  initialFocusRef,
  closeOnBackdropClick = true,
}: ModalProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const modalId = nextModalId++;
    activeModalStack.push(modalId);
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const container = containerRef.current;

    if (container) {
      const preferred = initialFocusRef?.current;
      if (preferred && container.contains(preferred)) {
        preferred.focus();
      } else {
        const autoInput = container.querySelector<HTMLElement>(
          "input:not([disabled]), textarea:not([disabled])"
        );
        const target = autoInput ?? getVisibleFocusables(container)[0] ?? container;
        target.focus();
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (activeModalStack[activeModalStack.length - 1] !== modalId) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !containerRef.current) return;

      const focusables = getVisibleFocusables(containerRef.current);
      if (focusables.length === 0) {
        event.preventDefault();
        containerRef.current.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || active === first || !focusables.includes(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !focusables.includes(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      const stackIdx = activeModalStack.lastIndexOf(modalId);
      if (stackIdx !== -1) activeModalStack.splice(stackIdx, 1);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [initialFocusRef]);

  return (
    <div
      className={backdropClassName}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      onClick={(event) => {
        if (closeOnBackdropClick && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      {as === "form" ? (
        <form
          ref={(node) => {
            containerRef.current = node;
          }}
          className={className}
          tabIndex={-1}
          onSubmit={onSubmit}
        >
          {children}
        </form>
      ) : (
        <div
          ref={(node) => {
            containerRef.current = node;
          }}
          className={className}
          tabIndex={-1}
        >
          {children}
        </div>
      )}
    </div>
  );
}
