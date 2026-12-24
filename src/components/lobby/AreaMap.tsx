'use client';

import { Check, LocateFixed, Trash2 } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { DEFAULT_CENTER, GANEI_TAL, LIMITS, uuid, zoneCircle, type GameConfig, type LatLng } from '@/engine';
import { useT } from '@/i18n';
import { locateOnce } from '@/lib/hooks';
import { canAsk, ensureLocation, useLocationAccess } from '@/store/location';
import { toast } from '@/store/toasts';
import { MapCredit, useMap } from '../game/GameMap';
import { Button, IconButton } from '../ui/Button';
import { Segmented } from '../ui/controls';
import { LocationPrompt } from '../ui/LocationPrompt';

/** Still picture of the area, for the lobby card. */
export function AreaPreview({ config }: { config: GameConfig }) {
  const { el, ctl } = useMap(config.center, 14);
  useEffect(() => {
    if (!ctl) return;
    ctl.setArea({ config, radiusM: config.radiusM });
    ctl.fit(config, config.radiusM, 14, false);
  }, [ctl, config]);
  return (
    <div className="relative h-44">
      <div ref={el} aria-hidden inert className="absolute inset-0 size-full bg-[#12151a] [&_canvas]:pointer-events-none" />
      <MapCredit className="absolute start-3 bottom-2" />
    </div>
  );
}

type Tool = 'center' | 'circle' | 'poly';

