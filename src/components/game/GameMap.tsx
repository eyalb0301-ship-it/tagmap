'use client';

import { memo, useEffect, useRef, useState } from 'react';
import type { LatLng, PlayerView } from '@/engine';
import { clock as fmt, useT } from '@/i18n';
import { useClock } from '@/lib/hooks';
import { MapController } from '@/lib/map/controller';

/** Creates a map once and hands back its controller. Rebuilt only when the label language changes. */
export function useMap(center: LatLng, zoom?: number) {
  const el = useRef<HTMLDivElement>(null);
  const { lang } = useT();
  const [ctl, setCtl] = useState<MapController | null>(null);
  const start = useRef(center);
  start.current = center;
  useEffect(() => {
    let c: MapController | null = null;
    let gone = false;
    MapController.create(el.current!, start.current, lang, zoom)
      .then((x) => {
        if (gone) return x.destroy();
        c = x;
        setCtl(x);
      })
      // No WebGL: the round still runs, with alerts and buttons, just without a picture.
      .catch((e) => console.error('[map]', e));
    return () => {
      gone = true;
      c?.destroy();
      setCtl(null);
    };
  }, [lang, zoom]);
  return { el, ctl };
}

/** Licence credit for the map data. Must stay visible wherever a map is. */
export const MapCredit = ({ className = '' }: { className?: string }) => (
  <p dir="ltr" className={`text-[0.625rem] leading-tight text-secondary [text-shadow:0_0_4px_#000,0_0_2px_#000] ${className}`}>
    <a className="flex h-6 w-fit items-center" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
    <a className="flex h-6 w-fit items-center" href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap · OpenMapTiles</a>
  </p>
);

interface Props {
  v: PlayerView;
  rangeM: number | null;
  goal: LatLng | null;
  clock: () => number;
  bottomInset: number;
  onTap?: (p: LatLng) => void;
  onReady: (c: MapController | null) => void;
  onFollowChange: (on: boolean) => void;
  onOffline: () => void;
}

/** Memoised: a new alert or an opened sheet is no reason to touch the map. */
export const GameMap = memo(function GameMap({ v, rangeM, goal, clock, bottomInset, onTap, onReady, onFollowChange, onOffline }: Props) {
  const { el, ctl } = useMap(v.me?.location ?? v.config.center, 17);
  const { t } = useT();
  const cb = useRef({ onReady, onFollowChange, onOffline });
  cb.current = { onReady, onFollowChange, onOffline };

  useEffect(() => {
    cb.current.onReady(ctl);
    if (!ctl) return;
    ctl.onFollowChange = (on) => cb.current.onFollowChange(on);
    ctl.onOffline = () => cb.current.onOffline();
    ctl.glide = v.mode === 'demo' ? 0.12 : 0.5;
    if (v.me) ctl.setFollow(true);
    else ctl.fit(v.config, v.config.radiusM, { top: 90, bottom: 210, left: 24, right: 24 }, false);
    // Runs once per map; later changes flow through setView.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl]);
  useEffect(() => {
    if (ctl) ctl.onTap = onTap;
  }, [ctl, onTap]);
  useEffect(() => {
    ctl?.map.setPadding({ top: 70, bottom: bottomInset, left: 0, right: 0 });
  }, [ctl, bottomInset]);
  const m = v.mission;
  const tag = (now: number) => (m ? fmt(m.status === 'holding' ? m.startedHoldingAt! + m.holdS * 1000 - now : m.deadlineAt - now) : undefined);
  const missionTag = tag(useClock(clock, tag));
  const latestTag = useRef(missionTag);
  latestTag.current = missionTag;
  useEffect(() => ctl?.setView(v, { rangeM, goal, missionTag: latestTag.current }), [ctl, v, rangeM, goal]);
  // The countdown changes one label, not the whole map.
  useEffect(() => ctl?.setMissionTag(missionTag), [ctl, missionTag]);

  return <div ref={el} role="application" aria-label={t('area')} className="absolute inset-0 size-full bg-[#12151a]" />;
});
