export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  message: string;
  title?: string;
  variant: ToastVariant;
  durationMs: number;
  action?: ToastAction;
  createdAt: number;
}

export interface CreateToastInput {
  id?: string;
  message: string;
  title?: string;
  variant?: ToastVariant;
  durationMs?: number;
  action?: ToastAction;
}

export const MAX_VISIBLE_TOASTS = 4;

export const DEFAULT_TOAST_DURATION_MS: Record<ToastVariant, number> = {
  success: 3500,
  info: 4000,
  warning: 5000,
  error: 6500,
};

let fallbackSequence = 0;

function defaultIdGenerator(now: number): string {
  fallbackSequence += 1;
  return `toast-${now}-${fallbackSequence}`;
}

export function createToastItem(
  input: CreateToastInput,
  now: number = Date.now(),
  idGenerator: () => string = () => defaultIdGenerator(now)
): ToastItem {
  const variant: ToastVariant = input.variant ?? 'info';
  const rawDuration = input.durationMs ?? DEFAULT_TOAST_DURATION_MS[variant];
  const durationMs = Number.isFinite(rawDuration) && rawDuration >= 0 ? rawDuration : DEFAULT_TOAST_DURATION_MS[variant];
  const trimmedTitle = input.title?.trim();

  return {
    id: input.id && input.id.trim().length > 0 ? input.id.trim() : idGenerator(),
    message: input.message.trim(),
    ...(trimmedTitle ? { title: trimmedTitle } : {}),
    variant,
    durationMs,
    ...(input.action ? { action: input.action } : {}),
    createdAt: now,
  };
}

export function enqueueToast(
  queue: readonly ToastItem[],
  incoming: ToastItem,
  maxVisible: number = MAX_VISIBLE_TOASTS
): ToastItem[] {
  if (!incoming.message) {
    return [...queue];
  }

  const limit = Math.max(1, Math.floor(maxVisible));

  // Deduplicate identical (variant, message) so repeated clicks refresh instead of spamming
  const deduplicated = queue.filter(
    (item) => !(item.variant === incoming.variant && item.message === incoming.message)
  );

  const next = [...deduplicated, incoming];

  while (next.length > limit) {
    // Prefer evicting the oldest non-error toast before dropping an error toast
    const nonErrorIndex = next.findIndex((item) => item.variant !== 'error');
    if (nonErrorIndex !== -1) {
      next.splice(nonErrorIndex, 1);
    } else {
      next.shift();
    }
  }

  return next;
}

export function dismissToast(queue: readonly ToastItem[], id: string): ToastItem[] {
  return queue.filter((item) => item.id !== id);
}

export function dismissLatestToast(queue: readonly ToastItem[]): ToastItem[] {
  if (queue.length === 0) {
    return [];
  }
  return queue.slice(0, -1);
}

export function clearToasts(): ToastItem[] {
  return [];
}

export function getToastAriaRole(variant: ToastVariant): 'alert' | 'status' {
  return variant === 'error' ? 'alert' : 'status';
}
