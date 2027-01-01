// QR Bank: her saved QRs, to be scanned or sent. Wallet shows every bank as a card, Swipe gives each one the whole page.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native';
import type { FlatListInstance, ScrollViewInstance } from 'react-native';
import type { Qr, Settings } from './logic.ts';
import { IN, OUT, between, move, useKept, usePage, useReplay, useStable, useSwitch } from './motion.ts';
import { phone } from './phone.ts';
import { pictureOf, sendQr } from './qr.ts';
import { useFocus } from './Sheet.tsx';
import { Button, C, Icon, Press, T, Tap, useBack, useSize } from './ui.tsx';

type View_ = Settings['qr_view'];
type Does = {
  /** fills the screen with it */
  onShow: (qr: Qr) => void;
  onChange: (qr: Qr) => void;
  /** opens the gallery for a QR that came back from a backup without its picture */
  onPick: (qr: Qr) => void;
};
type Props = Does & { qrs: Qr[]; view: View_; onUse: (id: string) => void; onAdd: () => void };

const TONES = ['#3d682c', '#7a2622', '#7b4a1f', '#35505c', '#5b5426'];
const toneOf = (q: Qr) => TONES[q.position % TONES.length];

export const QrBank = memo(function QrBank({ qrs, view, onUse, onAdd, ...does }: Props) {
  const [at, setAt] = useState(() => qrs.reduce<Qr | null>((a, b) => (a && a.used! >= b.used! ? a : b), null)?.id);
  // A new one opens by itself. When the open one is removed, the one after it opens.
  const known = useRef(qrs);
  if (known.current !== qrs) {
    const old = known.current;
    known.current = qrs;
    const next = qrs.find((q) => !old.some((o) => o.id === q.id)) ?? (qrs.some((q) => q.id === at) ? null : qrs[Math.min(old.findIndex((o) => o.id === at), qrs.length - 1)]);
    if (next) setAt(next.id);
  }
  const open = useStable((id: string) => {
    setAt(id);
    onUse(id);
  });
  const { value } = useReplay(view, [380]);

  if (!qrs.length)
    return (
      <View style={s.none}>
        <T bold size={24}>No QRs yet</T>
        <T size={18} color={C.soft} style={{ textAlign: 'center', lineHeight: 24 }}>Save the QR of your bank or e-wallet once, and open it here any time. A screenshot is fine.</T>
        <Button label="Add a QR" onPress={onAdd} style={{ marginTop: 8 }} />
      </View>
    );
  const index = Math.max(0, qrs.findIndex((q) => q.id === at));
  const Now = view === 'swipe' ? Swipe : Wallet;
  return (
    <Animated.View style={{ flex: 1, opacity: value, transform: [{ translateY: between(value, 14, 0) }] }}>
      <Now key={view} qrs={qrs} index={index} onOpen={open} {...does} />
    </Animated.View>
  );
});

type ViewProps = Does & { qrs: Qr[]; index: number; onOpen: (id: string) => void };

/** The QR, or what to do about it when its picture didn't come along with a backup. */
function Picture({ qr, size, onPress, onPick }: { qr: Qr; size: number; onPress: () => void; onPick: (qr: Qr) => void }) {
  if (!qr.picture)
    return (
      <View style={[s.again, { width: size - 24, height: size - 24 }]}>
        <T size={18} color="#4a3320" style={{ textAlign: 'center', lineHeight: 23 }}>{'This one needs\nits picture again'}</T>
        <Button label="Pick a picture" onPress={() => onPick(qr)} />
      </View>
    );
  return (
    <Pressable onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={`${qr.name} QR`} accessibilityHint="Fills the screen with it">
      <Image source={pictureOf(qr.picture)} fadeDuration={0} resizeMode="contain" style={{ width: size, height: size }} />
    </Pressable>
  );
}

function Buttons({ qr, dark, onChange }: { qr: Qr; dark?: boolean; onChange: (qr: Qr) => void }) {
  const color = dark ? '#1c1713' : '#fff';
  const button = (name: 'share' | 'pen', label: string, onPress: () => void) => (
    <Tap onPress={onPress} accessibilityLabel={`${label} ${qr.name}`} style={[s.button, !dark && { backgroundColor: 'rgba(0,0,0,0.28)' }]}>
      <Icon name={name} size={20} color={color} />
      <T bold size={18} color={color}>{label}</T>
    </Tap>
  );
  return (
    <View style={s.buttons}>
      {qr.picture && button('share', 'Send', () => sendQr(qr))}
      {button('pen', 'Change', () => onChange(qr))}
    </View>
  );
}

