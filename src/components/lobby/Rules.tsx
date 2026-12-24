'use client';

import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { configIssue, LIMITS, PRESETS, type GameConfig, type PresetId } from '@/engine';
import { errorKey, useT } from '@/i18n';
import { api, hasSession } from '@/lib/api';
import type { HostPreset } from '@/lib/contracts';
import { toast } from '@/store/toasts';
import { Button } from '../ui/Button';
import { minutesText, RowDuration, RowSlider, RowSwitch } from '../ui/controls';
import { Sheet } from '../ui/Sheet';

interface Rows {
  config: GameConfig;
  patch: (p: Partial<GameConfig>) => void;
  disabled?: boolean;
}

/** The two clocks of a round, apart from each other: first everyone spreads out, then the game itself runs. */
export function TimeRows({ config: c, patch, disabled }: Rows) {
  const { t } = useT();
  const half = (s: number) => (s % 60 ? `${Math.floor(s / 60)}:30` : t('minutes', { n: s / 60 }));
  return (
    <>
      <RowDuration seconds={c.durationS} hint={t('durationHint')} onChange={disabled ? undefined : (durationS) => patch({ durationS })} />
      <RowSlider disabled={disabled} title={t('headStart')} hint={t('headStartHint')} value={c.headStartS} min={LIMITS.headStartS[0]} max={LIMITS.headStartS[1]} step={30} format={half} onChange={(headStartS) => patch({ headStartS })} />
      <div className="px-4 py-3.5">
        <div aria-hidden className="flex h-2.5 gap-1">
          <span className="rounded-full bg-warning" style={{ flex: c.headStartS }} />
          <span className="rounded-full bg-hider" style={{ flex: c.durationS }} />
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-[0.9375rem] text-secondary">
          <span className="flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-full bg-warning" />{t('timeSpread', { n: half(c.headStartS) })}</span>
          <span className="flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-full bg-hider" />{t('timeGame', { n: minutesText(t, c.durationS) })}</span>
        </p>
      </div>
    </>
  );
}

export function PlayRows({ config: c, patch, disabled, minPlayers = 1 }: Rows & { minPlayers?: number }) {
  const { t } = useT();
  const late = !disabled && configIssue(c) === 'shrink_late';
  return (
    <>
      <RowSlider disabled={disabled} title={t('freezeRange')} hint={t('freezeRangeHint')} value={c.freezeRangeM} min={LIMITS.freezeRangeM[0]} max={LIMITS.freezeRangeM[1]} step={5} format={(m) => t('meters', { n: m })} onChange={(freezeRangeM) => patch({ freezeRangeM })} />
      <RowSwitch disabled={disabled} title={t('missions')} hint={t('missionsHint')} checked={c.missionsEnabled} onChange={(missionsEnabled) => patch({ missionsEnabled })} />
      <RowSwitch disabled={disabled} title={t('powerups')} hint={t('powerupsHint')} checked={c.powerupsEnabled} onChange={(powerupsEnabled) => patch({ powerupsEnabled })} />
      <RowSwitch disabled={disabled} title={t('shrinking')} hint={t('shrinkingHint')} checked={c.shrinkingEnabled} onChange={(shrinkingEnabled) => patch({ shrinkingEnabled })} />
      {c.shrinkingEnabled && (
        <div>
          <RowSlider disabled={disabled} title={t('shrinkEvery')} invalid={late ? 'shrink-late' : undefined} value={c.shrinkIntervalS / 60} min={1} max={15} step={1} format={(m) => t('minutes', { n: m })} onChange={(m) => patch({ shrinkIntervalS: m * 60 })} />
          {late && <p id="shrink-late" role="alert" tabIndex={-1} className="px-4 pb-3 text-[0.9375rem] font-medium text-[#ff8076]">{t('shrinkLate', { n: minutesText(t, c.durationS) })}</p>}
        </div>
      )}
      <RowSlider disabled={disabled} title={t('maxPlayers')} value={c.maxPlayers} min={Math.max(LIMITS.maxPlayers[0], minPlayers)} max={LIMITS.maxPlayers[1]} step={1} format={String} onChange={(maxPlayers) => patch({ maxPlayers })} />
    </>
  );
}

export const RuleRows = (p: Rows & { minPlayers?: number }) => <><TimeRows {...p} /><PlayRows {...p} /></>;

/** Ready-made rules, plus the ones this host saved. */
export function Presets({ config, apply }: { config: GameConfig; apply: (p: Partial<GameConfig>) => void }) {
  const { t } = useT();
  const [mine, setMine] = useState<HostPreset[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  // Without an account there is nothing saved, and looking at settings must not open one.
  const [account, setAccount] = useState(false);
  useEffect(() => void hasSession().then((ok) => {
    setAccount(ok);
    if (ok) void api<HostPreset[]>('GET', '/api/presets').then(setMine, () => {});
  }), []);
  const chip = (on: boolean) => `min-h-12 rounded-full px-5 font-semibold whitespace-nowrap ${on ? 'bg-primary text-ink' : 'bg-control'}`;
  const save = async () => {
    try {
      const p = await api<HostPreset>('POST', '/api/presets', { name: name.trim(), config });
      setMine((m) => [...m.filter((x) => x.name !== p.name), p]);
      setNaming(false);
      setName('');
      toast(t('presetSaved'), 'good');
    } catch (e) {
      toast(t(errorKey((e as { code: string }).code)), 'bad');
    }
  };
  return (
    <section>
      <h2 className="mb-2 px-4 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('presets')}</h2>
      <div className="scroll-quiet -mx-4 flex gap-2 overflow-x-auto px-4">
        {(Object.keys(PRESETS) as PresetId[]).map((id) => (
          <button key={id} type="button" aria-pressed={config.presetName === id} onClick={() => apply({ ...PRESETS[id], ...(config.outline ? { radiusM: config.radiusM } : {}), presetName: id })} className={chip(config.presetName === id)}>{t(`preset_${id}`)}</button>
        ))}
        {mine.map((p) => (
          <span key={p.id} className="flex">
            {/* A saved preset brings back the rules and the place. */}
            <button type="button" aria-pressed={config.presetName === p.name} onClick={() => apply({ outline: undefined, ...p.config, presetName: p.name })} className={`${chip(config.presetName === p.name)} rounded-e-none pe-2`}>{p.name}</button>
            <button
              type="button" aria-label={t('presetDelete', { name: p.name })}
              onClick={() => void api('DELETE', `/api/presets?id=${p.id}`).then(() => setMine((m) => m.filter((x) => x.id !== p.id)), () => {})}
              className={`${chip(config.presetName === p.name)} rounded-s-none ps-2 pe-4`}
            >
              <Trash2 size={16} />
            </button>
          </span>
        ))}
        {account && <button type="button" onClick={() => setNaming(true)} className="min-h-12 rounded-full border border-hairline px-5 font-semibold whitespace-nowrap text-hider">{t('presetSave')}</button>}
      </div>
      <Sheet open={naming} onClose={() => setNaming(false)} title={t('presetSave')}>
        <form className="grid gap-3 py-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void save(); }}>
          <label htmlFor="preset" className="font-medium">{t('presetName')}</label>
          <input id="preset" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="min-h-13 rounded-2xl border border-hairline bg-control px-4 text-[1.0625rem]" />
          <Button type="submit" look="primary" size="lg" disabled={!name.trim()}>{t('save')}</Button>
        </form>
      </Sheet>
    </section>
  );
}
