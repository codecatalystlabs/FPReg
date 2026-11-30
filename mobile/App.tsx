import React from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation/AppNavigator';
import { colors, fontAssets } from './src/theme';

export default function App() {
  // Public Sans ships inside the app. If it cannot be loaded the app still opens, in the system font.
  const [fontsLoaded, fontError] = useFonts(fontAssets);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {fontsLoaded || fontError ? <AppNavigator /> : <View style={{ flex: 1, backgroundColor: colors.bg }} />}
    </SafeAreaProvider>
  );
}
