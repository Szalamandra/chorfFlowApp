import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { SettingsProvider } from '@/settings/settings-context';
import { useColors } from '@/theme';
import { dark } from '@/theme/colors';

// Keeps the way back to the library when a page is opened directly, such as after a reload in the browser.
export const unstable_settings = { initialRouteName: 'index' };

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
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
    // Gives the browser preview matching scrollbars.
    if (Platform.OS === 'web') document.documentElement.style.colorScheme = colors === dark ? 'dark' : 'light';
  }, [colors]);
  return (
    <>
      <StatusBar style={colors === dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '700' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </>
  );
}

// The settings, and with them the theme, aren't known here yet, so this page is always dark.
function Opening({ problem, retry }: { problem: string | null; retry: () => void }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: dark.background }}>
      {problem && (
        <>
          <Text style={{ color: dark.text, fontSize: 18, fontWeight: '700' }}>Your songs could not be opened.</Text>
          <Text style={{ color: dark.textSecondary, fontSize: 15 }}>
            If ChordFlow is open in another browser tab, close that tab first. Details: {problem}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retry}
            style={{ minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: dark.accent }}>
            <Text style={{ color: dark.onAccent, fontSize: 16, fontWeight: '600' }}>Try again</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}
