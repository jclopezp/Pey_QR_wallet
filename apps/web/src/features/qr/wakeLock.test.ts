import { expect, it, vi } from 'vitest';
import { keepScreenAwake } from './wakeLock';

function setup(request?: () => Promise<WakeLockSentinel>) {
  const events = new EventTarget();
  const doc = Object.assign(events, { visibilityState: 'visible' }) as unknown as Document;
  const nav = (request ? { wakeLock: { request } } : {}) as Navigator;
  return {
    doc,
    nav,
    hide: () => {
      Object.assign(doc, { visibilityState: 'hidden' });
      doc.dispatchEvent(new Event('visibilitychange'));
    },
    show: () => {
      Object.assign(doc, { visibilityState: 'visible' });
      doc.dispatchEvent(new Event('visibilitychange'));
    },
  };
}
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
it('AC5: releases on exit and reacquires on returning to the page', async () => {
  const release = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockResolvedValue({ release, released: false });
  const { doc, nav, hide, show } = setup(request);
  const stop = keepScreenAwake(doc, nav);
  await flush();
  hide();
  expect(release).toHaveBeenCalledTimes(1);
  show();
  await flush();
  expect(request).toHaveBeenCalledTimes(2);
  stop();
  expect(release).toHaveBeenCalledTimes(2);
  show();
  expect(request).toHaveBeenCalledTimes(2);
});
it('AC5: releases a lock that resolves after the dialog closes', async () => {
  let resolve!: (lock: WakeLockSentinel) => void;
  const request = vi.fn(
    () =>
      new Promise<WakeLockSentinel>((done) => {
        resolve = done;
      }),
  );
  const release = vi.fn().mockResolvedValue(undefined);
  const { doc, nav } = setup(request);
  const stop = keepScreenAwake(doc, nav);
  stop();
  resolve({ release } as unknown as WakeLockSentinel);
  await flush();
  expect(release).toHaveBeenCalledOnce();
});
it('AC5: tolerates unsupported and denied requests', async () => {
  for (const request of [undefined, vi.fn().mockRejectedValue(new Error('denied'))]) {
    const { doc, nav } = setup(request);
    const stop = keepScreenAwake(doc, nav);
    await flush();
    expect(stop).not.toThrow();
  }
});
