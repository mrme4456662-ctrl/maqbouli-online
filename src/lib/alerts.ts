const ALERTS_PREF_KEY = 'mqb_alerts_pref_v1';

export interface AlertPrefs {
  sound: boolean;
  vibrate: boolean;
  push: boolean;
}

export function getAlertPrefs(): AlertPrefs {
  try {
    const raw = window.localStorage.getItem(ALERTS_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AlertPrefs>;
      return {
        sound: parsed.sound !== false,
        vibrate: parsed.vibrate !== false,
        push: parsed.push === true,
      };
    }
  } catch {
    // ignore
  }
  return { sound: true, vibrate: true, push: false };
}

export function saveAlertPrefs(prefs: AlertPrefs): void {
  try {
    window.localStorage.setItem(ALERTS_PREF_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export async function requestSystemNotificationPermission(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return false;
    }
    if (Notification.permission === 'granted') return true;
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

export function playNotificationChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Audio playback blocked or unavailable
  }
}

export function triggerDeviceNotification(title: string, body: string): void {
  const prefs = getAlertPrefs();
  if (prefs.sound) {
    playNotificationChime();
  }
  if (prefs.vibrate) {
    try {
      if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
    } catch {
      // ignore
    }
  }
  if (prefs.push) {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(title, {
          body,
          icon: './icons/app-icon-192.png',
        });
      }
    } catch {
      // ignore on WebView without Notification constructor
    }
  }
}
