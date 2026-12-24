import type { GameAction, LatLng, PlayerView, PositionFix } from '@/engine';
import type { GpsStatus } from '@/lib/hooks';
import type { DemoGame } from '@/sim/DemoGame';

/** Where a round comes from. The game screen neither knows nor cares whether it is a server or a simulation. */
export interface GameSource {
  view: PlayerView;
  /** The round's own clock, in ms. */
  clock: () => number;
  /** Rejects with an object carrying `code` when the rules refuse. */
  act: (a: GameAction) => Promise<void>;
  leave: () => void;
  rematch: () => void | Promise<void>;
  replayHref: string | null;
  gps?: { status: GpsStatus; accuracy: number };
  /** Tells where this phone is, straight from the sensor. Returns a function that stops. */
  here?: (fn: (f: PositionFix) => void) => () => void;
  offline?: boolean;
  /** Real games only. */
  chat?: { unread: number; open: () => void };
  demo?: {
    game: DemoGame;
    speed: number;
    setSpeed: (n: number) => void;
    paused: boolean;
    setPaused: (v: boolean) => void;
    sprint: boolean;
    setSprint: (v: boolean) => void;
    goal: LatLng | null;
    walkTo: (p: LatLng) => void;
    setup: () => void;
  };
}
