import { useEffect, useState } from 'react';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

import { createPlayer, LEAD_MS, type LitBeat, type Player } from '@/metronome/player';
import { createSteady } from '@/metronome/steady';

export type Metronome = {
  player: Player;
  steady: ReturnType<typeof createSteady>;
  /** The beats that light up next. */
  lights: SharedValue<LitBeat[]>;
  /** How many milliseconds before a start the player has to know about it. */
  lead: SharedValue<number>;
  /** This phone can't play the sound. */
  silent: boolean;
};

/** A metronome for one page. It stops for good when the page is closed. */
export function useMetronome(sound: boolean): Metronome {
  const lights = useSharedValue<LitBeat[]>([]);
  const lead = useSharedValue(LEAD_MS);
  const [silent, setSilent] = useState(false);
  const [{ player, steady }] = useState(() => {
    const made = createPlayer({ onLights: (beats) => lights.set(beats), onLead: (milliseconds) => lead.set(milliseconds), onProblem: () => setSilent(true) });
    return { player: made, steady: createSteady(made) };
  });
  useEffect(() => player.setSound(sound), [player, sound]);
  useEffect(() => () => player.close(), [player]);
  return { player, steady, lights, lead, silent };
}
