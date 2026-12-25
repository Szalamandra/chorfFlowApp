import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#1B1A18' },
          headerTintColor: '#F3EEE3',
          contentStyle: { backgroundColor: '#141311' },
        }}
      />
    </GestureHandlerRootView>
  );
}