export function AreaEditor({ config, link, onDone, onCancel }: { config: GameConfig; link?: string; onDone: (c: GameConfig) => void; onCancel: () => void }) {
  const { t } = useT();
  const { el, ctl } = useMap(config.center, 14);
  const [draft, setDraft] = useState(config);
  const [tool, setTool] = useState<Tool>('center');
  const [zoneR, setZoneR] = useState(25);
  const [corners, setCorners] = useState<LatLng[]>([]);
  const patch = (p: Partial<GameConfig>) => setDraft((d) => ({ ...d, ...p }));
  const nextLabel = () => t('zoneDefault', { n: draft.zones.length + 1 });
  const full = draft.zones.length >= 12;

  useEffect(() => {
    ctl?.fit(config, config.radiusM, { top: 150, bottom: 300, left: 24, right: 24 }, false);
    // Frame the area once, when the map appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl]);
  useEffect(() => ctl?.setArea({ config: draft, radiusM: draft.radiusM }), [ctl, draft]);
  useEffect(() => ctl?.setDraft(corners), [ctl, corners]);
  useEffect(() => {
    ctl?.setMarkers([
      { id: 'c', ...draft.center, kind: 'goal' },
      ...draft.zones.map((z) => ({ id: z.id, ...zoneCircle(z).center, kind: 'goal' as const, label: z.label })),
      ...corners.map((p, i) => ({ id: `p${i}`, ...p, kind: 'goal' as const })),
    ]);
  }, [ctl, draft, corners]);
  useEffect(() => {
    if (!ctl) return;
    ctl.onTap = (p) => {
      if (tool === 'center') patch({ center: p, outline: undefined });
      else if (tool === 'circle' && !full) patch({ zones: [...draft.zones, { id: uuid(), label: nextLabel(), kind: 'circle', center: p, radiusM: zoneR }] });
      else if (tool === 'poly' && !full) setCorners((c) => (c.length < 40 ? [...c, p] : c));
    };
  });

  /** Explained first. The browser's own question says nothing about why. */
  const toMe = async () => {
    await ensureLocation();
    if (canAsk() && useLocationAccess.getState().access !== 'granted') return;
    try {
      const center = await locateOnce();
      patch({ center, outline: undefined });
      ctl?.fit({ center, radiusM: draft.radiusM }, draft.radiusM, { top: 150, bottom: 300, left: 24, right: 24 });
    } catch (e) {
      toast(t((e as { code?: number }).code === 1 ? 'gps_denied' : 'areaHere'), 'bad');
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-canvas">
      <div ref={el} role="application" aria-label={t('area')} className="absolute inset-0 size-full" />
      <div className="pointer-events-none absolute inset-x-0 top-0 grid justify-items-center gap-2 px-safe pt-safe">
        <div className="glass-strong pointer-events-auto w-full max-w-md rounded-full p-1">
          <Segmented<Tool>
            label={t('editArea')} value={tool} onChange={(x) => { setTool(x); setCorners([]); }} className="bg-transparent p-0"
            options={[{ value: 'center', label: t('toolCenter') }, { value: 'circle', label: t('toolCircle') }, { value: 'poly', label: t('toolPoly') }]}
          />
        </div>
        <p role="status" className="glass max-w-md rounded-2xl px-4 py-2 text-center text-[0.9375rem] font-medium">{t(tool === 'center' ? 'areaCenterHint' : tool === 'circle' ? 'areaCircleHint' : 'areaPolyHint')}</p>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex w-full max-w-md items-end justify-between">
          <MapCredit className="pointer-events-auto" />
          <IconButton
            label={t('myLocation')} className="pointer-events-auto"
            onClick={() => void toMe()}
          >
            <LocateFixed size={21} />
          </IconButton>
        </div>
        <section className="glass pointer-events-auto w-full max-w-md rounded-[1.75rem] p-4">
          {tool === 'center' && <Slide label={t('radius')} value={draft.radiusM} min={LIMITS.radiusM[0]} max={1500} step={20} onChange={(radiusM) => patch({ radiusM, outline: undefined })} />}
          {tool === 'center' && (
            <Button
              className="mt-3 w-full" aria-pressed={!!draft.outline}
              onClick={() => { patch({ center: DEFAULT_CENTER, ...GANEI_TAL }); ctl?.fit({ center: DEFAULT_CENTER, ...GANEI_TAL }, GANEI_TAL.radiusM, { top: 150, bottom: 300, left: 24, right: 24 }); }}
            >
              {draft.outline && <Check size={18} aria-hidden />}{t('wholeVillage')}
            </Button>
          )}
          {tool === 'circle' && <Slide label={t('zoneRadius')} value={zoneR} min={5} max={150} step={5} onChange={setZoneR} />}
          {tool === 'poly' && (
            <Button
              look="seeker" className="w-full" disabled={corners.length < 3}
              onClick={() => { patch({ zones: [...draft.zones, { id: uuid(), label: nextLabel(), kind: 'polygon', points: corners }] }); setCorners([]); }}
            >
              {t('closeShape')}
            </Button>
          )}
          {tool !== 'center' && (
            <ul className="scroll-quiet mt-3 grid max-h-32 gap-2 overflow-y-auto">
              {draft.zones.length === 0 && <li className="px-1 text-[0.9375rem] text-secondary">{t('zoneNone')}</li>}
              {draft.zones.map((z) => (
                <li key={z.id} className="flex items-center gap-1 rounded-2xl bg-control ps-4">
                  <input
                    aria-label={t('zoneName')} value={z.label} maxLength={40} className="min-h-11 min-w-0 flex-1 bg-transparent"
                    onChange={(e) => patch({ zones: draft.zones.map((x) => (x.id === z.id ? { ...x, label: e.target.value } : x)) })}
                  />
                  <button type="button" aria-label={t('removeZone', { name: z.label })} onClick={() => patch({ zones: draft.zones.filter((x) => x.id !== z.id) })} className="grid size-11 place-items-center text-secondary"><Trash2 size={18} /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Button onClick={onCancel}>{t('cancel')}</Button>
            <Button look="primary" onClick={() => onDone(draft)}>{t('save')}</Button>
          </div>
        </section>
      </div>
      <LocationPrompt link={link} />
    </div>
  );
}

function Slide({ label, value, onChange, ...r }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void }) {
  const { t } = useT();
  return (
    <label className="block px-1 font-medium">
      <span className="flex justify-between">{label}<output className="num text-secondary">{t('meters', { n: value })}</output></span>
      <input type="range" style={{ '--p': (value - r.min) / (r.max - r.min) } as CSSProperties} {...r} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
