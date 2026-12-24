'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LatLng, PlayerView } from '@/engine';
import type { Replay } from '@/lib/contracts';
import { DemoGame, type DemoOptions } from '@/sim/DemoGame';
import { useSession } from '@/store/session';
import type { GameSource } from '../game/types';

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const VIEW_MS = 100;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

function toReplay(g: DemoGame): Replay {
  const { config: c, ...s } = g.state;
  return {
    lobbyId: s.id, round: s.round, players: s.roster, startedAt: s.startedAt!, endedAt: s.endedAt, winner: s.winner,
    config: { center: c.center, radiusM: c.radiusM, outline: c.outline, zones: c.zones, shrinkingEnabled: c.shrinkingEnabled, shrinkIntervalS: c.shrinkIntervalS, headStartS: c.headStartS },
    samples: g.replay.map((x) => ({ ...x, lat: round6(x.lat), lng: round6(x.lng) })),
  };
}

/** Runs a DemoGame against the display's frame clock and exposes it as a GameSource. */
export function useDemo(opts: DemoOptions, onSetup: () => void, onLeave: () => void): GameSource {
  const [game] = useState(() => new DemoGame(opts));
  const [view, setView] = useState<PlayerView>(() => game.view());
  const [speed, setSpeed] = useState(2);
  const [paused, setPaused] = useState(false);
  const [sprint, setSprintState] = useState(false);
  const [goal, setGoal] = useState<LatLng | null>(null);
  const saved = useRef(0);
  const ctl = useRef({ speed, paused });
  ctl.current = { speed, paused };

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let shown = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(250, t - last);
      last = t;
      if (!ctl.current.paused) game.advance(dt * ctl.current.speed);
      if (t - shown < VIEW_MS) return;
      shown = t;
      const ended = game.state.status === 'ended';
      if (ended && saved.current === game.state.round) return;
      setView(game.view());
      setGoal(game.input.target);
      if (ended) {
        saved.current = game.state.round;
        useSession.getState().addDemoReplay(toReplay(game));
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game]);

  useEffect(() => {
    const held = new Set<string>();
    const apply = () => {
      let dx = 0;
      let dy = 0;
      for (const k of held) {
        dx += KEYS[k][0];
        dy += KEYS[k][1];
      }
      Object.assign(game.input, { dx, dy });
    };
    const key = (e: KeyboardEvent) => {
      const down = e.type === 'keydown';
      if (e.key === 'Shift') return setSprint(down);
      // Leave arrows to sliders and open dialogs.
      if (!KEYS[e.code] || e.ctrlKey || e.metaKey || (down && document.querySelector('dialog[open]'))) return;
      e.preventDefault();
      if (down) held.add(e.code);
      else held.delete(e.code);
      apply();
    };
    const drop = () => {
      held.clear();
      apply();
    };
    const setSprint = (on: boolean) => {
      game.input.sprint = on;
      setSprintState(on);
    };
    addEventListener('keydown', key);
    addEventListener('keyup', key);
    addEventListener('blur', drop);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('keyup', key);
      removeEventListener('blur', drop);
    };
  }, [game]);

  const clock = useCallback(() => game.now, [game]);
  const walkTo = useCallback((p: LatLng) => {
    game.input.target = p;
    setGoal(p);
  }, [game]);

  return useMemo(() => ({
    view, clock, leave: onLeave,
    act: async (a) => {
      game.act(a);
      setView(game.view());
    },
    rematch: () => {
      game.rematch();
      setView(game.view());
    },
    replayHref: view.status === 'ended' ? `/replays/view?id=${view.id}&round=${view.round}` : null,
    demo: {
      game, speed, setSpeed, paused, setPaused, sprint, goal, walkTo, setup: onSetup,
      setSprint: (on: boolean) => {
        game.input.sprint = on;
        setSprintState(on);
      },
    },
  }), [view, clock, onLeave, onSetup, game, speed, paused, sprint, goal, walkTo]);
}
