import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Polyline, Rect, Line, Circle } from 'react-native-svg';
import NativeSecurity from '../../specs/NativeSecurity';
import { useSecurity } from '../state/SecurityProvider';
import type { SecurityEvent } from '../models';

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };
export function Label({
  children,
  muted = false,
  size = 15,
  weight = '400',
  style,
}: {
  children: React.ReactNode;
  muted?: boolean;
  size?: number;
  weight?: '400' | '500' | '600';
  style?: StyleProp<import('react-native').TextStyle>;
}) {
  const { colors } = useSecurity();
  return (
    <Text
      style={[
        {
          color: muted ? colors.secondary : colors.text,
          fontSize: size,
          fontWeight: weight,
          lineHeight: size * 1.45,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Logo({ size = 36 }: { size?: number }) {
  const { colors } = useSecurity();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      accessibilityLabel="Tessiv"
    >
      <Path
        fill={colors.accent}
        d="M24 24H104V40H72V104H56V40H24Z M24 56H40V88H48V104H24Z M88 56H104V104H80V88H88Z"
      />
    </Svg>
  );
}
export function Icon({
  name,
  size = 22,
  color,
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  const { colors } = useSecurity();
  const p = {
    stroke: color ?? colors.secondary,
    strokeWidth: 1.7,
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'Home' ? (
        <>
          <Path {...p} d="M3 10L12 3L21 10V21H15V14H9V21H3Z" />
        </>
      ) : name === 'Network' ? (
        <>
          <Polyline {...p} points="2,15 6,15 9,6 13,19 17,10 22,10" />
        </>
      ) : name === 'Applications' ? (
        <>
          <Rect {...p} x="3" y="3" width="7" height="7" rx="1" />
          <Rect {...p} x="14" y="3" width="7" height="7" rx="1" />
          <Rect {...p} x="3" y="14" width="7" height="7" rx="1" />
          <Rect {...p} x="14" y="14" width="7" height="7" rx="1" />
        </>
      ) : name === 'Privacy' ? (
        <>
          <Path {...p} d="M2 12C6 4 18 4 22 12C18 20 6 20 2 12Z" />
          <Circle {...p} cx="12" cy="12" r="3" />
        </>
      ) : name === 'Activity' ? (
        <>
          <Circle {...p} cx="12" cy="12" r="9" />
          <Path {...p} d="M12 7V12L16 14" />
        </>
      ) : name === 'Settings' ? (
        <>
          <Line {...p} x1="4" y1="6" x2="20" y2="6" />
          <Line {...p} x1="4" y1="12" x2="20" y2="12" />
          <Line {...p} x1="4" y1="18" x2="20" y2="18" />
          <Circle {...p} cx="8" cy="6" r="2" />
          <Circle {...p} cx="16" cy="12" r="2" />
          <Circle {...p} cx="10" cy="18" r="2" />
        </>
      ) : name === 'shield' ? (
        <Path {...p} d="M12 3L20 6V12C20 16.5 16.5 20 12 21C7.5 20 4 16.5 4 12V6Z" />
      ) : name === 'spy' ? (
        <>
          <Circle {...p} cx="7" cy="15" r="3" />
          <Circle {...p} cx="17" cy="15" r="3" />
          <Path {...p} d="M10 15H14 M3 10H21 M6 10L8 4H16L18 10" />
        </>
      ) : name === 'message' ? (
        <Path {...p} d="M4 5H20V16H9L5 20V16H4Z" />
      ) : name === 'block' ? (
        <>
          <Circle {...p} cx="12" cy="12" r="9" />
          <Line {...p} x1="6" y1="6" x2="18" y2="18" />
        </>
      ) : name === 'zap' ? (
        <Path {...p} d="M13 2L4 14H11L10 22L20 9H13Z" />
      ) : name === 'broom' ? (
        <Path {...p} d="M14 3L10 11 M6 11H16L19 21H3Z M9 15V21 M13 15V21" />
      ) : name === 'chat' ? (
        <>
          <Path {...p} d="M4 5H20V16H9L5 20V16H4Z" />
          <Line {...p} x1="8" y1="9" x2="16" y2="9" />
          <Line {...p} x1="8" y1="12" x2="13" y2="12" />
        </>
      ) : name === 'lock' ? (
        <>
          <Rect {...p} x="5" y="10" width="14" height="11" rx="2" />
          <Path {...p} d="M8 10V7A4 4 0 0 1 16 7V10" />
        </>
      ) : name === 'restart' ? (
        <Path {...p} d="M20 12A8 8 0 1 1 17.7 6.3 M20 4V9H15" />
      ) : name === 'info' ? (
        <>
          <Circle {...p} cx="12" cy="12" r="9" />
          <Line {...p} x1="12" y1="11" x2="12" y2="16" />
          <Line {...p} x1="12" y1="7.5" x2="12" y2="8" />
        </>
      ) : name === 'check' ? (
        <Polyline {...p} points="5,12 10,17 19,7" />
      ) : name === 'alert' ? (
        <>
          <Path {...p} d="M12 3L22 20H2Z" />
          <Line {...p} x1="12" y1="9" x2="12" y2="14" />
          <Line {...p} x1="12" y1="17" x2="12" y2="17.5" />
        </>
      ) : (
        <Path {...p} d="M9 5L16 12L9 19" />
      )}
    </Svg>
  );
}
/** Plain names for the areas an entry can belong to, matching the History filters. */
const CATEGORY_WORDS: Record<string, string> = { network: 'Internet', applications: 'Apps', privacy: 'Privacy', system: 'Phone' };
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
  small = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  /** A shorter button for actions that sit beside other content. */
  small?: boolean;
}) {
  const { colors, reduced } = useSecurity();
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => {
        scale.value = withTiming(reduced ? 1 : 0.98, { duration: 100 });
      }}
      onPressOut={() => {
        scale.value = withTiming(1, { duration: 100 });
      }}
      style={[
        {
          backgroundColor: secondary ? colors.surface : colors.accent,
          borderColor: colors.divider,
          borderWidth: secondary ? 1 : 0,
          paddingVertical: small ? 9 : 15,
          paddingHorizontal: small ? 14 : 18,
          minHeight: small ? 40 : 54,
          borderRadius: small ? 12 : 16,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.45 : 1,
        },
        anim,
      ]}
    >
      <Text
        style={{
          color: secondary
            ? colors.text
            : colors.accent === '#256B56'
              ? '#FFFFFF'
              : '#111213',
          fontSize: small ? 14 : 16,
          fontWeight: '600',
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
    </AnimatedPressable>
  );
}
export function Page({ children }: { children: React.ReactNode }) {
  const { colors } = useSecurity();
  return (
    <ScrollView
      contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 20 }}
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
    >
      {children}
    </ScrollView>
  );
}
export function SectionHeader({
  title,
  detail,
}: {
  title: string;
  detail?: string;
}) {
  return (
    <View style={{ gap: 2, marginTop: 4 }}>
      <Label size={18} weight="600">
        {title}
      </Label>
      {detail ? (
        <Label muted size={13}>
          {detail}
        </Label>
      ) : null}
    </View>
  );
}
/** The one large title at the top of a tab. Screens opened from a tab get their title from the header instead. */
export function ScreenTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Label size={28} weight="600" style={{ lineHeight: 34 }}>
        {title}
      </Label>
      {detail ? (
        <Label muted size={14}>
          {detail}
        </Label>
      ) : null}
    </View>
  );
}
export function Surface({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useSecurity();
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderWidth: 1,
          borderRadius: 18,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function SettingsRow({
  title,
  detail,
  onPress,
  value,
  switchValue,
  onSwitch,
}: {
  title: string;
  detail?: string;
  onPress?: () => void;
  value?: string;
  switchValue?: boolean;
  onSwitch?: (v: boolean) => void;
}) {
  const { colors } = useSecurity();
  const contents = (
    <>
      <View style={{ flex: 1, gap: 3 }}>
        <Label>{title}</Label>
        {detail ? (
          <Label muted size={12}>
            {detail}
          </Label>
        ) : null}
      </View>
      {onSwitch ? (
        <Switch
          accessibilityLabel={title}
          value={switchValue}
          onValueChange={onSwitch}
          trackColor={{ false: colors.divider, true: colors.accent }}
        />
      ) : (
        <>
          <Label muted size={13}>
            {value}
          </Label>
          {onPress ? <Icon name="chevron" size={17} /> : null}
        </>
      )}
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.row, { borderBottomColor: colors.divider }]}
    >
      {contents}
    </Pressable>
  ) : (
    <View style={[styles.row, { borderBottomColor: colors.divider }]}>
      {contents}
    </View>
  );
}
export function RiskIndicator({
  count,
  trusted = false,
  informational = 0,
}: {
  count: number;
  trusted?: boolean;
  informational?: number;
}) {
  const { colors } = useSecurity();
  return (
    <Text
      style={{
        color: trusted
          ? colors.accent
          : count
            ? colors.warning
            : colors.secondary,
        fontSize: 12,
      }}
    >
      {trusted
        ? 'Trusted by you'
        : count
          ? `${count} thing${count === 1 ? '' : 's'} to look at`
          : informational ? `${informational} thing${informational === 1 ? '' : 's'} good to know` : 'Nothing found'}
    </Text>
  );
}
export function PermissionBadge({ granted }: { granted: boolean }) {
  const { colors } = useSecurity();
  return (
    <Text
      style={{
        color: granted ? colors.accent : colors.secondary,
        fontSize: 12,
      }}
    >
      {granted ? 'Granted' : 'Not granted'}
    </Text>
  );
}
export function Meter({
  title,
  value,
  detail,
  percent,
  tone = 'normal',
}: {
  title: string;
  value: string;
  detail?: string;
  percent: number | null;
  tone?: 'normal' | 'warning' | 'danger';
}) {
  const { colors } = useSecurity();
  const fill = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.accent;
  return (
    <View
      accessible
      accessibilityLabel={`${title}: ${value}${detail ? `, ${detail}` : ''}`}
      style={{ flex: 1, minWidth: 140, gap: 6 }}
    >
      <Label muted size={12}>
        {title}
      </Label>
      <Label size={22} weight="500">
        {value}
      </Label>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.divider, overflow: 'hidden' }}>
        {percent !== null ? (
          <View
            style={{
              width: `${Math.max(0, Math.min(100, percent))}%`,
              height: 6,
              borderRadius: 3,
              backgroundColor: fill,
            }}
          />
        ) : null}
      </View>
      {detail ? (
        <Label muted size={12}>
          {detail}
        </Label>
      ) : null}
    </View>
  );
}
export function AccessBadge({ state }: { state: 'allowed' | 'denied' | 'unavailable' }) {
  const { colors } = useSecurity();
  return (
    <Text
      style={{
        color: state === 'allowed' ? colors.text : colors.secondary,
        fontSize: 12,
        fontWeight: state === 'allowed' ? '500' : '400',
      }}
    >
      {state === 'allowed' ? 'Allowed' : state === 'denied' ? 'Not allowed' : 'Unknown'}
    </Text>
  );
}
export function CheckStatus({ status }: { status: string }) {
  const { colors } = useSecurity();
  const [label, color] =
    status === 'ok'
      ? ['Good', colors.accent]
      : status === 'review'
        ? ['To improve', colors.warning]
        : status === 'info'
          ? ['Note', colors.secondary]
          : ['Unknown', colors.secondary];
  return <Text style={{ color, fontSize: 12, fontWeight: '500' }}>{label}</Text>;
}
export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useSecurity();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingVertical: 8,
        paddingHorizontal: 14,
        minHeight: 40,
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.divider,
        backgroundColor: selected ? colors.accentSoft : colors.surface,
        borderRadius: 20,
      }}
    >
      <Label size={13} weight={selected ? '600' : '400'} style={{ color: selected ? colors.accent : colors.text }}>
        {label}
      </Label>
    </Pressable>
  );
}
/** One line of chips that scrolls sideways, so a long set of choices never pushes the content down the page. */
export function ChipRow({ children, inset = 20 }: { children: React.ReactNode; inset?: number }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -inset, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: inset, gap: 8 }}
    >
      {children}
    </ScrollView>
  );
}
/** A thin bar showing how far a running job has got. */
export function ProgressBar({ percent }: { percent: number }) {
  const { colors } = useSecurity();
  return (
    <View accessibilityRole="progressbar" style={{ height: 8, borderRadius: 4, backgroundColor: colors.divider, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(2, Math.min(100, percent))}%`, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
    </View>
  );
}
const iconCache = new Map<string, string | null>();
/** The app's real launcher icon, loaded once per app; shows the first letter until it arrives or if it can't be read. */
export function AppIcon({ packageName, name, size = 40 }: { packageName: string; name: string; size?: number }) {
  const { colors } = useSecurity();
  const [uri, setUri] = useState<string | null>(iconCache.get(packageName) ?? null);
  useEffect(() => {
    let live = true;
    const known = iconCache.get(packageName);
    if (known !== undefined) {
      setUri(known);
      return;
    }
    setUri(null);
    const load = NativeSecurity.appIcon as ((pkg: string) => Promise<string>) | undefined;
    if (!load) return;
    load(packageName)
      .then((value) => {
        const icon = typeof value === 'string' && value.startsWith('data:image') ? value : null;
        iconCache.set(packageName, icon);
        if (live) setUri(icon);
      })
      .catch(() => {
        iconCache.set(packageName, null);
      });
    return () => {
      live = false;
    };
  }, [packageName]);
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 4 }} />;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 4,
        backgroundColor: colors.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Label size={size * 0.42} weight="600" style={{ color: colors.accent, lineHeight: size * 0.56 }}>
        {name.slice(0, 1).toUpperCase()}
      </Label>
    </View>
  );
}
export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={{ paddingVertical: 28, gap: 12 }}>
      <Label size={22} weight="500">
        {title}
      </Label>
      <Label muted>{detail}</Label>
      {action}
    </View>
  );
}
export function LoadingState({
  title = 'Reading device data…',
}: {
  title?: string;
}) {
  const { colors } = useSecurity();
  return (
    <View accessibilityRole="progressbar" style={{ padding: 28, gap: 20 }}>
      <ActivityIndicator color={colors.accent} />
      <Label muted>{title}</Label>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{
            height: 16,
            width: `${90 - i * 20}%`,
            backgroundColor: colors.divider,
            borderRadius: 3,
          }}
        />
      ))}
    </View>
  );
}
export function SecurityAlert({
  title,
  detail,
  tone = 'warning',
}: {
  title: string;
  detail: string;
  tone?: 'neutral' | 'warning' | 'danger' | 'good';
}) {
  const { colors } = useSecurity();
  const ink = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : tone === 'good' ? colors.accent : colors.secondary;
  const fill = tone === 'danger' ? colors.dangerSoft : tone === 'warning' ? colors.warningSoft : tone === 'good' ? colors.accentSoft : colors.surface;
  return (
    <View
      accessibilityRole={tone === 'neutral' || tone === 'good' ? 'text' : 'alert'}
      style={{
        flexDirection: 'row',
        gap: 12,
        padding: 16,
        borderRadius: 16,
        backgroundColor: fill,
        borderWidth: tone === 'neutral' ? 1 : 0,
        borderColor: colors.divider,
      }}
    >
      <View style={{ paddingTop: 1 }}>
        <Icon name={tone === 'good' ? 'check' : tone === 'neutral' ? 'info' : 'alert'} size={20} color={ink} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Label weight="600">{title}</Label>
        <Label muted size={13}>
          {detail}
        </Label>
      </View>
    </View>
  );
}
export function SecurityStatusCard({
  title,
  detail,
  tone,
}: {
  title: string;
  detail: string;
  tone: string;
}) {
  const { colors } = useSecurity();
  return (
    <Surface style={{ padding: 24, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor:
              tone === 'safe'
                ? colors.accent
                : tone === 'warning'
                  ? colors.warning
                  : colors.secondary,
          }}
        />
        <Label muted size={12}>
          DEVICE OVERVIEW
        </Label>
      </View>
      <Label size={30} weight="500">
        {title}
      </Label>
      <Label muted size={14}>
        {detail}
      </Label>
    </Surface>
  );
}
export function ActivityTimeline({
  event,
  onPress,
}: {
  event: SecurityEvent;
  onPress: () => void;
}) {
  const { colors } = useSecurity();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flexDirection: 'row',
        paddingVertical: 18,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.divider,
        gap: 14,
      }}
    >
      <View style={{ paddingTop: 6 }}>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor:
              event.severity === 'warning'
                ? colors.warning
                : event.severity === 'danger'
                  ? colors.danger
                  : colors.secondary,
          }}
        />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Label weight="500">{event.title}</Label>
        <Label muted size={12}>
          {new Date(event.time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {CATEGORY_WORDS[event.category] ?? event.category}
        </Label>
        <Label muted size={13} style={{ marginTop: 3 }}>
          {event.detail}
        </Label>
      </View>
    </Pressable>
  );
}
export function AppSecurityRow({
  name,
  packageName,
  count,
  trusted,
  informational = 0,
  onPress,
}: {
  name: string;
  packageName: string;
  count: number;
  trusted: boolean;
  informational?: number;
  onPress: () => void;
}) {
  const { colors } = useSecurity();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} things to look at, ${informational} things good to know`}
      onPress={onPress}
      style={[
        styles.row,
        { borderBottomColor: colors.divider, paddingHorizontal: 0 },
      ]}
    >
      <AppIcon packageName={packageName} name={name} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Label weight="500">{name}</Label>
        <Label muted size={11} style={{ lineHeight: 15 }}>
          {packageName}
        </Label>
        <RiskIndicator count={count} trusted={trusted} informational={informational} />
      </View>
      <Icon name="chevron" size={16} />
    </Pressable>
  );
}
export function ConfirmationSheet({
  visible,
  title,
  detail,
  children,
  onConfirm,
  onClose,
  confirmTitle = 'Confirm',
  busy = false,
}: {
  visible: boolean;
  title: string;
  detail: string;
  children?: React.ReactNode;
  onConfirm: () => void;
  onClose: () => void;
  confirmTitle?: string;
  busy?: boolean;
}) {
  const { colors, reduced } = useSecurity();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <View
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          backgroundColor: 'rgba(0,0,0,0.35)',
        }}
      >
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.surface,
            padding: 24,
            paddingBottom: 36,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            maxHeight: '88%',
            gap: 12,
          }}
        >
          <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.divider, marginTop: -8, marginBottom: 4 }} />
          {/* Long explanations scroll, so the buttons are always reachable on small screens. */}
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }}>
            <Label size={22} weight="600">
              {title}
            </Label>
            <Label muted>{detail}</Label>
          </ScrollView>
          {children}
          <Button
            title={busy ? 'Working…' : confirmTitle}
            disabled={busy}
            onPress={onConfirm}
          />
          <Button title="Cancel" secondary disabled={busy} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});

