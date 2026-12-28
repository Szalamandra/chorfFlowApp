import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { PageErrors } from '@/components/problem';
import { SettingsProvider } from '@/settings/settings-context';
import { useColors } from '@/theme';
import { dark } from '@/theme/colors';
import { useTextScale } from '@/theme/text-scale';

// Keeps the way back to the library when a page is opened directly, such as after a reload in the browser.
export const unstable_settings = { initialRouteName: 'index' };

/** For an error outside the pages. The pages have their own, see PageErrors. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <DarkPage title="Something went wrong" text={`ChordFlow stopped working. Your songs are still saved. Details: ${error.message}`} retry={() => void retry()} />;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SettingsProvider waiting={(problem, retry) => <Opening problem={problem} retry={retry} />}>
        <Screens />
      </SettingsProvider>
    </GestureHandlerRootView>
  );
}

function Screens() {
  const colors = useColors();
  const textScale = useTextScale();
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
    // Gives the browser preview matching scrollbars.
    if (Platform.OS === 'web') document.documentElement.style.colorScheme = colors === dark ? 'dark' : 'light';
  }, [colors]);
  return (
    <>
      <StatusBar style={colors === dark ? 'light' : 'dark'} />
      <Stack
        screenLayout={({ route, navigation, children }) => (
          <PageErrors
            isLibrary={route.name === 'index'}
            onError={() => navigation.setOptions({ title: 'Something went wrong', headerTitle: undefined, headerRight: undefined })}>
            {children}
          </PageErrors>
        )}
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          // Android enlarges the title too, but the buttons next to it leave little room.
          headerTitleStyle: { fontWeight: '700', ...(textScale > 1.3 && { fontSize: (20 * 1.3) / textScale }) },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </>
  );
}

function Opening({ problem, retry }: { problem: string | null; retry: () => void }) {
  if (!problem) return <DarkPage />;
  // The browser lets only one tab use the songs. On the phone there are no tabs.
  const tip = Platform.OS === 'web' ? 'If ChordFlow is open in another browser tab, close that tab first.' : "If trying again doesn't help, close the app completely and open it again.";
  return <DarkPage title="Your songs could not be opened" text={`${tip} Details: ${problem}`} retry={retry} />;
}

// The settings, and with them the theme, aren't known here, so this page is always dark.
function DarkPage({ title, text, retry }: { title?: string; text?: string; retry?: () => void }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: dark.background }}>
      <StatusBar style="light" />
      {title && <Text style={{ color: dark.text, fontSize: 18, fontWeight: '700' }}>{title}</Text>}
      {text && <Text style={{ color: dark.textSecondary, fontSize: 15, lineHeight: 22 }}>{text}</Text>}
      {retry && (
        <Pressable
          accessibilityRole="button"
          onPress={retry}
          style={{ minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: dark.accent }}>
          <Text style={{ color: dark.onAccent, fontSize: 16, fontWeight: '600' }}>Try again</Text>
        </Pressable>
      )}
    </View>
  );
}
