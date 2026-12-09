import React, { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, PenLine, Sparkles } from 'lucide-react';

export type OnboardingChoice = 'beginner' | 'browse';

interface OnboardingModalProps {
  open: boolean;
  onFinish: (choice: OnboardingChoice) => void;
}

const TOTAL_STEPS = 2;

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onFinish }) => {
  const [step, setStep] = useState(0);
  const titleId = useId();
  const touchStartXRef = useRef<number | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    if (open) {
      setStep(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleBack = (e: Event) => {
      e.stopImmediatePropagation();
      e.preventDefault();
      setStep((cur) => {
        if (cur > 0) return cur - 1;
        onFinishRef.current('browse');
        return 0;
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onFinishRef.current('browse');
      }
    };

    window.addEventListener('bakelite-android-back', handleBack, { capture: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('bakelite-android-back', handleBack, { capture: true });
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const delta = endX - startX;
    if (delta < -48 && step < TOTAL_STEPS - 1) {
      setStep((s) => s + 1);
    } else if (delta > 48 && step > 0) {
      setStep((s) => s - 1);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-5 bg-bake-ink/55"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-[380px] rounded-[28px] bg-bake-bg border border-bake-border p-6 shadow-sheet space-y-5"
      >
        <div className="flex items-center justify-between gap-2">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="min-h-11 px-3 -ml-2 rounded-xl text-sm font-bold text-bake-ink flex items-center gap-1 cursor-pointer active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>上一步</span>
            </button>
          ) : (
            <span className="text-sm font-extrabold flex items-center gap-1.5 text-bake-primary-deep">
              <PenLine className="w-4 h-4" aria-hidden="true" />
              <span>欢迎来到甜帮帮</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => onFinish('browse')}
            className="min-h-11 px-3 -mr-2 rounded-xl text-sm font-bold text-bake-muted cursor-pointer active:scale-95"
          >
            跳过
          </button>
        </div>

        <div key={step} className="animate-[fade-up_200ms_var(--ease-sheet)] motion-reduce:animate-none">
          {step === 0 ? (
            <div className="text-center space-y-4 py-2">
              <div className="w-20 h-20 rounded-3xl mx-auto flex items-center justify-center bg-bake-primary-soft text-bake-primary-deep shadow-card">
                <BookOpen className="w-10 h-10" strokeWidth={2} aria-hidden="true" />
              </div>
              <h2 id={titleId} className="text-2xl font-extrabold text-bake-ink leading-snug">
                在家做甜品，不翻车
              </h2>
              <p className="text-base text-bake-ink/85 leading-7">
                称一样勾一样，跟着大字一步步做，手脏也能轻松翻页。
              </p>
            </div>
          ) : (
            <div className="text-center space-y-4 py-1">
              <div className="w-20 h-20 rounded-3xl mx-auto flex items-center justify-center bg-bake-matcha-soft text-bake-matcha shadow-card">
                <Sparkles className="w-10 h-10" strokeWidth={2} aria-hidden="true" />
              </div>
              <h2 id={titleId} className="text-2xl font-extrabold text-bake-ink leading-snug">
                第一次做甜品？
              </h2>
              <p className="text-base text-bake-ink/85 leading-7">
                从最不容易失败的一款开始，跟着大字一步步做。
              </p>
            </div>
          )}
        </div>

        <div
          className="flex items-center justify-center gap-2.5"
          role="group"
          aria-label={`引导进度，第 ${step + 1} 屏，共 ${TOTAL_STEPS} 屏`}
        >
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
            <span
              key={idx}
              aria-label={`第 ${idx + 1}/${TOTAL_STEPS} 屏`}
              aria-current={idx === step ? 'step' : undefined}
              className={`h-2 rounded-full transition-all motion-reduce:transition-none ${
                idx === step ? 'w-7 bg-bake-primary-deep' : 'w-2 bg-bake-border-strong'
              }`}
            />
          ))}
        </div>

        {step === 0 ? (
          <button
            type="button"
            onClick={() => setStep(1)}
            className="w-full min-h-14 rounded-2xl bg-bake-primary-deep text-white font-extrabold text-base shadow cursor-pointer active:scale-[0.98]"
          >
            下一步
          </button>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onFinish('beginner')}
              className="w-full min-h-14 rounded-2xl bg-bake-primary-deep text-white font-extrabold text-base shadow cursor-pointer active:scale-[0.98]"
            >
              挑一款新手配方 →
            </button>
            <button
              type="button"
              onClick={() => onFinish('browse')}
              className="w-full min-h-12 rounded-2xl bg-bake-oat text-bake-ink font-bold text-base cursor-pointer active:scale-[0.98]"
            >
              我先自己逛逛
            </button>
            <p className="text-sm text-bake-muted text-center pt-1">
              烤箱温差、减糖记录这些，用到再说。
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
