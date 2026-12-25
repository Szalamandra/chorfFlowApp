import { Literata_600SemiBold } from '@expo-google-fonts/literata/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { SettingsProvider } from '@/settings/settings-context';
import { TITLE_FONT, useColors } from '@/theme';
import { dark } from '@/theme/colors';

export default function RootLayout() {
  // If the font fails to load, the app opens with the phone's own font.
  const [loaded, failed] = useFonts({ [TITLE_FONT]: Literata_600SemiBold });
  if (!loaded && !failed) return null;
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
          headerStyle: { backgroundColor: colors.header },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: TITLE_FONT },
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
          <Text style={{ color: dark.text, fontSize: 18 }}>Your songs could not be opened.</Text>
          <Text style={{ color: dark.muted, fontSize: 15 }}>
            If ChordFlow is open in another browser tab, close that tab first. Details: {problem}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retry}
            style={{ minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: dark.accent }}>
            <Text style={{ color: dark.onAccent, fontSize: 16, fontWeight: '600' }}>Try again</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}
