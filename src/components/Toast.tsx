import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const duration = toast.actionLabel ? 6500 : toast.kind === 'error' ? 5200 : 3200;
    const timer = window.setTimeout(onDismiss, duration);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const styles =
    toast.kind === 'success'
      ? 'border-sage/30 bg-card text-ink'
      : toast.kind === 'error'
        ? 'border-red-300 bg-red-50/95 text-red-900'
        : 'border-gold/40 bg-card text-ink';

  const Icon =
    toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? AlertCircle : Info;

  const iconColor =
    toast.kind === 'success'
      ? 'text-sage'
      : toast.kind === 'error'
        ? 'text-red-700'
        : 'text-gold';

  return (
    <div
      role="status"
      className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 pointer-events-auto animate-modal"
    >
      <div
        className={`flex items-center gap-2.5 rounded-full border px-4 py-2.5 text-sm shadow-[var(--shadow-float)] backdrop-blur-sm ${styles}`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
        <span className="font-medium">{toast.text}</span>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              toast.onAction?.();
              onDismiss();
            }}
            className="ml-1 rounded-full bg-sage px-2.5 py-0.5 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark"
          >
            {toast.actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fermer la notification"
          className="ml-0.5 rounded-full p-0.5 text-muted hover:bg-black/5 hover:text-ink transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
