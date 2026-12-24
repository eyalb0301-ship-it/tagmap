'use client';

import { Map as MapIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { configIssue, DEFAULT_CENTER, GANEI_TAL, LIMITS, type GameConfig, type PlayerView, type Role } from '@/engine';
import { formatDistance, useT } from '@/i18n';
import { api, ApiFailure } from '@/lib/api';
import { locateOnce } from '@/lib/hooks';
import { useLocationAccess } from '@/store/location';
import { resetNewGame, restoreNewGame, useNewGame } from '@/store/newGame';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import { AreaEditor, AreaPreview } from '../lobby/AreaMap';
import { PlayRows, Presets, TimeRows } from '../lobby/Rules';
import { Button } from '../ui/Button';
import { Group, minutesText, Row, RowButton, RowSlider, Segmented } from '../ui/controls';
import { Screen } from '../ui/Screen';
import { Gate } from './Gate';

/** Settings first, then the personal steps (nickname, age, safety, location), then the game is created with those settings. */
export function CreateScreen() {
  const router = useRouter();
  const stage = useNewGame((s) => s.stage);
  const setStage = (x: 'setup' | 'gate') => useNewGame.setState({ stage: x });
  useEffect(() => {
    restoreNewGame();
    return () => useNewGame.setState({ stage: 'setup' });
  }, []);
  const [lost, setLost] = useState(false);
  if (stage !== 'gate') return <Setup lost={lost} onNext={() => { setLost(false); setStage('gate'); }} />;
  return (
    <Gate
      back={() => setStage('setup')}
      onReady={async () => {
        const { config, around, role } = useNewGame.getState();
        let chosen = config;
        if (around) {
          const { access, problem } = useLocationAccess.getState();
          const center = access === 'granted' && !problem ? await locateOnce().catch(() => undefined) : undefined;
          if (!center) {
            // Never a game somewhere the host did not choose.
            setLost(true);
            setStage('setup');
            throw new ApiFailure('no_center', 0);
          }
          chosen = { ...config, center, outline: undefined, zones: [] };
        }
        const v = await api<PlayerView>('POST', '/api/lobbies', { safetyAck: true, config: chosen, role });
        useSession.getState().set({ lastLobby: v.id });
        resetNewGame();
        router.replace(`/play/${v.id}`);
      }}
    />
  );
}

type Place = 'village' | 'around' | 'map';

function Setup({ lost, onNext }: { lost: boolean; onNext: () => void }) {
  const { t } = useT();
  const { config: c, around, role, stage } = useNewGame();
  const editing = stage === 'area';
  const setEditing = (on: boolean) => useNewGame.setState({ stage: on ? 'area' : 'setup' });
  const set = useNewGame.setState;
  const patch = (p: Partial<GameConfig>) => set({ config: { ...c, ...p, presetName: 'custom' } });
  if (editing) return <AreaEditor config={c} onCancel={() => setEditing(false)} onDone={(config) => { set({ config, around: false }); setEditing(false); }} />;

  const place: Place = around ? 'around' : c.outline ? 'village' : 'map';
  const choose = (x: Place) => {
    if (x === 'map') return setEditing(true);
    if (x === 'around') return set({ around: true, config: { ...c, radiusM: place === 'village' ? 400 : c.radiusM } });
    set({ around: false, config: { ...c, center: DEFAULT_CENTER, ...GANEI_TAL } });
  };
  const next = () => {
    const issue = configIssue(c);
    if (!issue) return onNext();
    if (issue === 'shrink_late') document.getElementById('shrink-late')?.focus();
    else toast(t('err_invalid'), 'bad');
  };
  return (
    <Screen title={t('createNew')} wide>
      <p className="-mt-3 px-1 text-secondary">{t('createBody')}</p>
      <Presets config={c} apply={(p) => set({ config: { ...c, ...p }, around: around && !p.center })} />
      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
        <div className="grid grid-cols-1 gap-6">
          <Group title={t('timeTitle')}><TimeRows config={c} patch={patch} /></Group>
          <Group title={t('area')}>
            <div className="p-3">
              <Segmented<Place> label={t('area')} value={place} onChange={choose} options={[{ value: 'village', label: t('demoPark') }, { value: 'around', label: t('demoHere') }, { value: 'map', label: t('placeMap') }]} />
            </div>
            {around ? (
              <>
                <Row title={t('aroundTitle')} hint={t('aroundHint')} />
                {lost && <p role="alert" className="px-4 py-3 font-medium text-[#ff8076]">{t('err_no_center')}</p>}
                <RowSlider title={t('radius')} value={c.radiusM} min={LIMITS.radiusM[0]} max={1500} step={20} format={(m) => formatDistance(t, m)} onChange={(radiusM) => patch({ radiusM })} />
              </>
            ) : (
              <>
                <AreaPreview config={c} />
                <RowButton icon={<MapIcon size={18} aria-hidden />} title={t('editArea')} hint={`${c.outline ? t('wholeVillage') : `${t('radius')} ${formatDistance(t, c.radiusM)}`} · ${t('zones')}: ${c.zones.length || t('none')}`} onClick={() => setEditing(true)} />
              </>
            )}
          </Group>
        </div>
        <div className="grid grid-cols-1 gap-6">
          <section>
            <h2 className="mb-2 flex min-h-6 items-end px-4 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('myRole')}</h2>
            <Segmented<Role> label={t('myRole')} value={role} onChange={(r) => set({ role: r })} options={[{ value: 'hider', label: t('hider'), tone: 'hider' }, { value: 'seeker', label: t('seeker'), tone: 'seeker' }]} />
            <p className="mt-2 px-4 text-[0.875rem] text-secondary">{t('myRoleHint')}</p>
          </section>
          <Group title={t('rules')} note={t('whoSees')}><PlayRows config={c} patch={patch} /></Group>
        </div>
      </div>
      <div className="next-bar sticky bottom-[var(--nav-h,0px)] short:static z-10 -mx-4 mt-auto grid gap-2 bg-linear-to-t from-canvas from-75% to-transparent px-4 pt-7 pb-3">
        <Button look="primary" size="lg" className="w-full md:mx-auto md:max-w-md" onClick={next}>{t('createNext', { n: minutesText(t, c.durationS) })}</Button>
      </div>
    </Screen>
  );
}
