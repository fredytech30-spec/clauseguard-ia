'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import {
  clearToasts,
  createToastItem,
  dismissLatestToast,
  dismissToast,
  enqueueToast,
  getToastAriaRole,
  type CreateToastInput,
  type ToastItem,
  type ToastVariant,
} from '@/lib/domain/toast-queue';

export interface ToastContextValue {
  toasts: readonly ToastItem[];
  notify: (input: CreateToastInput) => string;
  success: (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) => string;
  error: (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) => string;
  warning: (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) => string;
  info: (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    container: string;
    iconColor: string;
    actionButton: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    container: 'border-safe-border bg-white text-obsidian',
    iconColor: 'text-safe',
    actionButton:
      'bg-safe text-white hover:opacity-90 focus-visible:ring-safe',
    Icon: CheckCircle2,
  },
  error: {
    container: 'border-critical-border bg-critical-surface text-obsidian',
    iconColor: 'text-critical',
    actionButton:
      'bg-critical text-white hover:opacity-90 focus-visible:ring-critical',
    Icon: AlertCircle,
  },
  warning: {
    container: 'border-caution-border bg-caution-surface text-obsidian',
    iconColor: 'text-caution',
    actionButton:
      'bg-caution text-white hover:opacity-90 focus-visible:ring-caution',
    Icon: AlertTriangle,
  },
  info: {
    container: 'border-info-border bg-white text-obsidian',
    iconColor: 'text-info',
    actionButton:
      'bg-obsidian text-white hover:opacity-90 focus-visible:ring-obsidian',
    Icon: Info,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());
  const pausedIdsRef = useRef<Set<string>>(new Set());

  const clearTimer = useCallback((id: string) => {
    const handle = timersRef.current.get(id);
    if (handle !== undefined) {
      window.clearTimeout(handle);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      pausedIdsRef.current.delete(id);
      setToasts((prev) => dismissToast(prev, id));
    },
    [clearTimer]
  );

  const scheduleDismiss = useCallback(
    (item: ToastItem) => {
      if (item.durationMs <= 0) {
        return;
      }
      clearTimer(item.id);
      const handle = window.setTimeout(() => {
        if (!pausedIdsRef.current.has(item.id)) {
          dismiss(item.id);
        }
      }, item.durationMs);
      timersRef.current.set(item.id, handle);
    },
    [clearTimer, dismiss]
  );

  const notify = useCallback(
    (input: CreateToastInput): string => {
      const item = createToastItem(input);
      if (!item.message) {
        return '';
      }
      setToasts((prev) => enqueueToast(prev, item));
      scheduleDismiss(item);
      return item.id;
    },
    [scheduleDismiss]
  );

  const success = useCallback(
    (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) =>
      notify({ ...options, message, variant: 'success' }),
    [notify]
  );

  const error = useCallback(
    (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) =>
      notify({ ...options, message, variant: 'error' }),
    [notify]
  );

  const warning = useCallback(
    (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) =>
      notify({ ...options, message, variant: 'warning' }),
    [notify]
  );

  const info = useCallback(
    (message: string, options?: Omit<CreateToastInput, 'message' | 'variant'>) =>
      notify({ ...options, message, variant: 'info' }),
    [notify]
  );

  const clear = useCallback(() => {
    timersRef.current.forEach((handle) => window.clearTimeout(handle));
    timersRef.current.clear();
    pausedIdsRef.current.clear();
    setToasts(clearToasts());
  }, []);

  // Dismiss the most recent toast on Escape key
  useEffect(() => {
    if (toasts.length === 0) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setToasts((prev) => {
          const latest = prev[prev.length - 1];
          if (latest) {
            clearTimer(latest.id);
            pausedIdsRef.current.delete(latest.id);
          }
          return dismissLatestToast(prev);
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toasts.length, clearTimer]);

  // Cleanup all timers on unmount
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((handle) => window.clearTimeout(handle));
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      notify,
      success,
      error,
      warning,
      info,
      dismiss,
      clear,
    }),
    [toasts, notify, success, error, warning, info, dismiss, clear]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Floating Zero-CLS Toast Viewport */}
      <div
        aria-live="polite"
        aria-atomic="false"
        aria-label="Notifications"
        className="no-print pointer-events-none fixed bottom-20 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 md:bottom-6 md:right-6"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          const Icon = style.Icon;
          return (
            <div
              key={item.id}
              role={getToastAriaRole(item.variant)}
              onMouseEnter={() => {
                pausedIdsRef.current.add(item.id);
                clearTimer(item.id);
              }}
              onMouseLeave={() => {
                pausedIdsRef.current.delete(item.id);
                scheduleDismiss(item);
              }}
              onFocus={() => {
                pausedIdsRef.current.add(item.id);
                clearTimer(item.id);
              }}
              onBlur={() => {
                pausedIdsRef.current.delete(item.id);
                scheduleDismiss(item);
              }}
              className={`animate-toast-enter pointer-events-auto flex items-start gap-3 rounded-lg border p-3.5 shadow-lg transition-[transform,opacity] duration-200 motion-reduce:transition-none ${style.container}`}
            >
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`}
                aria-hidden="true"
                strokeWidth={2}
              />

              <div className="min-w-0 flex-1">
                {item.title && (
                  <p className="text-xs font-semibold text-obsidian">
                    {item.title}
                  </p>
                )}
                <p className="text-xs leading-relaxed text-obsidian/85">
                  {item.message}
                </p>

                {item.action && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        item.action?.onClick();
                        dismiss(item.id);
                      }}
                      className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-reduce:transition-none ${style.actionButton}`}
                    >
                      {item.action.label}
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Fermer la notification"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-obsidian/65 transition-colors duration-150 hover:bg-stonebg hover:text-obsidian focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian focus-visible:ring-offset-1 motion-reduce:transition-none"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
