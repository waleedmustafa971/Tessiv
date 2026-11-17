import React, { useCallback, useEffect } from 'react';
import { DeviceEventEmitter, Pressable, StatusBar, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  NavigationContainer,
  DarkTheme,
  DefaultTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { Routes } from './src/models';
import { SecurityProvider, useSecurity } from './src/state/SecurityProvider';
import {
  Button,
  Icon,
  Label,
  LoadingState,
  Logo,
  SecurityAlert,
} from './src/components/ui';
import Home from './src/screens/Home';
import Applications from './src/screens/Applications';
import AppDetails from './src/screens/AppDetails';
import Network from './src/screens/Network';
import Privacy from './src/screens/Privacy';
import Activity, { EventDetails } from './src/screens/Activity';
import Settings, { Licenses } from './src/screens/Settings';
import Storage from './src/screens/Storage';
import Onboarding from './src/screens/Onboarding';
import DeviceCheck from './src/screens/DeviceCheck';
import CacheCleaner from './src/screens/CacheCleaner';
import AiAnalyst from './src/screens/AiAnalyst';
import AskTessiv from './src/screens/AskTessiv';
import ScamCheck from './src/screens/ScamCheck';
import Blocker from './src/screens/Blocker';
import SpywareCheck from './src/screens/SpywareCheck';
import ZeroClick from './src/screens/ZeroClick';
import NativeSecurity from './specs/NativeSecurity';
const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator<Routes>();
const navigation = createNavigationContainerRef<Routes>();
let shareCount = 0;
function TabScreens() {
  const { colors } = useSecurity();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.secondary,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.divider,
          elevation: 0,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '500' },
        tabBarIcon: ({ color }) => (
          <Icon name={route.name} size={21} color={color} />
        ),
      })}
    >
      <Tabs.Screen name="Home" component={Home} />
      <Tabs.Screen name="Network" component={Network} options={{ title: 'Internet' }} />
      <Tabs.Screen name="Applications" component={Applications} options={{ title: 'Apps' }} />
      <Tabs.Screen name="Privacy" component={Privacy} />
      <Tabs.Screen name="Activity" component={Activity} options={{ title: 'History' }} />
    </Tabs.Navigator>
  );
}
function Application() {
  const { colors, dark, reduced, data, ready, loading, error, refresh } =
    useSecurity();
  const onboarded = data.settings.onboarded === 'true';
  // Text shared to Tessiv, or picked from the text-selection menu, opens the scam checker.
  const takeShared = useCallback(async () => {
    if (!navigation.isReady()) return;
    try {
      const raw = await NativeSecurity.takeSharedText();
      if (!raw) return;
      const shared: { kind: 'text' | 'image'; text?: string; source: 'share' | 'selection'; truncated?: boolean } = JSON.parse(raw);
      if (shared.kind === 'image') navigation.navigate('ScamCheck', { image: true, source: shared.source, nonce: ++shareCount });
      else navigation.navigate('ScamCheck', { text: shared.text, source: shared.source, truncated: shared.truncated, nonce: ++shareCount });
    } catch {
      // Nothing usable was shared.
    }
  }, []);
  useEffect(() => {
    if (!ready || !onboarded) return;
    const sub = DeviceEventEmitter.addListener('TessivShare', () => void takeShared());
    return () => sub.remove();
  }, [ready, onboarded, takeShared]);
  if (!ready)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          justifyContent: 'center',
          padding: 24,
        }}
      >
        {loading ? (
          <LoadingState />
        ) : (
          <>
            <SecurityAlert
              title="Device services unavailable"
              detail={error ?? 'Unable to read local data.'}
            />
            <Button
              title="Retry"
              onPress={() => {
                void refresh();
              }}
            />
          </>
        )}
      </View>
    );
  if (data.settings.onboarded !== 'true') return <Onboarding />;
  return (
    <>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {error ? (
        <View style={{ backgroundColor: colors.surface, paddingTop: 8 }}>
          <SecurityAlert title="Action could not be completed" detail={error} />
        </View>
      ) : null}
      <NavigationContainer
        ref={navigation}
        onReady={() => void takeShared()}
        theme={{
          ...(dark ? DarkTheme : DefaultTheme),
          colors: {
            ...(dark ? DarkTheme.colors : DefaultTheme.colors),
            background: colors.background,
            card: colors.surface,
            text: colors.text,
            border: colors.divider,
            primary: colors.accent,
          },
        }}
      >
        <Stack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.text,
            headerShadowVisible: false,
            headerTitleStyle: { fontSize: 17, fontWeight: '500' },
            animation: reduced ? 'none' : 'slide_from_right',
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen
            name="Main"
            component={TabScreens}
            options={({ navigation }) => ({
              headerTitle: () => (
                <View
                  style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}
                >
                  <Logo size={28} />
                  <Label size={19} weight="500">
                    Tessiv
                  </Label>
                </View>
              ),
              headerRight: () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Settings"
                  hitSlop={12}
                  onPress={() => navigation.navigate('Settings')}
                >
                  <Icon name="Settings" />
                </Pressable>
              ),
            })}
          />
          <Stack.Screen name="Settings" component={Settings} />
          <Stack.Screen
            name="AppDetails"
            component={AppDetails}
            options={{ title: 'App details' }}
          />
          <Stack.Screen
            name="Storage"
            component={Storage}
            options={{ title: 'Selected files' }}
          />
          <Stack.Screen
            name="EventDetails"
            component={EventDetails}
            options={{ title: 'History entry' }}
          />
          <Stack.Screen
            name="DeviceCheck"
            component={DeviceCheck}
            options={{ title: 'Phone settings check' }}
          />
          <Stack.Screen
            name="CacheCleaner"
            component={CacheCleaner}
            options={{ title: 'Free up space' }}
          />
          <Stack.Screen
            name="AiAnalyst"
            component={AiAnalyst}
            options={{ title: 'AI Security Analyst' }}
          />
          <Stack.Screen
            name="AskTessiv"
            component={AskTessiv}
            options={{ title: 'Ask Tessiv' }}
          />
          <Stack.Screen
            name="ZeroClick"
            component={ZeroClick}
            options={{ title: 'Zero-click protection' }}
          />
          <Stack.Screen
            name="SpywareCheck"
            component={SpywareCheck}
            options={{ title: 'Spyware check' }}
          />
          <Stack.Screen
            name="Blocker"
            component={Blocker}
            options={{ title: 'Internet blocker' }}
          />
          <Stack.Screen
            name="ScamCheck"
            component={ScamCheck}
            options={{ title: 'Scam check' }}
          />
          <Stack.Screen
            name="Licenses"
            component={Licenses}
            options={{ title: 'Open source' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </>
  );
}
export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SecurityProvider>
          <Application />
        </SecurityProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
