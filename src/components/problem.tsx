import { Stack, useRouter } from 'expo-router';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { messageOf } from '@/problem';
import type { LoadedSong } from '@/storage/use-song';

import { Button } from './button';
import { Loading } from './loading';
import { Note } from './note';

type ProblemProps = {
  text: string;
  retry?: () => void;
  /** Offers the way back to the library. */
  library?: boolean;
};

/** Says why something can't be shown, and offers a way on. */
export function Problem({ text, retry, library = false }: ProblemProps) {
  const router = useRouter();
  return (
    <View style={{ gap: 12 }}>
      <Note kind="danger">{text}</Note>
      {retry && <Button label="Try again" onPress={retry} />}
      {library && <Button label="Back to the library" onPress={() => router.dismissTo('/')} />}
    </View>
  );
}

function Page({ children }: { children: ReactNode }) {
  const { bottom, left, right } = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingTop: 16, paddingBottom: 16 + bottom, paddingLeft: 20 + left, paddingRight: 20 + right }}>
      {children}
    </ScrollView>
  );
}

/** Stands in for a page while its song loads, or when the song can't be opened. */
export function SongWaiting({ title, state }: { title: string; state: LoadedSong }) {
  return (
    <Page>
      <Stack.Screen options={{ title, headerRight: () => null }} />
      {state.status === 'problem' ? <Problem text={state.problem} retry={state.retry} library /> : <Loading />}
    </Page>
  );
}

/** Runs after the broken page is gone, because its title and buttons go with it. */
function Once({ run }: { run: () => void }) {
  const [first] = useState(() => run);
  useEffect(first, [first]);
  return null;
}

type ErrorsProps = {
  isLibrary: boolean;
  /** Called when a page has failed, to give it a title. */
  onError: () => void;
  children: ReactNode;
};

/** Catches an unexpected error in a page, so that the rest of the app stays usable. */
export class PageErrors extends Component<ErrorsProps, { error: unknown; failed: boolean }> {
  override state = { error: null as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Page>
        <Once run={this.props.onError} />
        <Problem
          text={`This page stopped working. Your songs are still saved. Details: ${messageOf(this.state.error)}`}
          retry={() => this.setState({ error: null, failed: false })}
          library={!this.props.isLibrary}
        />
      </Page>
    );
  }
}
