export type Platform = 'ios' | 'iosOther' | 'android' | 'desktop';

export interface Device {
  platform: Platform;
  /** The browser's own name where the device settings list it by name. */
  browser: string;
  /** Opened inside another app (WhatsApp, Instagram, Facebook…), which often cannot ask for location. */
  inApp: boolean;
  /** Runs from the home screen, so there is no address bar to point at. */
  installed: boolean;
  /** WebKit keeps reporting "not asked yet" after a refusal, so its answer cannot be trusted. */
  webkit: boolean;
}

const APPS = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|musical_ly|BytedanceWebview|TikTok|Snapchat|Twitter|LinkedInApp|MicroMessenger|Telegram|\bLine\//i;

export function detect(ua: string, touchPoints: number, installed: boolean): Device {
  // iPads introduce themselves as Macs, but Macs have no touch screen.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && touchPoints > 1);
  const android = !ios && /Android/.test(ua);
  const other = ios && (/CriOS/.test(ua) ? 'Chrome' : /FxiOS/.test(ua) ? 'Firefox' : /EdgiOS/.test(ua) ? 'Edge' : '');
  return {
    platform: ios ? (other ? 'iosOther' : 'ios') : android ? 'android' : 'desktop',
    browser: other || (ios ? 'Safari' : 'Chrome'),
    // Real iPhone browsers all say "Safari/"; a page embedded in an app does not. Android marks those with "wv".
    inApp: !installed && (APPS.test(ua) || (android && /; wv\)/.test(ua)) || (ios && !/Safari\//.test(ua))),
    installed,
    webkit: ios || (/Safari\//.test(ua) && !/Chrome|Chromium|Android/.test(ua)),
  };
}

export const device = (): Device =>
  detect(navigator.userAgent, navigator.maxTouchPoints, matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

export const platform = (): Platform => device().platform;
