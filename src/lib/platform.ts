export type Platform = 'ios' | 'iosChrome' | 'android' | 'desktop';

export function platform(): Platform {
  const ua = navigator.userAgent;
  // iPads introduce themselves as Macs, but Macs have no touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return /CriOS/.test(ua) ? 'iosChrome' : 'ios';
  return /Android/.test(ua) ? 'android' : 'desktop';
}
