'use client';

import { ChevronRight, Eraser, Pause, Play } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { boundaryAt, type LatLng, type ReplaySample, type Role } from '@/engine';
import { clock, errorKey, useT, type Key } from '@/i18n';
import { api, ApiFailure, hasSession } from '@/lib/api';
import type { Profile, Replay } from '@/lib/contracts';
import type { MarkerSpec } from '@/lib/map/controller';
import { onSessionReady, useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import { MapCredit, useMap } from '../game/GameMap';
import { Button, IconButton } from '../ui/Button';
import { Skeleton } from '../ui/controls';
import { Screen } from '../ui/Screen';
import { Confirm } from '../ui/Sheet';

const SPEEDS = [4, 10, 25];
const REVEAL_MS = 45_000;
const PRINT_MS = 60_000;
/** Gap after which a route is broken instead of drawn as a straight jump. */
const GAP_MS = 30_000;

export function ReplayViewer() {
  const { t } = useT();
  const q = useSearchParams();
  const id = q.get('id') ?? '';
  const round = Number(q.get('round') ?? 1);
  const demo = useSession((s) => s.demoReplays.find((r) => r.lobbyId === id && r.round === round));
  const [server, setServer] = useState<Replay | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    const stop = onSessionReady(async () => {
      if (useSession.getState().demoReplays.some((r) => r.lobbyId === id && r.round === round)) return;
      try {
        if (!(await hasSession())) throw new ApiFailure('replay_gone', 404);
        const [r, p] = await Promise.all([api<Replay>('GET', `/api/replays/${id}/${round}`), api<Profile>('GET', '/api/profile')]);
        if (on) {
          setServer(r);
          setMe(p.id);
        }
      } catch (e) {
        if (on) setError((e as ApiFailure).status === 0 ? 'offline' : 'replay_gone');
      }
    });
    return () => {
      on = false;
      stop();
    };
  }, [id, round]);

  const replay = demo ?? server;
  if (error && !replay) return <Screen title={t(error === 'offline' ? errorKey('offline') : 'replayGone')} back="/replays"><span /></Screen>;
  if (!replay) return <Screen title={t('replays')} back="/replays"><Skeleton className="h-96" /></Screen>;
  const mine = demo ? 'you' : me;
  return (
    <Player
      replay={replay} me={mine}
      onErase={async () => {
        try {
          if (demo) useSession.getState().eraseDemoRoute(id, 'you');
          else {
            await api('DELETE', `/api/replays/${id}/${round}`);
            setServer({ ...server!, samples: server!.samples.filter((x) => x.userId !== me) });
          }
          toast(t('erased'), 'good');
        } catch (e) {
          toast(t(errorKey((e as ApiFailure).code)), 'bad');
        }
      }}
    />
  );
}

/** Index of the last sample at or before `at`. */
function upTo(list: ReplaySample[], at: number) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].at <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

const EVENT_COLOR: Partial<Record<NonNullable<ReplaySample['event']>, string>> = {
  reveal: 'bg-seeker', catch: 'bg-primary', freeze: 'bg-[#bfefff]', flare: 'bg-warning', mission_completed: 'bg-success', mission_failed: 'bg-mission', pickup: 'bg-powerup',
};