// ---------- wallet ----------

const HEAD = 56;
const NEXT = HEAD + 6;

function Wallet({ qrs, index, onOpen, ...does }: ViewProps) {
  const { width } = useSize();
  const scroll = useRef<ScrollViewInstance>(null);
  const wide = Math.min(width - 24, 420);
  const size = wide - 44;
  const high = HEAD + 2 + size + 62; // the open card
  const press = useStable((qr: Qr, open: boolean) => {
    if (open) return qr.picture ? does.onShow(qr) : does.onPick(qr);
    onOpen(qr.id);
    scroll.current?.scrollTo({ y: 0, animated: true });
  });
  return (
    <ScrollView ref={scroll} overScrollMode="never" showsVerticalScrollIndicator={false} contentContainerStyle={{ height: high + 14 + (qrs.length - 1) * NEXT + 12 }}>
      {qrs.map((q, i) => (
        <Card key={q.id} qr={q} open={i === index} y={i === index ? 2 : high + 14 + (i < index ? i : i - 1) * NEXT} wide={wide} left={(width - wide) / 2} size={size} high={high} onPress={press} {...does} />
      ))}
    </ScrollView>
  );
}

const Card = memo(function Card({ qr, open, y, wide, left, size, high, onPress, onShow, onPick, onChange }: Does & {
  qr: Qr; open: boolean; y: number; wide: number; left: number; size: number; high: number; onPress: (qr: Qr, open: boolean) => void;
}) {
  const top = useAnimatedValue(y);
  const at = useRef(y);
  useEffect(() => {
    if (at.current !== y) move(top, (at.current = y), [460]);
  }, [y]);
  const lit = useSwitch(open, [460], [180, IN]);
  return (
    // As high as what shows of it: Android doesn't count taps outside.
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left, width: wide, height: open ? high : HEAD, zIndex: open ? 2 : 1, transform: [{ translateY: top }] }}>
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        style={[s.body, { height: high - 36, opacity: lit, transform: [{ translateY: between(lit, -26, 0) }] }]}
      >
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}><Picture qr={qr} size={size} onPress={() => onShow(qr)} onPick={onPick} /></View>
        <Buttons dark qr={qr} onChange={onChange} />
      </Animated.View>
      <Press onPress={() => onPress(qr, open)} accessibilityLabel={qr.name} accessibilityState={{ expanded: open }} to={0.98} style={[s.head, { backgroundColor: toneOf(qr) }]}>
        <T bold size={21} numberOfLines={1} style={{ flex: 1 }}>{qr.name}</T>
        {qr.picture ? (
          <Animated.View style={[s.mini, { opacity: between(lit, 1, 0), transform: [{ scale: between(lit, 1, 0.4) }] }]}>
            <Image source={pictureOf(qr.picture)} fadeDuration={0} resizeMode="contain" style={{ width: 36, height: 36 }} />
          </Animated.View>
        ) : <Animated.View style={{ opacity: between(lit, 1, 0) }}><T size={16} color="#ffd9bd">Needs its picture</T></Animated.View>}
      </Press>
    </Animated.View>
  );
});

// ---------- swipe ----------

const GAP = 10;

