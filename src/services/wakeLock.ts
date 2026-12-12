/**
 * Requests a Screen Wake Lock while long-running AI analysis or 4K video rendering
 * is active, helping prevent the laptop from sleeping mid-process.
 */
export async function acquireWakeLock(): Promise<(() => void)> {
  let sentinel: WakeLockSentinel | null = null;
  let released = false;

  const requestLock = async () => {
    if (released || !('wakeLock' in navigator)) return;
    try {
      sentinel = await navigator.wakeLock.request('screen');
    } catch {
      // Ignore if browser/OS denies wake lock
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && !released) {
      void requestLock();
    }
  };

  await requestLock();
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    released = true;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (sentinel) {
      sentinel.release().catch(() => {});
      sentinel = null;
    }
  };
}
