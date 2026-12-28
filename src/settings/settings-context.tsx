import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import { messageOf } from '@/problem';
import { getStorage } from '@/storage/expo-database';

import type { AppPrefs } from './prefs';

type Settings = {
  settings: AppPrefs;
  update: (changes: Partial<AppPrefs>) => Promise<void>;
  /** Reads the settings again, after a restore has changed them. */
  reload: () => Promise<void>;
};

const SettingsContext = createContext<Settings | null>(null);

type Props = {
  children: ReactNode;
  /** Shown while the settings load, or with the problem when they can't be read. */
  waiting: (problem: string | null, retry: () => void) => ReactNode;
};

/** Loads the settings before the first screen appears, so the app never flashes in the wrong theme. */
export function SettingsProvider({ children, waiting }: Props) {
  const [settings, setSettings] = useState<AppPrefs | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const reload = async () => setSettings(await (await getStorage()).prefs.loadApp());
  const update = async (changes: Partial<AppPrefs>) => setSettings(await (await getStorage()).prefs.updateApp(changes));
  const start = () => {
    getStorage()
      .then(({ prefs }) => prefs.loadApp())
      .then(setSettings)
      .catch((error: unknown) => setProblem(messageOf(error)));
  };
  useEffect(start, []);

  if (!settings) {
    return waiting(problem, () => {
      setProblem(null);
      start();
    });
  }
  return <SettingsContext value={{ settings, update, reload }}>{children}</SettingsContext>;
}

export function useSettings(): Settings {
  const value = use(SettingsContext);
  if (!value) throw new Error('useSettings needs the SettingsProvider.');
  return value;
}
