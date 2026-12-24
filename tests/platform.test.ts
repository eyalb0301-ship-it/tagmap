import { describe, expect, it } from 'vitest';
import { detect } from '@/lib/platform';

const I = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const A = 'Mozilla/5.0 (Linux; Android 15; Pixel 9';
const M = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const d = (ua: string, touch = 5, installed = false) => {
  const x = detect(ua, touch, installed);
  return [x.platform, x.browser, x.inApp, x.webkit];
};

describe('device detection', () => {
  it('knows the real browsers', () => {
    expect(d(`${I} Version/18.5 Mobile/15E148 Safari/604.1`)).toEqual(['ios', 'Safari', false, true]);
    expect(d(`${I} CriOS/138.0 Mobile/15E148 Safari/604.1`)).toEqual(['iosOther', 'Chrome', false, true]);
    expect(d(`${I} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`)).toEqual(['iosOther', 'Firefox', false, true]);
    expect(d(`${A}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36`)).toEqual(['android', 'Chrome', false, false]);
    expect(d(M, 0)).toEqual(['desktop', 'Chrome', false, true]);
    expect(d(M, 5)).toEqual(['ios', 'Safari', false, true]);
    expect(d('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0', 0)).toEqual(['desktop', 'Chrome', false, false]);
  });
  it('spots pages opened inside another app', () => {
    for (const ua of [
      `${I} Mobile/15E148`,
      `${I} Mobile/22F76 [FBAN/FBIOS;FBAV/520.0;FBBV/1]`,
      `${I} Mobile/22F76 Instagram 390.0 (iPhone17,1)`,
      `${A}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36`,
      `${A}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Mobile Safari/537.36 WhatsApp/2.25`,
    ]) expect(detect(ua, 5, false).inApp, ua).toBe(true);
  });
  it('does not mistake the home screen app for one', () => {
    expect(detect(`${I} Mobile/15E148`, 5, true).inApp).toBe(false);
  });
});
