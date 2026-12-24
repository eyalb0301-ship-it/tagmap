'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { useT } from '@/i18n';
import { locateOnce, useFinePointer } from '@/lib/hooks';
import { DEFAULT_DEMO, DEMO_SIZE, type DemoOptions } from '@/sim/DemoGame';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import { GameScreen } from '../game/GameScreen';
import { Button } from '../ui/Button';
import { Group, RowSlider, RowSwitch, Segmented } from '../ui/controls';
import { Screen } from '../ui/Screen';
import { useDemo } from './useDemo';

export function DemoScreen() {
  const [opts, setOpts] = useState<DemoOptions>(DEFAULT_DEMO);
  const [playing, setPlaying] = useState(false);
  const setup = useCallback(() => setPlaying(false), []);
  if (playing) return <Playing opts={opts} onSetup={setup} />;
  return <Setup opts={opts} set={setOpts} onStart={() => setPlaying(true)} />;
}

function Playing({ opts, onSetup }: { opts: DemoOptions; onSetup: () => void }) {
  const router = useRouter();
  const leave = useCallback(() => router.push('/'), [router]);
  return <GameScreen src={useDemo(opts, onSetup, leave)} />;
}

function Setup({ opts, set, onStart }: { opts: DemoOptions; set: (o: DemoOptions) => void; onStart: () => void }) {
  const { t } = useT();
  const nickname = useSession((s) => s.nickname);
  const mouse = useFinePointer();
  const [here, setHere] = useState(!!opts.center);
  const [locating, setLocating] = useState(false);
  const patch = (p: Partial<DemoOptions>) => set({ ...opts, ...p });
  return (
    <Screen title={t('demoTitle')}>
      <p className="-mt-3 px-1 text-secondary">{t('demoIntro')}</p>
      <section className="grid gap-2">
        <h2 className="px-4 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('demoRole')}</h2>
        <Segmented
          label={t('demoRole')} value={opts.role} onChange={(role) => patch({ role })}
          options={[{ value: 'hider', label: t('hider'), tone: 'hider' }, { value: 'seeker', label: t('seeker'), tone: 'seeker' }, { value: 'spectator', label: t('spectate') }]}
        />
        <p className="px-4 text-[0.9375rem] text-secondary">{t(opts.role === 'hider' ? 'roleHiderHint' : opts.role === 'seeker' ? 'roleSeekerHint' : 'roleSpectateHint')}</p>
      </section>
      <Group>
        <RowSlider title={t('hiders')} value={opts.hiders} min={1} max={8} step={1} format={String} onChange={(hiders) => patch({ hiders })} />
        <RowSlider title={t('seekers')} value={opts.seekers} min={1} max={4} step={1} format={String} onChange={(seekers) => patch({ seekers })} />
        <RowSlider title={t('duration')} value={opts.durationS / 60} min={2} max={15} step={1} format={(n) => t('minutes', { n })} onChange={(m) => patch({ durationS: m * 60 })} />
      </Group>
      <Group>
        <RowSwitch title={t('missions')} checked={opts.missions} onChange={(missions) => patch({ missions })} />
        <RowSwitch title={t('powerups')} checked={opts.powerups} onChange={(powerups) => patch({ powerups })} />
        <RowSwitch title={t('shrinking')} checked={opts.shrinking} onChange={(shrinking) => patch({ shrinking })} />
      </Group>
      <section className="grid gap-2">
        <h2 className="px-4 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('demoWhere')}</h2>
        <Segmented
          label={t('demoWhere')} value={here ? 'here' : 'park'}
          options={[{ value: 'park', label: t('demoPark') }, { value: 'here', label: locating ? t('loading') : t('demoHere') }]}
          onChange={async (x) => {
            if (x === 'park') {
              setHere(false);
              return patch({ center: undefined, ...DEMO_SIZE.village });
            }
            setLocating(true);
            try {
              patch({ center: await locateOnce(), ...DEMO_SIZE.circle });
              setHere(true);
            } catch (e) {
              toast(t((e as { code?: number }).code === 1 ? 'gps_denied' : 'gps_unavailable'), 'bad');
            }
            setLocating(false);
          }}
        />
      </section>
      <p className="px-4 text-[0.9375rem] text-secondary">{t(mouse ? 'controlsDesktop' : 'controlsTouch')}</p>
      <div className="sticky bottom-0 z-10 -mx-4 mt-auto grid bg-linear-to-t from-canvas from-60% to-transparent px-4 pt-6 pb-safe">
        <Button look="primary" size="lg" disabled={locating} onClick={() => { set({ ...opts, nickname: nickname || t('you') }); onStart(); }}>{t('startDemo')}</Button>
      </div>
    </Screen>
  );
}