/** A ring split into equal parts, one per check, each coloured by its state. Shows progress, never a score. */
export function StatusRing({
  parts,
  size = 150,
  children,
}: {
  parts: string[];
  size?: number;
  children?: React.ReactNode;
}) {
  const { colors } = useSecurity();
  const stroke = Math.max(8, size / 13);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = parts.length > 1 ? Math.min(6, c / parts.length / 4) : 0;
  const len = c / Math.max(1, parts.length);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        {parts.length === 0 ? (
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.divider} strokeWidth={stroke} fill="none" />
        ) : (
          parts.map((color, i) => (
            <Circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={color}
              strokeWidth={stroke}
              fill="none"
              strokeDasharray={`${Math.max(1, len - gap)} ${c}`}
              strokeDashoffset={-i * len}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          ))
        )}
      </Svg>
      <View style={{ alignItems: 'center', paddingHorizontal: stroke * 1.5 }}>{children}</View>
    </View>
  );
}
/** A small round gauge for one reading, such as memory or storage. Unknown values show an empty ring. */
export function Gauge({
  label,
  value,
  percent,
  tone = 'normal',
  size = 64,
}: {
  label: string;
  value: string;
  percent: number | null;
  tone?: 'normal' | 'warning' | 'danger';
  size?: number;
}) {
  const { colors } = useSecurity();
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const fill = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.accent;
  const shown = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ alignItems: 'center', gap: 6, flex: 1, paddingHorizontal: 4 }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.divider} strokeWidth={stroke} fill="none" />
          {shown > 0 ? (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={fill}
              strokeWidth={stroke}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${(c * shown) / 100} ${c}`}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          ) : null}
        </Svg>
        <Label size={value.length > 5 ? 10 : 13} weight="600">
          {value}
        </Label>
      </View>
      <Label muted size={12}>
        {label}
      </Label>
    </View>
  );
}
/** A square shortcut with an icon, used for the main things a person can do. */
export function Tile({
  icon,
  title,
  note,
  tone,
  onPress,
}: {
  icon: string;
  title: string;
  note?: string;
  tone?: 'warning' | 'danger' | 'good';
  onPress: () => void;
}) {
  const { colors } = useSecurity();
  const accent = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={note ? `${title}. ${note}` : title}
      onPress={onPress}
      style={{
        flexBasis: '47%',
        flexGrow: 1,
        minHeight: 132,
        padding: 16,
        gap: 6,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: tone && tone !== 'good' ? accent : colors.divider,
        backgroundColor: colors.surface,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          marginBottom: 4,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tone === 'danger' ? colors.dangerSoft : tone === 'warning' ? colors.warningSoft : colors.accentSoft,
        }}
      >
        <Icon name={icon} size={21} color={accent} />
      </View>
      <Label weight="600" size={15}>
        {title}
      </Label>
      {note ? (
        <Label size={12} style={{ color: tone && tone !== 'good' ? accent : colors.secondary }}>
          {note}
        </Label>
      ) : null}
    </Pressable>
  );
}
