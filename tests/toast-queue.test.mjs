import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TOAST_DURATION_MS,
  MAX_VISIBLE_TOASTS,
  clearToasts,
  createToastItem,
  dismissLatestToast,
  dismissToast,
  enqueueToast,
  getToastAriaRole,
} from '../lib/domain/toast-queue.ts';

test('createToastItem applies variant default duration, trims text, and assigns unique ids', () => {
  const first = createToastItem({ message: '  Audit complete  ', variant: 'success' }, 1000);
  const second = createToastItem(
    { message: 'API error', title: '  Error  ', variant: 'error' },
    2000
  );

  assert.equal(first.message, 'Audit complete');
  assert.equal(second.title, 'Error');
  assert.notEqual(first.id, second.id);
  assert.equal(first.durationMs, DEFAULT_TOAST_DURATION_MS.success);
  assert.equal(second.durationMs, DEFAULT_TOAST_DURATION_MS.error);
});

test('enqueueToast caps visible stack at MAX_VISIBLE_TOASTS and prioritizes keeping errors', () => {
  let queue = [];
  queue = enqueueToast(
    queue,
    createToastItem({ id: 'err-1', message: 'Critical failure', variant: 'error' }, 1)
  );
  for (let i = 1; i <= MAX_VISIBLE_TOASTS; i += 1) {
    queue = enqueueToast(
      queue,
      createToastItem({ id: `info-${i}`, message: `Info ${i}`, variant: 'info' }, i + 1)
    );
  }

  assert.equal(queue.length, MAX_VISIBLE_TOASTS);
  // Error toast is preserved while oldest non-error toast (info-1) is evicted
  assert.deepEqual(
    queue.map((t) => t.id),
    ['err-1', 'info-2', 'info-3', 'info-4']
  );
});

test('enqueueToast deduplicates identical variant + message pairs', () => {
  const first = createToastItem({ id: 'a', message: 'Saved', variant: 'success' }, 100);
  const duplicate = createToastItem({ id: 'b', message: 'Saved', variant: 'success' }, 200);

  let queue = enqueueToast([], first);
  queue = enqueueToast(queue, duplicate);

  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, 'b');
  assert.equal(queue[0].createdAt, 200);
});

test('dismissToast, dismissLatestToast, and clearToasts update queue immutably', () => {
  let queue = [];
  queue = enqueueToast(queue, createToastItem({ id: 'a', message: 'A' }, 1));
  queue = enqueueToast(queue, createToastItem({ id: 'b', message: 'B' }, 2));
  queue = enqueueToast(queue, createToastItem({ id: 'c', message: 'C' }, 3));

  const afterRemoveMiddle = dismissToast(queue, 'b');
  assert.deepEqual(
    afterRemoveMiddle.map((t) => t.id),
    ['a', 'c']
  );

  const afterEscape = dismissLatestToast(afterRemoveMiddle);
  assert.deepEqual(
    afterEscape.map((t) => t.id),
    ['a']
  );

  assert.deepEqual(clearToasts(), []);
  assert.deepEqual(dismissLatestToast([]), []);
});

test('getToastAriaRole maps error to alert and non-error variants to status', () => {
  assert.equal(getToastAriaRole('error'), 'alert');
  assert.equal(getToastAriaRole('success'), 'status');
  assert.equal(getToastAriaRole('warning'), 'status');
  assert.equal(getToastAriaRole('info'), 'status');
});
