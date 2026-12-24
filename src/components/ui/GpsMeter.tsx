'use client';

import { useT } from '@/i18n';
import { gpsLevel, type GpsLevel } from '@/lib/hooks';

const LOOK: Record<GpsLevel, { bars: number; bar: string; text: string }> = {
  weak: { bars: 1, bar: 'bg-warning', text: 'text-warning' },
  good: { bars: 2, bar: 'bg-primary', text: 'text-primary' },
  great: { bars: 3, bar: 'bg-success', text: 'text-success' },
};

/** GPS accuracy as bars plus a word, so it never depends on colour alone. */
export function GpsMeter({ accuracy, detail = false }: { accuracy: number; detail?: boolean }) {
  const { t } = useT();
  const level = gpsLevel(accuracy);
  const l = LOOK[level];
  return (
    <span className={`flex items-center gap-2 font-semibold ${l.text}`}>
      <span aria-hidden dir="ltr" className="flex items-end gap-[3px]">
        {[6, 10, 14].map((h, i) => <span key={h} style={{ height: h }} className={`w-1 rounded-full ${i < l.bars ? l.bar : 'bg-white/25'}`} />)}
      </span>
      <span>GPS {t(`gpsLevel_${level}`)}{detail && <span className="font-medium text-secondary"> · {t('gpsAbout', { n: accuracy })}</span>}</span>
    </span>
  );
}