function Swipe({ qrs, index, onOpen, ...does }: ViewProps) {
  const { width } = useSize();
  const wide = width - 44;
  const step = wide + GAP;
  const [high, setHigh] = useState(0);
  const x = useAnimatedValue(index * step);
  const list = useRef<FlatListInstance>(null);
  const moved = useStable((i: number) => onOpen(qrs[i].id));
  const focus = useFocus(index, (v) => Math.min(qrs.length - 1, Math.max(0, Math.round(v / step))), moved);
  const follow = useRef(Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })).current;
  useEffect(() => {
    const id = x.addListener(({ value }) => focus.report(value));
    return () => x.removeListener(id);
  }, []);
  const go = useStable((i: number, animated: boolean) => {
    focus.fly(i, i * step);
    list.current?.scrollToOffset({ offset: i * step, animated });
  });
  // When one is added or removed, its page comes to the front.
  const ids = qrs.map((q) => q.id).join();
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) setTimeout(() => go(index, true), 50);
    first.current = false;
  }, [ids]);
  const turn = useStable((i: number) => {
    if (i === index) return;
    go(i, true);
    onOpen(qrs[i].id);
  });
  const size = Math.min(wide - 18, high - 196);

  return (
    <View style={{ flex: 1 }}>
      {qrs.length > 1 && <Names qrs={qrs} index={index} x={x} step={step} width={width} onTurn={turn} />}
      <View style={{ flex: 1 }} onLayout={(e) => setHigh(e.nativeEvent.layout.height)}>
        {high > 0 && (
          <Animated.FlatList
            ref={list}
            horizontal
            data={qrs}
            keyExtractor={(q) => q.id}
            renderItem={({ item, index: i }) => <Page qr={item} i={i} front={i === index} x={x} step={step} wide={wide} size={size} high={high - 20} onTurn={turn} {...does} />}
            getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
            initialScrollIndex={index}
            initialNumToRender={2}
            windowSize={5}
            removeClippedSubviews={false}
            snapToInterval={step}
            decelerationRate="fast"
            disableIntervalMomentum
            showsHorizontalScrollIndicator={false}
            overScrollMode="never"
            scrollEventThrottle={16}
            onScroll={follow}
            onScrollBeginDrag={focus.land}
            contentContainerStyle={{ paddingRight: width - step, paddingTop: 8 }}
          />
        )}
      </View>
    </View>
  );
}

/** Goes from `far` to `near` and back while page `i` passes the front. */
const passing = (x: Animated.Value, i: number, step: number, far: number, near: number) =>
  x.interpolate({ inputRange: [(i - 1) * step, i * step, (i + 1) * step], outputRange: [far, near, far], extrapolate: 'clamp' });

const Page = memo(function Page({ qr, i, front, x, step, wide, size, high, onTurn, onShow, onChange, onPick }: Does & {
  qr: Qr; i: number; front: boolean; x: Animated.Value; step: number; wide: number; size: number; high: number; onTurn: (i: number) => void;
}) {
  const look = useMemo(() => ({ opacity: passing(x, i, step, 0.5, 1), transform: [{ scale: passing(x, i, step, 0.95, 1) }] }), [x, i, step]);
  return (
    <Animated.View style={[s.page, { width: wide, height: high, backgroundColor: toneOf(qr) }, look]}>
      <View style={[s.white, { height: size }]}><Picture qr={qr} size={size} onPress={() => onShow(qr)} onPick={onPick} /></View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <T bold size={42} numberOfLines={1} adjustsFontSizeToFit style={{ textAlign: 'center' }}>{qr.name}</T>
        <T size={16} color="#f3ead9" style={{ textAlign: 'center', marginTop: 4 }}>{qr.picture ? 'Tap the QR to make it bigger' : 'Restored without its picture'}</T>
      </View>
      <Buttons qr={qr} onChange={onChange} />
      {!front && <Pressable onPress={() => onTurn(i)} accessibilityRole="button" accessibilityLabel={`Go to ${qr.name}`} style={StyleSheet.absoluteFill} />}
    </Animated.View>
  );
});

/** The names on top. Their colour follows the finger. */
function Names({ qrs, index, x, step, width, onTurn }: { qrs: Qr[]; index: number; x: Animated.Value; step: number; width: number; onTurn: (i: number) => void }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const places = useRef(new Map<string, { x: number; width: number }>());
  const center = useStable((animated: boolean) => {
    const p = places.current.get(qrs[index].id);
    if (p) scroll.current?.scrollTo({ x: Math.max(0, p.x + p.width / 2 - width / 2), animated });
  });
  useEffect(() => center(true), [index]);
  return (
    <View style={{ height: 46 }}>
      <ScrollView ref={scroll} horizontal overScrollMode="never" showsHorizontalScrollIndicator={false} onContentSizeChange={() => setTimeout(() => center(false), 60)} contentContainerStyle={{ paddingHorizontal: 12, alignItems: 'center' }} accessibilityRole="tablist">
        {qrs.map((q, i) => (
          <Tap
            key={q.id}
            onPress={() => onTurn(i)}
            onLayout={(e) => places.current.set(q.id, e.nativeEvent.layout)}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === index }}
            accessibilityLabel={q.name}
            style={s.chip}
          >
            <T size={18} color={C.soft}>{q.name}</T>
            <Animated.View style={[StyleSheet.absoluteFill, s.lit, { opacity: passing(x, i, step, 0, 1) }]}><T bold size={18} color={C.onPeach} numberOfLines={1}>{q.name}</T></Animated.View>
          </Tap>
        ))}
      </ScrollView>
    </View>
  );
}

