type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  mozFullScreenEnabled?: boolean;
  msFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

export function isNativeFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
  );
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  if (typeof doc.fullscreenEnabled === 'boolean') return doc.fullscreenEnabled;
  if (typeof doc.webkitFullscreenEnabled === 'boolean') return doc.webkitFullscreenEnabled;
  if (typeof doc.mozFullScreenEnabled === 'boolean') return doc.mozFullScreenEnabled;
  if (typeof doc.msFullscreenEnabled === 'boolean') return doc.msFullscreenEnabled;
  return Boolean(
    (document.documentElement as FullscreenElement)?.requestFullscreen ||
      (document.documentElement as FullscreenElement)?.webkitRequestFullscreen
  );
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
  );
}

function waitForNativeFullscreen(timeoutMs = 140): Promise<boolean> {
  if (isNativeFullscreen()) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };
    const onChange = () => {
      if (isNativeFullscreen()) finish(true);
    };
    const events = ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'] as const;
    const cleanup = () => {
      events.forEach((ev) => document.removeEventListener(ev, onChange));
      window.clearTimeout(timer);
    };
    events.forEach((ev) => document.addEventListener(ev, onChange));
    const timer = window.setTimeout(() => finish(isNativeFullscreen()), timeoutMs);
  });
}

export async function enterFullscreen(preferredEl?: HTMLElement | null): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (isNativeFullscreen()) {
    tryLockLandscape();
    return true;
  }
  if (!isFullscreenSupported()) {
    return false;
  }

  const el = (preferredEl || document.documentElement || document.body) as FullscreenElement | null;
  if (!el) return false;

  try {
    if (typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } catch (err) {
        // Only retry without options if the browser rejected the options signature
        if (err instanceof TypeError) {
          await el.requestFullscreen();
        } else {
          return false;
        }
      }
      const active = await waitForNativeFullscreen(140);
      if (active) tryLockLandscape();
      return active;
    }

    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      const active = await waitForNativeFullscreen(160);
      if (active) tryLockLandscape();
      return active;
    }

    if (typeof el.mozRequestFullScreen === 'function') {
      await el.mozRequestFullScreen();
      const active = await waitForNativeFullscreen(160);
      if (active) tryLockLandscape();
      return active;
    }

    if (typeof el.msRequestFullscreen === 'function') {
      await el.msRequestFullscreen();
      const active = await waitForNativeFullscreen(160);
      if (active) tryLockLandscape();
      return active;
    }
  } catch {
    return false;
  }

  return isNativeFullscreen();
}

export async function exitFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return true;
  if (!isNativeFullscreen()) return true;
  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    } else if (typeof doc.mozCancelFullScreen === 'function') {
      await doc.mozCancelFullScreen();
    } else if (typeof doc.msExitFullscreen === 'function') {
      await doc.msExitFullscreen();
    }
  } catch {
    // ignore exit failure
  }
  return !isNativeFullscreen();
}

export function tryLockLandscape(): void {
  try {
    const orient = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
    if (orient?.lock) {
      void orient.lock('landscape').catch(() => {});
    }
  } catch {
    // Orientation lock not supported on this device/browser
  }
}

export function subscribeFullscreenChange(onChange: (active: boolean) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const handler = () => onChange(isNativeFullscreen());
  const events = ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'] as const;
  events.forEach((ev) => document.addEventListener(ev, handler));
  return () => {
    events.forEach((ev) => document.removeEventListener(ev, handler));
  };
}