function Player({ replay: r, me, onErase }: { replay: Replay; me: string | null; onErase: () => Promise<void> }) {
  const { t, dir } = useT();
  const { el, ctl } = useMap(r.config.center, 15);
  const end = r.endedAt ?? Math.max(r.startedAt + 1000, ...r.samples.slice(-1).map((s) => s.at));
  const len = end - r.startedAt;
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(10);
  const [ask, setAsk] = useState(false);
  const pos = useRef(0);

  const names = useMemo(() => new Map(r.players.map((p) => [p.id, p.nickname || t('you')])), [r.players, t]);
  const tracks = useMemo(() => r.players.map((p) => ({ p, moves: r.samples.filter((s) => s.userId === p.id && s.event === null) })), [r]);
  const events = useMemo(() => {
    const seen = new Set<string>();
    // One reveal or freeze yields a sample per hider; the timeline marks it once.
    return r.samples.filter((s) => s.event && s.event !== 'footprint').filter((s) => {
      const k = `${s.event}-${s.event === 'catch' ? s.userId : ''}-${s.at}`;
      return !seen.has(k) && !!seen.add(k);
    });
  }, [r.samples]);
  const others = useMemo(() => ({
    reveal: r.samples.filter((s) => s.event === 'reveal'), print: r.samples.filter((s) => s.event === 'footprint'), flare: r.samples.filter((s) => s.event === 'flare'),
  }), [r.samples]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let shown = 0;
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      pos.current = Math.min(len, pos.current + Math.min(200, now - last) * speed);
      last = now;
      if (now - shown < 60 && pos.current < len) return;
      shown = now;
      setAt(pos.current);
      if (pos.current >= len) setPlaying(false);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, len]);

  useEffect(() => {
    if (!ctl) return;
    ctl.glide = 0.08;
    ctl.fit(r.config, r.config.radiusM, { top: 90, bottom: 230, left: 16, right: 16 }, false);
  }, [ctl, r]);

  useEffect(() => {
    if (!ctl) return;
    const now = r.startedAt + at;
    const b = boundaryAt({ config: r.config, huntStartsAt: r.startedAt + r.config.headStartS * 1000 }, now);
    ctl.setArea({ config: r.config, radiusM: b.radiusM, nextRadiusM: b.nextRadiusM });
    const recent = (list: ReplaySample[], ms: number) => list.filter((s) => s.at <= now && s.at > now - ms);
    const circles = recent(others.reveal, REVEAL_MS).map((s) => ({ center: s, radiusM: s.radiusM ?? 50 }));
    ctl.setCircles('reveals', circles);
    ctl.setPrints(recent(others.print, PRINT_MS).map((s, i, all) => ({ ...s, heading: headingFrom(all, i), o: Math.max(0.25, 1 - (now - s.at) / PRINT_MS) })));
    const trails: { color: string; points: LatLng[] }[] = [];
    const markers: MarkerSpec[] = recent(others.flare, 30_000).map((s) => ({ id: `f${s.at}`, lat: s.lat, lng: s.lng, kind: 'flare' }));
    for (const { p, moves } of tracks) {
      const i = upTo(moves, now);
      if (i < 0) continue;
      const cur = moves[i];
      const nx = moves[i + 1];
      const k = nx && nx.at - cur.at < GAP_MS ? (now - cur.at) / (nx.at - cur.at) : 0;
      const here = k ? { lat: cur.lat + (nx.lat - cur.lat) * k, lng: cur.lng + (nx.lng - cur.lng) * k } : { lat: cur.lat, lng: cur.lng };
      let seg: { role: Role; points: LatLng[] } | null = null;
      for (let j = 0; j <= i; j++) {
        const s = moves[j];
        if (!seg || s.role !== seg.role || s.at - moves[j - 1].at > GAP_MS) {
          // Start the new colour from the last point, so a role change leaves no hole in the route.
          const join: LatLng[] = seg && s.role !== seg.role ? [seg.points[seg.points.length - 1]] : [];
          seg = { role: s.role, points: join };
          trails.push({ color: s.role === 'hider' ? '#00d4ff' : '#ff4b3e', points: seg.points });
        }
        seg.points.push(s);
      }
      seg!.points.push(here);
      markers.push({ id: p.id, ...here, kind: 'player', role: cur.role, label: names.get(p.id) });
    }
    ctl.setTrails(trails);
    ctl.setMarkers(markers);
  }, [ctl, at, r, tracks, others, names]);

  const latest = [...events].reverse().find((e) => e.at <= r.startedAt + at && e.at > r.startedAt + at - 6000 * Math.max(1, speed / 4));
  const seek = (v: number) => {
    pos.current = v;
    setAt(v);
  };
  const erasable = me !== null && r.samples.some((s) => s.userId === me);
  return (
    <main className="fixed inset-0 overflow-hidden">
      <h1 className="sr-only">{t('replays')}</h1>
      <div ref={el} role="application" aria-label={t('area')} className="absolute inset-0 size-full bg-[#12151a]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-3 px-safe pt-safe">
        <Link href="/replays" aria-label={t('back')} className="glass pointer-events-auto grid size-12 place-items-center rounded-full"><ChevronRight size={22} className="ltr:rotate-180" aria-hidden /></Link>
        <p role="status" className={`glass-strong flex min-h-11 items-center gap-2 rounded-full px-5 font-semibold transition-opacity ${latest ? '' : 'opacity-0'}`}>
          {latest && <><span className={`size-2.5 rounded-full ${EVENT_COLOR[latest.event!]}`} />{t(`rp_${latest.event}` as Key, { name: names.get(latest.userId) ?? '' })}</>}
        </p>
        <span className="size-12" />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 grid justify-items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <MapCredit className="pointer-events-auto w-full max-w-lg px-2" />
        <section className="glass pointer-events-auto w-full max-w-lg rounded-[1.75rem] p-4">
          <div className="flex items-center gap-3">
            <IconButton look="active" label={t(playing ? 'pause' : 'play')} onClick={() => { if (!playing && at >= len) seek(0); setPlaying(!playing); }}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</IconButton>
            <span dir="ltr" className="num flex-1 text-center text-[1.25rem] font-bold">{clock(at)}<span className="text-[0.9375rem] font-medium text-secondary"> / {clock(len)}</span></span>
            <IconButton look="control" label={`${t('speed')} ${speed}×`} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}><span dir="ltr" className="num text-[0.9375rem] font-bold">{speed}×</span></IconButton>
          </div>
          <div className="relative mt-1">
            <input type="range" aria-label={t('scrub')} aria-valuetext={clock(at)} style={{ '--p': at / len } as CSSProperties} min={0} max={len} step={250} value={at} onChange={(e) => seek(Number(e.target.value))} />
            <div aria-hidden className="pointer-events-none relative mx-3.5 -mt-1.5 h-2">
              {events.map((e, i) => <span key={i} className={`absolute size-1.5 rounded-full ${EVENT_COLOR[e.event!]}`} style={{ [dir === 'rtl' ? 'right' : 'left']: `calc(${((e.at - r.startedAt) / len) * 100}% - 3px)` }} />)}
            </div>
          </div>
          {erasable && <Button look="danger" size="sm" className="mt-3 w-full" onClick={() => setAsk(true)}><Eraser size={18} aria-hidden />{t('eraseRoute')}</Button>}
        </section>
      </div>
      <Confirm open={ask} onClose={() => setAsk(false)} title={t('eraseRoute')} body={t('eraseConfirm')} action={t('eraseRoute')} onConfirm={() => void onErase()} />
    </main>
  );
}

/** Prints are stored as points; the direction comes from the same runner's previous one. */
function headingFrom(all: ReplaySample[], i: number) {
  for (let j = i - 1; j >= 0; j--) {
    if (all[j].userId !== all[i].userId) continue;
    const dx = (all[i].lng - all[j].lng) * Math.cos((all[i].lat * Math.PI) / 180);
    return (Math.atan2(dx, all[i].lat - all[j].lat) * 180) / Math.PI;
  }
  return 0;
}
