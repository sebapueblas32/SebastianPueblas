import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface KpiInfoButtonProps {
  title: string;
  description: string;
  formula?: string;
  actionTip?: string;
  align?: 'left' | 'right';
}

export const KpiInfoButton: React.FC<KpiInfoButtonProps> = ({
  title,
  description,
  formula,
  actionTip,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div className="relative inline-flex items-center" ref={containerRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Ver descripción de ${title}`}
        aria-expanded={open}
        title={`¿Qué mide ${title}?`}
        className={`inline-flex items-center justify-center w-5 h-5 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 ${
          open
            ? 'text-sky-900 bg-sky-100'
            : 'text-slate-400 hover:text-sky-800 hover:bg-slate-100'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Descripción de ${title}`}
          className={`absolute top-6 ${
            align === 'right' ? 'right-0' : 'left-0'
          } z-40 w-72 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-md shadow-lg p-3.5 text-left space-y-2`}
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-1.5">
            <span className="text-xs font-semibold text-slate-900 leading-snug">
              {title}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar descripción"
              className="p-0.5 text-slate-400 hover:text-slate-700 rounded shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">{description}</p>

          {formula && (
            <div className="p-2 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono text-slate-700">
              {formula}
            </div>
          )}

          {actionTip && (
            <div className="text-[11px] text-sky-900 leading-snug">
              <strong className="font-semibold">Cómo actuar:</strong> {actionTip}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
