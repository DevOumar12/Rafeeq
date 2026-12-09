/**
 * Hardware Interfaces (SRS Section 9.2)
 * - Vibration API (FR-IN-01)
 * - Screen Wake Lock API (keeps screen awake during Adhkar / Quran reading)
 */

export function triggerHaptic(pattern: number | number[] = 15): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on unsupported browsers (e.g. iOS Safari)
  }
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

let activeSentinel: WakeLockSentinelLike | null = null;

export async function requestWakeLock(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return false;
    activeSentinel = await nav.wakeLock.request('screen');
    return true;
  } catch {
    return false;
  }
}

export async function releaseWakeLock(): Promise<void> {
  try {
    if (activeSentinel && !activeSentinel.released) {
      await activeSentinel.release();
    }
  } catch {
    // ignore
  } finally {
    activeSentinel = null;
  }
}
