import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  closeLabel?: string;
  footer?: React.ReactNode;
  dismissible?: boolean;
  children: React.ReactNode;
}

// 维护已打开抽屉的后进先出栈，用于多层抽屉按返回键只关最顶层，并同步通知安卓原生返回拦截
const activeSheetStack: symbol[] = [];
export const SHEET_STACK_EVENT = 'bakelite-sheet-stack-change';

export function getActiveBottomSheetCount(): number {
  return activeSheetStack.length;
}

function notifySheetStackChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SHEET_STACK_EVENT, { detail: activeSheetStack.length }));
  }
}

function useKeyboardInset(active: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!active) {
      setInset(0);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);
  return inset;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  title,
  subtitle,
  onClose,
  closeLabel,
  footer,
  dismissible = true,
  children
}) => {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const sheetTokenRef = useRef<symbol>(Symbol('bottom-sheet'));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const titleId = useId();
  const kb = useKeyboardInset(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 220);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const token = sheetTokenRef.current;
    activeSheetStack.push(token);
    notifySheetStackChange();

    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    if (activeSheetStack.length === 1) {
      document.body.style.overflow = 'hidden';
    }
    panelRef.current?.focus({ preventScroll: true });

    const isTopmost = () => activeSheetStack[activeSheetStack.length - 1] === token;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible && isTopmost()) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    const onAndroidBack = (e: Event) => {
      if (!isTopmost()) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (dismissible) {
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('bakelite-android-back', onAndroidBack, { capture: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('bakelite-android-back', onAndroidBack, { capture: true });
      const idx = activeSheetStack.lastIndexOf(token);
      if (idx >= 0) activeSheetStack.splice(idx, 1);
      notifySheetStackChange();
      if (activeSheetStack.length === 0) {
        document.body.style.overflow = prevOverflow;
      }
      prevFocus?.focus?.();
    };
  }, [open, dismissible]);

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end items-center">
      <div
        aria-hidden="true"
        onClick={dismissible ? () => onCloseRef.current() : undefined}
        className={`absolute inset-0 bg-bake-ink/45 transition-opacity duration-200 motion-reduce:transition-none ${
          shown ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{ marginBottom: kb }}
        className={`relative z-10 w-full max-w-[480px] max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] flex flex-col overflow-hidden rounded-t-sheet bg-bake-bg text-bake-ink border-t border-bake-border shadow-sheet outline-none transition-transform duration-[240ms] ease-[var(--ease-sheet)] motion-reduce:transition-none ${
          shown ? 'translate-y-0' : 'translate-y-full'
        }`}
      >
        <header className="px-5 pt-4 pb-3 border-b border-bake-border flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-extrabold leading-snug text-bake-ink break-all line-clamp-3">
              {title}
            </h2>
            {subtitle && (
              <p className="text-sm text-bake-muted mt-0.5 leading-snug">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            className="min-h-11 min-w-11 px-3 rounded-xl bg-bake-oat text-bake-ink text-sm font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95 shrink-0"
          >
            {closeLabel ? (
              <span>{closeLabel}</span>
            ) : (
              <>
                <X className="w-4 h-4" aria-hidden="true" />
                <span>关闭</span>
              </>
            )}
          </button>
        </header>

        <div className="flex-1 min-h-0 p-4 overflow-y-auto overscroll-contain">{children}</div>

        {footer && (
          <div className="shrink-0 border-t border-bake-border bg-bake-bg px-4 pt-3">{footer}</div>
        )}

        <div
          className="shrink-0 bg-bake-bg"
          style={{ height: 'max(12px, env(safe-area-inset-bottom))' }}
        />
      </div>
    </div>,
    document.body
  );
};
