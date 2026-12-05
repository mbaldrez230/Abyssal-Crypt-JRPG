import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { AudioFX } from '../game/audio';

interface ModalSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  locked?: boolean;
  size?: 'narrow' | 'default' | 'wide';
  onClose?: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const ModalSheet: React.FC<ModalSheetProps> = ({
  open,
  title,
  subtitle,
  locked = false,
  size = 'default',
  onClose,
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open || locked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        AudioFX.click();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, locked, onClose]);

  if (!open) return null;

  const maxWidthClass =
    size === 'narrow' ? 'max-w-[420px]' : size === 'wide' ? 'max-w-[480px]' : 'max-w-[464px]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (!locked && onClose) {
          AudioFX.click();
          onClose();
        }
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90dvh] flex flex-col rounded-t-2xl bg-[#151320] border-t-2 border-x border-[#d4a64a] shadow-2xl overflow-hidden pb-safe`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2 pb-0.5 shrink-0 bg-[#100e1a]">
          <div className="w-10 h-1 rounded-full bg-[#4a4368]" />
        </div>

        <div className="flex items-center justify-between gap-2.5 px-4 py-2.5 border-b border-[#342e4d] bg-[#100e1a] shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-[#ffd452] truncate">{title}</h3>
            {subtitle && (
              <p className="text-[11px] text-[#9e97b3] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          {!locked && onClose && (
            <button
              type="button"
              onClick={() => {
                AudioFX.click();
                onClose();
              }}
              aria-label="Close"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#9e97b3] hover:text-[#f1eadc] hover:bg-[#242038] transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 flex-wrap px-4 py-2.5 border-t border-[#342e4d] bg-[#100e1a] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
