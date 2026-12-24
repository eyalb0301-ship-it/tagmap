import { create } from 'zustand';
import { configSchema, villageConfig, type GameConfig, type Role } from '@/engine';

/** Which part of creating a game is on the screen. */
type Stage = 'setup' | 'area' | 'gate';
interface NewGame {
  config: GameConfig;
  /** The area is a circle around the host, placed when the game is created. */
  around: boolean;
  role: Role;
  stage: Stage;
}
const fresh = (): NewGame => ({ config: villageConfig(), around: false, role: 'hider', stage: 'setup' });

/** The game being set up. Kept while the app is open, so a look at another tab does not lose it. */
export const useNewGame = create<NewGame>(fresh);
export const resetNewGame = () => useNewGame.setState(fresh());

const KEY = 'tagmap.new-game';

/** A blocked location on iPhone is only fixed by reloading the page, so the choices are put aside just before that. */
export function keepNewGame() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(useNewGame.getState()));
  } catch { /* private mode */ }
}

export function restoreNewGame() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as NewGame | null;
    sessionStorage.removeItem(KEY);
    const config = configSchema.safeParse(kept?.config);
    if (kept && config.success) useNewGame.setState({ config: config.data, around: kept.around === true, role: kept.role === 'seeker' ? 'seeker' : 'hider', stage: kept.stage === 'gate' || kept.stage === 'area' ? kept.stage : 'setup' });
  } catch { /* nothing usable was kept */ }
}