// ---------- beside the title ----------

const VIEWS = [['wallet', 'Wallet'], ['swipe', 'Swipe']] as const;

/** Wallet or Swipe. The peach part moves first; the page behind it is laid out again right after, where it can't make it stutter. */
export function QrViewSwitch({ view, onView }: { view: View_; onView: (view: View_) => void }) {
  const { width } = useSize();
  const half = width < 345 ? 50 : 58;
  const [picked, setPicked] = useState(view);
  const right = useSwitch(picked === 'swipe', [420]);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pick = (v: View_) => {
    setPicked(v);
    clearTimeout(later.current);
    later.current = setTimeout(() => { if (v !== view) onView(v); }, 60);
  };
  return (
    <View style={s.switch} accessibilityRole="radiogroup">
      <Animated.View style={[s.thumb, { width: half, transform: [{ translateX: between(right, 0, half) }] }]} />
      {VIEWS.map(([id, name]) => (
        <Pressable key={id} onPress={() => pick(id)} hitSlop={{ top: 7, bottom: 7 }} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: picked === id }} style={[s.half, { width: half }]}>
          <T maxFontSizeMultiplier={1} size={16} color={C.soft}>{name}</T>
          <Animated.View style={[StyleSheet.absoluteFill, s.half, { opacity: id === 'swipe' ? right : between(right, 1, 0) }]}><T maxFontSizeMultiplier={1} bold size={16} color={C.onPeach}>{name}</T></Animated.View>
        </Pressable>
      ))}
    </View>
  );
}

// ---------- full screen, for scanning ----------

export function QrFull({ qr, onClose }: { qr: Qr | null; onClose: () => void }) {
  const { width, height } = useSize();
  const { value, shown } = usePage(!!qr, [420, OUT], [180, IN]);
  const kept = useKept(qr);
  const on = !!qr;
  useBack(on, onClose);
  useEffect(() => {
    if (!on) return;
    phone.bright(true).catch(() => {});
    return () => void phone.bright(false).catch(() => {});
  }, [on]);
  if (!shown || !kept?.picture) return null;
  const size = Math.min(width - 12, height - 240);
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: value }]}>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={`${kept.name} QR, full screen. Close`} style={s.full}>
        <Animated.Image source={pictureOf(kept.picture)} fadeDuration={0} resizeMode="contain" style={{ width: size, height: size, transform: [{ scale: between(value, 0.84, 1) }] }} />
        <T bold size={38} color="#14100c" numberOfLines={1} adjustsFontSizeToFit style={{ paddingHorizontal: 20 }}>{kept.name}</T>
        <T size={17} color="#6b6158" style={{ marginTop: 8 }}>The screen is at its brightest. Tap to close.</T>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  none: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 40, paddingBottom: 40 },
  again: { alignItems: 'center', justifyContent: 'center', gap: 14, borderWidth: 2, borderStyle: 'dashed', borderColor: '#8a6a4e', borderRadius: 14, backgroundColor: '#fff' },
  buttons: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 18, borderRadius: 24 },
  head: { height: HEAD, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 18, paddingRight: 10, borderRadius: 16 },
  mini: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#fff' },
  body: { position: 'absolute', left: 0, right: 0, top: 36, paddingTop: HEAD + 2 - 36, alignItems: 'center', borderBottomLeftRadius: 20, borderBottomRightRadius: 20, backgroundColor: '#fff' },
  page: { marginLeft: 12, marginRight: GAP - 12, padding: 9, paddingBottom: 20, borderRadius: 24 },
  white: { alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#fff', overflow: 'hidden' },
  chip: { height: 38, justifyContent: 'center', paddingHorizontal: 16 },
  lit: { alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: C.peach },
  switch: { flexDirection: 'row', padding: 2, borderRadius: 17, backgroundColor: '#2a251e' },
  half: { height: 30, alignItems: 'center', justifyContent: 'center' },
  thumb: { position: 'absolute', left: 2, top: 2, height: 30, borderRadius: 15, backgroundColor: C.peach },
  full: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
