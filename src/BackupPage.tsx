// Backup and restore: when the last one was made, a new one, sending one away, and putting one back.
import { memo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { File } from 'expo-file-system';
import { KEEP, backUpNow, listBackups, openBackup, pickBackup, restoreBackup, sendBackup, useBackup } from './backup.ts';
import type { Listed } from './backup.ts';
import type { Backup } from './backupFile.ts';
import { monthTitle, when } from './logic.ts';
import { useKept } from './motion.ts';
import { once, phone } from './phone.ts';
import { Row } from './Settings.tsx';
import type { Store } from './store.ts';
import { Bar, Button, C, Drawer, Icon, Link, Roll, Say, T, Tap } from './ui.tsx';

/** ", with 3 loans and 1 QR" */
function holds({ loans, qrs }: Backup['data']) {
  const all = ([[loans.length, 'loan'], [qrs.length, 'QR']] as const).filter(([n]) => n > 0).map(([n, one]) => `${n} ${one}${n === 1 ? '' : 's'}`);
  return all.length ? `, with ${all.join(' and ')}` : '';
}

export const BackupPage = memo(function BackupPage({ store, onRestored, onClose }: { store: Store; onRestored: (b: Backup) => void; onClose: () => void }) {
  const { made, failed } = useBackup(store);
  const [ask, setAsk] = useState<Listed[] | Backup | string | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = useKept(ask);

  const pick = once(async () => {
    const b = await pickBackup();
    if (b) setAsk(b);
  });
  /** The newest ones to choose from. Without any, straight to the phone's files. */
  const choose = async () => {
    const list = await listBackups();
    if (list.length) setAsk(list.slice(0, 5));
    else pick();
  };
  const close = () => { if (!busy) setAsk(null); };
  const restore = async (b: Backup) => {
    setBusy(true);
    const problem = await restoreBackup(store, b);
    setBusy(false);
    if (problem) setAsk(problem);
    else onRestored(b);
  };

  return (
    <View style={{ flex: 1 }}>
      <Bar title="Backup and restore" onBack={onClose} />
      <ScrollView overScrollMode="never" showsVerticalScrollIndicator={false}>
        <View style={s.last} accessibilityLiveRegion="polite">
          <View style={s.number} accessible accessibilityLabel={made ? `Backup number ${made.number}` : 'No backup yet'}>
            <T bold size={20} style={{ flex: 1 }}>{made ? 'Backup number' : 'No backup yet'}</T>
            {made && <Roll text={String(made.number)} size={44} />}
          </View>
          <Say size={16} color={failed ? C.lateSoft : '#e4ead9'} style={{ lineHeight: 21 }}>
            {failed ? 'The last try didn’t work. Check that the phone has free space.' : made ? `Made ${when(made.saved)}` : 'The first one is made a few seconds after the app opens.'}
          </Say>
          <Button label="Back up now" onPress={() => backUpNow(store)} style={{ marginTop: 14 }} />
        </View>
        <T size={16} color={C.soft} style={s.quiet}>
          A new one is made every day you open the app, and it’s kept up to date when you leave. The newest {KEEP} are in your phone’s files, in {phone.folder}.
        </T>
        <Row title="Send a copy" about="To Google Drive, Messenger or another phone" onPress={() => sendBackup(store)}><Icon name="share" size={24} color={C.soft} /></Row>
        <Row title="Restore a backup" about="Go back to an earlier day, or bring your budget to a new phone" onPress={choose}><Icon name="forward" size={24} color={C.soft} /></Row>
        <T size={16} color={C.soft} style={s.quiet}>Saved QRs are in the backup by name, without their pictures. Backups aren’t locked: anyone you send one to can read it.</T>
      </ScrollView>
      <Drawer on={ask !== null} onClose={close}>
        {Array.isArray(shown) ? (
          <>
            <T bold size={24} accessibilityRole="header" style={{ marginBottom: 8 }}>Which backup?</T>
            {shown.map((b) => (
              <Tap key={b.uri} onPress={async () => setAsk(await openBackup(new File(b.uri)))} accessibilityLabel={`Backup number ${b.number}, ${when(b.saved)}`} style={s.choice}>
                <T bold size={20} style={{ minWidth: 42 }}>{b.number}</T>
                <T size={18} style={{ flex: 1 }}>{when(b.saved).replace(/^t/, 'T')}</T>
                <Icon name="forward" size={22} color={C.soft} />
              </Tap>
            ))}
            <Link center label="Pick a file instead" onPress={pick} />
          </>
        ) : typeof shown === 'string' ? (
          <>
            <T bold size={22} style={{ lineHeight: 28 }}>{shown}</T>
            <Button label="Pick another one" onPress={pick} style={{ marginTop: 18 }} />
            <Link center label="Close" onPress={close} />
          </>
        ) : shown && (
          <>
            <T bold size={24} accessibilityRole="header">Restore backup number {shown.number}?</T>
            <T size={18} style={s.about}>
              {shown.data.settings!.name}’s budget from {monthTitle(shown.data.settings!.first_month)} on{holds(shown.data)}. Saved {when(shown.saved)}.
            </T>
            <T size={18} color={C.soft} style={s.about}>It replaces everything in the app now. What’s here is backed up first, so you can go back.</T>
            <Button label={busy ? 'Restoring…' : 'Restore'} disabled={busy} onPress={() => restore(shown)} style={{ marginTop: 18 }} />
            <Link center label="Cancel" onPress={close} />
          </>
        )}
      </Drawer>
    </View>
  );
});

const s = StyleSheet.create({
  last: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 18, backgroundColor: C.green },
  number: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  about: { marginTop: 8, lineHeight: 24 },
  choice: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: '#3a332b' },
  quiet: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, lineHeight: 22 },
});
