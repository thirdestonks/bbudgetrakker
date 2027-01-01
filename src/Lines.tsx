// Add, rename, move and hide lines.
import { memo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { Line, LineType } from './logic.ts';
import { Bar, C, FONT, Icon, Link, MOST, T, Tap } from './ui.tsx';

type Props = {
  lines: Line[];
  onAdd: (type: LineType) => string;
  onRename: (id: string, name: string) => void;
  onSwap: (a: Line, b: Line) => void;
  onHide: (id: string, hidden: boolean) => void;
  onClose: () => void;
};

export const Lines = memo(function Lines({ lines, onAdd, onRename, onSwap, onHide, onClose }: Props) {
  const [added, setAdded] = useState('');
  const hidden = lines.filter((l) => l.hidden);

  const block = (type: LineType, title: string, head: string, color: string, addLabel: string) => {
    const list = lines.filter((l) => l.type === type && !l.hidden);
    return (
      <>
        <View style={[s.head, { backgroundColor: head }]}><T bold>{title}</T></View>
        {list.map((l, i) => (
          <View key={l.id} style={[s.line, { backgroundColor: color }]}>
            <Name line={l} isNew={l.id === added} onRename={onRename} />
            <Tap onPress={() => onSwap(l, list[i - 1])} disabled={i === 0} accessibilityLabel={`Move ${l.name} up`} style={s.move}><Icon name="up" size={22} color={C.soft} /></Tap>
            <Tap onPress={() => onSwap(l, list[i + 1])} disabled={i === list.length - 1} accessibilityLabel={`Move ${l.name} down`} style={s.move}><Icon name="down" size={22} color={C.soft} /></Tap>
            <Tap onPress={() => onHide(l.id, true)} accessibilityLabel={`Hide ${l.name}`} style={s.hide}><T color={C.soft}>Hide</T></Tap>
          </View>
        ))}
        <Link label={addLabel} onPress={() => setAdded(onAdd(type))} />
      </>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Bar title="Lines" onBack={onClose} />
      <ScrollView keyboardShouldPersistTaps="handled" overScrollMode="never" showsVerticalScrollIndicator={false}>
        {block('income', 'Income', C.greenLit, C.green, '+ Add an income line')}
        {block('expense', 'Expenses', C.maroonLit, C.maroon, '+ Add an expense line')}
        {hidden.length > 0 && (
          <>
            <View style={s.head}><T bold>Hidden</T></View>
            {hidden.map((l) => (
              <View key={l.id} style={s.line}>
                <T color={C.soft} numberOfLines={1} style={{ flex: 1, paddingLeft: 16 }}>{l.name}</T>
                <Tap onPress={() => onHide(l.id, false)} accessibilityLabel={`Show ${l.name}`} style={s.hide}><T color={C.peach}>Show</T></Tap>
              </View>
            ))}
          </>
        )}
        <T size={16} color={C.soft} style={s.quiet}>Tap a name to change it. Hiding a line keeps its old amounts, so past balances stay the same.</T>
      </ScrollView>
    </View>
  );
});

/** Only the name being changed is a real text box: those take a phone long to make, and a page full of them opened late. */
function Name({ line, isNew, onRename }: { line: Line; isNew: boolean; onRename: Props['onRename'] }) {
  const [typing, setTyping] = useState(isNew);
  const [text, setText] = useState(line.name);
  // Saved while typing, so leaving halfway never loses the new name.
  const change = (t: string) => {
    setText(t);
    if (t.trim()) onRename(line.id, t.trim());
  };
  if (!typing)
    return (
      <Pressable onPress={() => setTyping(true)} accessibilityRole="button" accessibilityLabel={`Name of ${line.name}`} style={[s.name, { justifyContent: 'center' }]}>
        <T size={18} numberOfLines={1}>{line.name}</T>
      </Pressable>
    );
  return (
    <TextInput
      value={text}
      onChangeText={change}
      onEndEditing={() => {
        setText(line.name); // a blank name goes back to what it was
        setTyping(false);
      }}
      autoFocus
      selectTextOnFocus={isNew}
      maxLength={24}
      maxFontSizeMultiplier={MOST}
      returnKeyType="done"
      selectionColor={C.peach}
      cursorColor={C.peach}
      accessibilityLabel={`Name of ${line.name}`}
      style={[s.name, s.letters]}
    />
  );
}

const s = StyleSheet.create({
  head: { height: 36, justifyContent: 'center', paddingHorizontal: 16 },
  line: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.42)' },
  name: { flex: 1, height: 48, paddingLeft: 16, paddingRight: 6 },
  letters: { paddingVertical: 0, color: '#fff', fontSize: 18, ...FONT.medium },
  move: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  hide: { minWidth: 62, height: 48, alignItems: 'center', justifyContent: 'center', paddingRight: 8 },
  quiet: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24, lineHeight: 22 },
});
