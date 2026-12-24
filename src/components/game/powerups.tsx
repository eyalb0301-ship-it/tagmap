import { Binoculars, Footprints, Radar, Shield, Sparkles, type LucideIcon } from 'lucide-react';
import type { PowerupType } from '@/engine';
import type { Key } from '@/i18n';

export const POWERUP_UI: Record<PowerupType, { icon: LucideIcon; name: Key; text: Key }> = {
  lookout: { icon: Binoculars, name: 'pu_lookout', text: 'pu_lookout_d' },
  ward: { icon: Shield, name: 'pu_ward', text: 'pu_ward_d' },
  fake_footprints: { icon: Footprints, name: 'pu_fake_footprints', text: 'pu_fake_footprints_d' },
  reveal_boost: { icon: Radar, name: 'pu_reveal_boost', text: 'pu_reveal_boost_d' },
  flare: { icon: Sparkles, name: 'pu_flare', text: 'pu_flare_d' },
};
