/** Best effort: unsupported browsers, permissions and low battery must not block presentation. */
export function keepScreenAwake(doc: Document, nav: Navigator) {
  let stopped = false;
  let pending = false;
  let lock: WakeLockSentinel | undefined;
  const release = (held: WakeLockSentinel) => {
    void held.release().catch(() => {});
  };
  const request = async () => {
    if (
      stopped ||
      pending ||
      (lock && !lock.released) ||
      doc.visibilityState !== 'visible' ||
      !nav.wakeLock
    )
      return;
    pending = true;
    try {
      const acquired = await nav.wakeLock.request('screen');
      if (stopped || doc.visibilityState !== 'visible') release(acquired);
      else lock = acquired;
    } catch {
      // Presentation remains available when keeping the screen awake is denied.
    } finally {
      pending = false;
    }
  };
  const visibility = () => {
    if (doc.visibilityState === 'visible') void request();
    else if (lock) {
      release(lock);
      lock = undefined;
    }
  };
  doc.addEventListener('visibilitychange', visibility);
  void request();
  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', visibility);
    if (lock) release(lock);
  };
}
