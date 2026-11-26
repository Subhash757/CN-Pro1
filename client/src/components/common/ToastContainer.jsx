import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useNetDrop } from '../../context/NetDropContext.jsx';

const STYLES = {
  success: {
    border: 'border-emerald-500/40 bg-navy-900/95',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  error: {
    border: 'border-rose-500/40 bg-navy-900/95',
    icon: AlertCircle,
    iconColor: 'text-rose-400',
  },
  warning: {
    border: 'border-amber-500/40 bg-navy-900/95',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  info: {
    border: 'border-indigo-500/40 bg-navy-900/95',
    icon: Info,
    iconColor: 'text-indigo-400',
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useNetDrop();
  if (!toasts.length) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0">
      {toasts.map((toast) => {
        const cfg = STYLES[toast.type] || STYLES.info;
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-2xl backdrop-blur-md transition-all ${cfg.border}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${cfg.iconColor}`} />
            <div className="min-w-0 flex-1">
              {toast.title && <p className="text-sm font-semibold text-white">{toast.title}</p>}
              {toast.message && <p className="mt-0.5 text-xs text-slate-300">{toast.message}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
