import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { NavigationContainer, DefaultTheme, Theme } from '@react-navigation/native';
import { useAuthStore } from '../store/authStore';
import { useOnboardingStore } from '../store/onboardingStore';
import { AuthNavigator } from './AuthNavigator';
import { MainNavigator } from './MainNavigator';
import { SplashScreen } from '../screens/SplashScreen';
import { IntroScreen } from '../screens/IntroScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { Reveal } from '../components/Reveal';
import { colors, fonts } from '../theme';

const navTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.bg,
    card: colors.bg,
    text: colors.text,
    border: colors.bg,
    notification: colors.danger,
  },
  fonts: {
    regular: { fontFamily: fonts.regular, fontWeight: 'normal' },
    medium: { fontFamily: fonts.medium, fontWeight: 'normal' },
    bold: { fontFamily: fonts.semibold, fontWeight: 'normal' },
    heavy: { fontFamily: fonts.bold, fontWeight: 'normal' },
  },
};

export function AppNavigator() {
  const { isAuthenticated, user, restoreSession } = useAuthStore();
  const { introSeen, welcomed, completeIntro } = useOnboardingStore();
  const [ready, setReady] = useState(false);

  // First-run state is read before the session, and someone who was already signed in is
  // marked as past both first-run screens before anything is drawn: an update never shows
  // an existing user an introduction.
  useEffect(() => {
    (async () => {
      await useOnboardingStore.getState().hydrate();
      await restoreSession();
      const restored = useAuthStore.getState().user;
      if (restored) useOnboardingStore.getState().settleReturningUser(restored.id);
      setReady(true);
    })();
  }, []);

  if (!ready) {
    return <SplashScreen />;
  }

  // intro: first launch on this device. welcome: this account's first sign-in on this device.
  const stage = !isAuthenticated ? (introSeen ? 'auth' : 'intro') : user && !welcomed.includes(user.id) ? 'welcome' : 'app';

  return (
    <NavigationContainer theme={navTheme}>
      {/* Moving between these is a change of place: the new side fades up instead of snapping in */}
      <Reveal key={stage} rise={0} style={styles.fill}>
        {stage === 'intro' && <IntroScreen onFinish={completeIntro} />}
        {stage === 'auth' && <AuthNavigator />}
        {stage === 'welcome' && <WelcomeScreen />}
        {stage === 'app' && <MainNavigator />}
      </Reveal>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: colors.bg } });
