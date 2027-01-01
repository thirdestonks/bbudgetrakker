// How things move. Only place, size and opacity change, and the phone's own drawing thread runs it,
// so it stays smooth while the app is busy saving.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, useAnimatedValue } from 'react-native';
import type { EasingFunction } from 'react-native';

/** Quick start, soft landing: for everything that arrives. */
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
/** Slow start, quick end: for everything that leaves. */
export const IN = Easing.bezier(0.5, 0, 0.9, 0.4);
export const SOFT = Easing.bezier(0.25, 1, 0.5, 1);

// When the phone is set to show less movement, everything goes straight to where it ends.
let calm = false;
AccessibilityInfo.isReduceMotionEnabled().then((on) => { calm = on; }, () => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => { calm = on; });

export type Way = [ms: number, easing?: EasingFunction, delay?: number];

export function move(value: Animated.Value, toValue: number, [duration, easing = OUT, delay = 0]: Way, done?: (end: { finished: boolean }) => void) {
  Animated.timing(value, { toValue, easing, useNativeDriver: true, ...(calm ? { duration: 0 } : { duration, delay }) }).start(done);
}

/** Repeats from 0 to 1 until the returned function is called. */
export function repeat(value: Animated.Value, duration: number, easing: EasingFunction) {
  if (calm) return () => {};
  value.setValue(0);
  const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: true }));
  loop.start();
  return () => loop.stop();
}

type Moving = Animated.Value | Animated.AnimatedInterpolation<number>;
export function between(value: Moving, from: number, to: number): Animated.AnimatedInterpolation<number>;
export function between(value: Moving, from: string, to: string): Animated.AnimatedInterpolation<string>;
export function between(value: Moving, from: number | string, to: number | string) {
  return (value as Animated.Value).interpolate({ inputRange: [0, 1], outputRange: [from, to] as number[] });
}

/** Glides to 1 when `on` turns true and to 0 when it turns false. */
export function useSwitch(on: boolean, go: Way, back: Way = go) {
  const value = useAnimatedValue(on ? 1 : 0);
  const was = useRef(on);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    move(value, on ? 1 : 0, on ? go : back);
  }, [on]);
  return value;
}

/** For something that slides in and out: `shown` stays true until it has slid away. */
export function usePage(on: boolean, go: Way, back: Way, startOpen = on) {
  const value = useAnimatedValue(startOpen ? 1 : 0);
  const was = useRef(startOpen);
  const [left, setLeft] = useState(!on);
  if (on && left) setLeft(false);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    move(value, on ? 1 : 0, on ? go : back, ({ finished }) => { if (finished && !on) setLeft(true); });
  }, [on]);
  return { value, shown: on || !left };
}

/**
 * Goes from 0 to 1 again every time `key` changes; `was` is the key before that.
 * The new value is made while drawing, so nothing flashes at its end place before it starts to move.
 */
export function useReplay<K>(key: K, way: Way, first = false) {
  const run = useRef<{ key: K; was: K; value: Animated.Value; waiting: boolean } | null>(null);
  if (!run.current) run.current = { key, was: key, value: new Animated.Value(first && !calm ? 0 : 1), waiting: first };
  else if (run.current.key !== key) run.current = { key, was: run.current.key, value: new Animated.Value(calm ? 1 : 0), waiting: true };
  const now = run.current;
  useEffect(() => {
    if (!now.waiting) return;
    now.waiting = false;
    move(now.value, 1, way);
  }, [now]);
  return now;
}

/** The last thing it was, so it can still be drawn while it slides away. */
export function useKept<T>(value: T | null) {
  const kept = useRef(value);
  if (value !== null) kept.current = value;
  return kept.current;
}

/** While `hidden`, a new value only comes through once things have been quiet for `ms`: nobody sees it, and drawing it would make what does move stutter. */
export function useLater<T>(value: T, hidden: boolean, ms: number) {
  const [, redraw] = useState(0);
  const shown = useRef(value);
  if (!hidden) shown.current = value;
  useEffect(() => {
    if (shown.current === value) return;
    const t = setTimeout(() => {
      shown.current = value;
      redraw((n) => n + 1);
    }, ms);
    return () => clearTimeout(t);
  }, [value]);
  return shown.current;
}

/** The same function every time, so a screen that gets it isn't drawn again for nothing. */
export function useStable<A extends unknown[], R>(fn: (...args: A) => R) {
  const latest = useRef(fn);
  latest.current = fn;
  return useRef((...args: A) => latest.current(...args)).current;
}

/** The old one as long as nothing in it changed, so a screen that gets it isn't drawn again for nothing. */
export const same = <T>(old: T, now: T) => (JSON.stringify(old) === JSON.stringify(now) ? old : now);
export function useSame<T>(value: T) {
  const kept = useRef(value);
  return (kept.current = same(kept.current, value));
}
