// Settings: updates, how the sheet is laid out, loan reminders, her lines, backups and sharing the app.
import { memo, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing, Image, Pressable, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native';
import { useBackup } from './backup.ts';
import { when } from './logic.ts';
import type { Settings as Saved } from './logic.ts';
import { OUT, SOFT, between, move, repeat, useKept, useReplay, useSwitch } from './motion.ts';
import type { Store } from './store.ts';
import { Bar, Button, C, Icon, Press, T, Tap, useSize } from './ui.tsx';
import { VERSION, checkForUpdate, downloadUpdate, forgetAnswer, install, tidyUp, useUpdate } from './updates.ts';

type Props = {
  store: Store;
  /** it is built before it is opened, and stays after it is closed */
  open: boolean;
  settings: Saved;
  /** reminders are wanted here and allowed by the phone */
  reminders: boolean;
  onView: (view: Saved['view']) => void;
  onReminders: (on: boolean) => void;
  onLines: () => void;
  onBackup: () => void;
  onShare: () => void;
  onClose: () => void;
};

const VIEWS = [
  { id: 'side', name: 'Side by side', art: require('../assets/view-side.png') },
  { id: 'long', name: 'Long sheet', art: require('../assets/view-long.png') },
] as const;

export const Settings = memo(function Settings({ store, open, settings, reminders, onView, onReminders, onLines, onBackup, onShare, onClose }: Props) {
  // Both wait until the page has slid in or out.
  useEffect(() => {
    const t = setTimeout(open ? tidyUp : forgetAnswer, 600);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <View style={{ flex: 1 }}>
      <Bar title="Settings" onBack={onClose} />
      <ScrollView overScrollMode="never" showsVerticalScrollIndicator={false}>
        <Updates>
          <SheetView view={settings.view} onView={onView} />
          <Row title="Loan reminders" about="3 days before and on the day, at 9:00 AM" role="switch" checked={reminders} onPress={() => onReminders(!reminders)}>
            <Knob on={reminders} />
          </Row>
          <Row title="Lines" about="Add, rename, move or hide" onPress={onLines}><Icon name="forward" size={24} color={C.soft} /></Row>
          <BackupRow store={store} onPress={onBackup} />
          <Row title="Share this app" about="By QR code, link or file" onPress={onShare}><Icon name="forward" size={24} color={C.soft} /></Row>
          <T size={16} color={C.soft} style={s.quiet}>The app never sends {settings.name}’s budget anywhere. It goes online only when you check for updates.</T>
        </Updates>
      </ScrollView>
    </View>
  );
});

export function Row({ title, about, role = 'button', checked, onPress, children }: {
  title: string; about: string; role?: 'button' | 'switch'; checked?: boolean; onPress: () => void; children: ReactNode;
}) {
  return (
    <Tap onPress={onPress} accessibilityRole={role} accessibilityLabel={title} accessibilityHint={about} accessibilityState={role === 'switch' ? { checked } : undefined} style={s.row}>
      <View style={{ flex: 1 }}>
        <T bold size={20}>{title}</T>
        <T size={16} color={C.soft} style={{ marginTop: 3 }}>{about}</T>
      </View>
      {children}
    </Tap>
  );
}

function BackupRow({ store, onPress }: { store: Store; onPress: () => void }) {
  const { made, failed } = useBackup(store);
  return (
    <Row title="Backup and restore" about={failed ? 'The last backup didn’t work' : made ? `Number ${made.number}, ${when(made.saved)}` : 'Made by itself every day'} onPress={onPress}>
      <Icon name="forward" size={24} color={C.soft} />
    </Row>
  );
}

function Knob({ on }: { on: boolean }) {
  const right = useSwitch(on, [340]);
  return (
    <View style={s.knob}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 16, backgroundColor: C.peach, opacity: right }]} />
      <Animated.View style={{ transform: [{ translateX: between(right, 0, 20) }] }}>
        <View style={[s.dot, { backgroundColor: '#fff' }]} />
        <Animated.View style={[s.dot, { position: 'absolute', backgroundColor: C.onPeach, opacity: right }]} />
      </Animated.View>
    </View>
  );
}

// ---------- updates ----------

/** The first row, its answer, and everything below it, which slides down to make room for the answer. */
function Updates({ children }: { children: ReactNode }) {
  const { box } = useSize();
  const update = useUpdate();
  const { step } = update;
  const answered = step !== 'idle' && step !== 'checking';
  const answer = useKept(answered ? update : null);
  // Known heights, so everything below can glide to its new place.
  const high = !answer ? 0 : answer.step === 'failed' ? Math.round(78 * box) : answer.step === 'newest' ? Math.round(53 * box) : Math.round(39 * box) + 76;
  const room = answered ? high : 0;
  const { value, was } = useReplay(room, [420]);

  return (
    <View>
      <View style={{ zIndex: 1 }}>
        <Tap onPress={checkForUpdate} accessibilityLabel="Check for Updates" accessibilityHint={`You have version ${VERSION}`} style={[s.row, { backgroundColor: C.green }]}>
          <View style={{ flex: 1 }}>
            <T bold size={20}>Check for Updates</T>
            <T size={16} color={C.soft} style={{ marginTop: 3 }}>{step === 'checking' ? 'Checking…' : `You have version ${VERSION}`}</T>
          </View>
          <Turning on={step === 'checking'} />
          <Sweep busy={step === 'checking'} got={step === 'getting' ? update.got : null} />
        </Tap>
      </View>
      <View style={[s.answer, { height: high }]} accessibilityLiveRegion="polite" importantForAccessibility={answered ? 'auto' : 'no-hide-descendants'}>{answer && <Answer update={answer} />}</View>
      <Animated.View style={{ marginTop: room - high, backgroundColor: C.back, transform: [{ translateY: between(value, was - room, 0) }] }}>{children}</Animated.View>
    </View>
  );
}

