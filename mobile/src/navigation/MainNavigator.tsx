import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { colors, fonts, spacing } from '../theme';
import { useAuthStore } from '../store/authStore';
import { useOnboardingStore } from '../store/onboardingStore';
import { canCreateRegistration, canManageUsers } from '../utils/permissions';
import { AnimatedTabBar, TabIcons } from './AnimatedTabBar';

import { DashboardScreen } from '../screens/DashboardScreen';
import { SubmissionsScreen } from '../screens/SubmissionsScreen';
import { SubmissionDetailScreen } from '../screens/SubmissionDetailScreen';
import { NewRegistrationScreen } from '../screens/NewRegistrationScreen';
import { EditRegistrationScreen } from '../screens/EditRegistrationScreen';
import { GuideScreen } from '../screens/GuideScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { UsersScreen } from '../screens/UsersScreen';
import { CreateUserScreen } from '../screens/CreateUserScreen';
import { RemindersScreen } from '../screens/RemindersScreen';
import { ReminderSettingsScreen } from '../screens/ReminderSettingsScreen';
import { IntroScreen } from '../screens/IntroScreen';
import { SyncScreen } from '../screens/SyncScreen';
import { HomeReminderBell } from '../components/ReminderCard';
import type { FilterState } from '../utils/filters';

export type MainStackParamList = {
  Tabs: undefined;
  SubmissionDetail: { id: string };
  NewRegistration: undefined;
  EditRegistration: { id: string };
  Users: undefined;
  CreateUser: undefined;
  Reminders: undefined;
  ReminderSettings: undefined;
  /** The introduction, read again from the Guide tab */
  Intro: undefined;
  /** Entries and changes saved on this phone, waiting to be sent */
  Sync: undefined;
};

export type TabParamList = {
  Home: undefined;
  NewEntry: undefined;
  Team: undefined;
  /** `apply` opens the list with these filters; `at` tells one request from the next */
  Submissions: { apply?: { filters: FilterState; search?: string; at: number } } | undefined;
  Guide: undefined;
  Profile: undefined;
};

const Stack = createNativeStackNavigator<MainStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

/** Filled when the bead covers the tab, outlined otherwise. */
const tabIcons: TabIcons = {
  Home: ['home', 'home-outline'],
  NewEntry: ['add-circle', 'add-circle-outline'],
  Team: ['people', 'people-outline'],
  Submissions: ['list', 'list-outline'],
  Guide: ['book', 'book-outline'],
  Profile: ['person', 'person-outline'],
};

/** Headers sit on the canvas: no colour bar, no hairline (owner, 2026-11-29). */
const headerTitleStyle = { fontFamily: fonts.bold, fontSize: 20, color: colors.text };

/** Home carries the brand: the Ministry of Health seal and the product name. */
function BrandTitle() {
  return (
    <View style={styles.brand} accessibilityRole="header" accessibilityLabel="FP Register">
      <Image source={require('../../assets/branding/moh-logo.png')} style={styles.brandSeal} />
      <Text style={styles.brandName}>FP Register</Text>
    </View>
  );
}

function TabNavigator() {
  const user = useAuthStore((s) => s.user);
  const showNewEntry = user ? canCreateRegistration(user.role) : false;
  const showTeam = user ? canManageUsers(user.role) : false;

  // The welcome screen's main action opens the app on a tab other than Home, once
  const [landing] = useState(() => useOnboardingStore.getState().landing);
  useEffect(() => {
    useOnboardingStore.getState().clearLanding();
  }, []);
  const initialTab: keyof TabParamList =
    landing === 'NewEntry' && showNewEntry ? 'NewEntry' : landing === 'Team' && showTeam ? 'Team' : landing === 'Submissions' ? 'Submissions' : 'Home';

  return (
    <Tab.Navigator
      initialRouteName={initialTab}
      // The bar is drawn by AnimatedTabBar; scenes run under it and pad their own scroll content
      tabBar={(props) => <AnimatedTabBar {...props} icons={tabIcons} />}
      screenOptions={{
        sceneStyle: { backgroundColor: colors.bg },
        // Tabs change on the axis the bead travels: the new scene slides in a short way and fades up
        animation: 'shift',
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleAlign: 'left',
        headerTitleStyle,
      }}
    >
      <Tab.Screen
        name="Home"
        component={DashboardScreen}
        // The bell shows only for roles that receive report reminders
        options={{ title: 'Home', headerTitle: () => <BrandTitle />, headerRight: () => <HomeReminderBell /> }}
      />
      {showNewEntry && (
        <Tab.Screen
          name="NewEntry"
          component={NewRegistrationScreen}
          options={{ title: 'New entry', tabBarLabel: 'New' }}
        />
      )}
      {showTeam && <Tab.Screen name="Team" component={UsersScreen} options={{ title: 'Users', tabBarLabel: 'Users' }} />}
      <Tab.Screen
        name="Submissions"
        component={SubmissionsScreen}
        options={{ title: 'Submissions', tabBarLabel: 'Entries' }}
      />
      <Tab.Screen name="Guide" component={GuideScreen} options={{ title: 'User guide', tabBarLabel: 'Guide' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

/** The first-run introduction, opened again on request. It closes back to where it was opened. */
function IntroReplay({ navigation }: { navigation: { goBack: () => void } }) {
  return <IntroScreen onFinish={() => navigation.goBack()} finishLabel="Done" skipLabel="Close" />;
}

export function MainNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerTitleStyle,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="Tabs" component={TabNavigator} options={{ headerShown: false }} />
      <Stack.Screen name="SubmissionDetail" component={SubmissionDetailScreen} options={{ title: 'Entry details' }} />
      <Stack.Screen name="NewRegistration" component={NewRegistrationScreen} options={{ title: 'New entry' }} />
      <Stack.Screen name="EditRegistration" component={EditRegistrationScreen} options={{ title: 'Edit entry' }} />
      <Stack.Screen name="Users" component={UsersScreen} options={{ title: 'Users' }} />
      <Stack.Screen name="CreateUser" component={CreateUserScreen} options={{ title: 'Create user' }} />
      <Stack.Screen name="Reminders" component={RemindersScreen} options={{ title: 'Report reminders' }} />
      <Stack.Screen name="ReminderSettings" component={ReminderSettingsScreen} options={{ title: 'Reminder settings' }} />
      <Stack.Screen name="Sync" component={SyncScreen} options={{ title: 'Waiting to send' }} />
      <Stack.Screen name="Intro" component={IntroReplay} options={{ headerShown: false, animation: 'fade_from_bottom' }} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2 },
  brandSeal: { width: 32, height: 32 },
  brandName: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.3, color: colors.text },
});
