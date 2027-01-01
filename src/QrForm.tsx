// Adding a QR, or changing one. The gallery opens first, then this: the QR that was cut out of the picture, and its name.
import { useEffect, useState } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import { sameName } from './logic.ts';
import type { Qr } from './logic.ts';
import { between, useReplay } from './motion.ts';
import { keepPicture, pictureOf } from './qr.ts';
import { Button, C, Input, Link, Press, T, useSize } from './ui.tsx';

/** `from` is the picture that was just picked, `name` what was already typed. */
export type QrEdit = { n: number; qr?: Qr; name?: string; from?: string };

const BANKS = ['Landbank', 'MariBank', 'GCash', 'Maya', 'BPI', 'BDO', 'UnionBank', 'GoTyme'];

export function QrForm({ edit: { qr, from, ...edit }, qrs, keyboard, onPick, onSave, onRemove }: {
  edit: QrEdit; qrs: Qr[]; keyboard: number;
  onPick: (qr: Qr | undefined, name: string) => void; onSave: (name: string, picture: string | null, qr?: Qr) => void; onRemove: (qr: Qr) => void;
}) {
  const { height } = useSize();
  const [name, setName] = useState(edit.name ?? qr?.name ?? '');
  const [kept, setKept] = useState<{ name: string; found: boolean } | 'failed' | null>(null);
  useEffect(() => {
    if (!from) return;
    let here = true;
    keepPicture(from).then((k) => here && setKept(k), () => here && setKept('failed'));
    return () => { here = false; };
  }, [from]);

  const cut = kept && kept !== 'failed' ? kept : null;
  const picture = from ? cut?.name ?? null : qr?.picture ?? null;
  const whole = cut?.found === false;
  const free = qr ? [] : BANKS.filter((b) => !qrs.some((q) => sameName(q.name, b))).slice(0, 4);
  const size = keyboard ? Math.min(150, Math.max(70, height - keyboard - 400)) : 200;
  const ready = name.trim() !== '' && (!from || !!cut);
  const save = () => onSave(name.trim(), picture, qr);

  let say = '';
  if (kept === 'failed') say = 'This picture can’t be opened. Pick another one.';
  else if (whole) say = 'No QR was found in this picture. Pick another one, or keep the whole picture.';
  else if (from) say = cut ? 'Found the QR. Everything around it is cut off.' : 'Looking for the QR…';

  return (
    <>
      <T bold size={24} accessibilityRole="header">{qr ? (from ? 'New picture' : 'Change') : 'Whose QR is this?'}</T>
      {say !== '' && <T size={17} color={kept === 'failed' || whole ? C.lateSoft : C.soft} accessibilityLiveRegion="polite" style={{ marginTop: 5, minHeight: 22, lineHeight: 22 }}>{say}</T>}
      {(from || picture) && kept !== 'failed' && (
        <View style={[s.picture, { width: size, height: size }]}>
          {from && !cut && <Image source={{ uri: from }} fadeDuration={0} resizeMode="cover" style={StyleSheet.absoluteFill} />}
          {picture && <Landing key={picture} name={picture} size={size} moves={!!from} />}
        </View>
      )}
      <Input value={name} onChangeText={setName} placeholder="Name, like Landbank" accessibilityLabel="Name" maxLength={24} autoCapitalize="words" returnKeyType="done" style={{ marginTop: 16 }} />
      {free.length > 0 && (
        <View style={s.chips}>
          {free.map((b) => (
            <Press key={b} onPress={() => setName(b)} accessibilityLabel={`Use the name ${b}`} hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, sameName(name, b) && { backgroundColor: C.peach }]}>
              <T size={16} color={sameName(name, b) ? C.onPeach : '#fff'}>{b}</T>
            </Press>
          ))}
        </View>
      )}
      <Button label={whole ? 'Keep the whole picture' : 'Save'} disabled={!ready} onPress={save} style={{ marginTop: 16 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        {(qr || whole || kept === 'failed') && <Link label={from ? 'Pick another picture' : 'New picture'} onPress={() => onPick(qr, name)} />}
        {qr && !from && <Link label="Remove" color={C.lateSoft} onPress={() => onRemove(qr)} />}
      </View>
    </>
  );
}

/** What was cut out lands in the box, so it's clear that it's only that part. */
function Landing({ name, size, moves }: { name: string; size: number; moves: boolean }) {
  const { value } = useReplay(name, [560], moves);
  return <Animated.Image source={pictureOf(name)} fadeDuration={0} resizeMode="contain" style={{ width: size, height: size, opacity: value, transform: [{ scale: between(value, 0.55, 1) }] }} />;
}

const s = StyleSheet.create({
  picture: { alignSelf: 'center', marginTop: 16, borderRadius: 16, overflow: 'hidden', backgroundColor: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { height: 38, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 19, backgroundColor: '#421111' },
});