function Answer({ update }: { update: ReturnType<typeof useUpdate> }) {
  const say = (text: string) => <T bold size={20} style={{ lineHeight: 25 }}>{text}</T>;
  switch (update.step) {
    case 'failed':
      return <View style={s.words} accessible accessibilityLabel="FAILED TO CHECK UPDATE, COME BACK LATER! MUAHH!">{say('FAILED TO CHECK UPDATE,')}<View style={{ flexDirection: 'row' }}>{say('COME BACK LATER! ')}<Kiss again={update} /></View></View>;
    case 'newest':
      return <View style={s.words}>{say('You have the newest version.')}</View>;
    case 'found':
      return <View style={s.words}>{say(`Version ${update.next.version} is ready.`)}<Button label="Download" onPress={() => downloadUpdate(update.next)} style={s.button} /></View>;
    case 'getting':
      return <View style={s.words}>{say(`Version ${update.next.version} is ready.`)}<Button disabled label={`Downloading ${update.got}%`} onPress={() => {}} style={s.button} /></View>;
    case 'stopped':
      return <View style={s.words}>{say('The download stopped.')}<Button label="Try again" onPress={() => downloadUpdate(update.next)} style={s.button} /></View>;
    case 'ready':
      return <View style={s.words}>{say('Downloaded. Your budget stays as it is.')}<Button label="Install" onPress={() => install(update.uri)} style={s.button} /></View>;
    default:
      return null;
  }
}

function Kiss({ again }: { again: unknown }) {
  const { value } = useReplay(again, [620, OUT, 260], true);
  return (
    <Animated.View style={{ opacity: value, transform: [{ scale: between(value, 1.8, 1) }, { rotate: between(value, '-10deg', '0deg') }] }}>
      <T bold size={20} color={C.peach} style={{ lineHeight: 25 }}>MUAHH!</T>
    </Animated.View>
  );
}

function Turning({ on }: { on: boolean }) {
  const turn = useAnimatedValue(0);
  useEffect(() => {
    if (!on) return;
    const stop = repeat(turn, 1000, Easing.linear);
    return () => {
      stop();
      move(turn, 1, [500]); // finishes the turn it was in
    };
  }, [on]);
  return <Animated.View style={{ transform: [{ rotate: between(turn, '0deg', '360deg') }] }}><Icon name="refresh" size={26} color={C.peach} /></Animated.View>;
}

/** The thin line under the row: it sweeps while checking and fills up while downloading. */
function Sweep({ busy, got }: { busy: boolean; got: number | null }) {
  const { width } = useSize();
  const pass = useAnimatedValue(0);
  const full = useAnimatedValue(0);
  useEffect(() => (busy ? repeat(pass, 1100, SOFT) : undefined), [busy]);
  useEffect(() => { move(full, (got ?? 0) / 100, [200, Easing.linear]); }, [got]);
  const bar = (x: Animated.AnimatedInterpolation<number>) => <Animated.View style={[s.sweep, { transform: [{ translateX: x }] }]} />;
  if (busy) return bar(between(pass, -width, width));
  return got === null ? null : bar(between(full, -width, 0));
}

// ---------- sheet view ----------

const TILE = 158;
const BETWEEN = 12;

/** Two small pictures of the sheet to choose from. */
function SheetView({ view, onView }: { view: Saved['view']; onView: Props['onView'] }) {
  const [picked, setPicked] = useState(view);
  const right = useSwitch(picked === 'long', [500]);
  // The frame moves first. The sheet behind this page is laid out again right after, where it can't make the frame stutter.
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pick = (v: Saved['view']) => {
    if (v === picked) return;
    setPicked(v);
    clearTimeout(later.current);
    later.current = setTimeout(() => onView(v), 60);
  };
  return (
    <View style={s.views}>
      <T bold size={20}>Sheet view</T>
      <T size={16} color={C.soft} style={{ marginTop: 3 }}>Same numbers, laid out differently</T>
      <View style={{ flexDirection: 'row', gap: BETWEEN, marginTop: 12 }} accessibilityRole="radiogroup">
        {VIEWS.map((v) => (
          <Press key={v.id} onPress={() => pick(v.id)} accessibilityRole="radio" accessibilityLabel={v.name} accessibilityState={{ checked: v.id === picked }} to={0.97} style={s.tile}>
            <Image source={v.art} fadeDuration={0} style={{ width: 148, height: 96, borderRadius: 7 }} />
            <T bold={v.id === picked} color={v.id === picked ? '#fff' : C.soft} style={{ marginTop: 7 }}>{v.name}</T>
          </Press>
        ))}
        <Animated.View pointerEvents="none" style={[s.frame, { transform: [{ translateX: between(right, 0, TILE + BETWEEN) }] }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, overflow: 'hidden' },
  knob: { width: 52, height: 32, padding: 4, borderRadius: 16, backgroundColor: '#5a5348' },
  dot: { width: 24, height: 24, borderRadius: 12 },
  answer: { backgroundColor: '#1a2b13' },
  words: { paddingHorizontal: 16, paddingTop: 14 },
  button: { alignSelf: 'flex-start', marginTop: 12 },
  sweep: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: C.peach },
  views: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 },
  tile: { width: TILE, alignItems: 'center', padding: 5 },
  frame: { position: 'absolute', left: 0, top: 0, width: TILE, height: 106, borderWidth: 3, borderColor: C.peach, borderRadius: 12 },
  quiet: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24, lineHeight: 22 },
});
