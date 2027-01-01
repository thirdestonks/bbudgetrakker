// Backups: makes them, hands one to another app, and puts one back. What is inside a file is in backupFile.ts.
//
// Every day the app is used gets its own file, with the next number. What changes later that day goes into the same file.
// A backup made by hand, or right before restoring another one, always gets its own number and is never written over.
import { useSyncExternalStore } from 'react';
import { File } from 'expo-file-system';
import { DAMAGED, NOT_OURS, backupName, numberIn, printOf, readBackup, writeBackup } from './backupFile.ts';
import type { Backup } from './backupFile.ts';
import { dateOf } from './logic.ts';
import { fileToSend, once, phone } from './phone.ts';
import type { Made, Store } from './store.ts';

export const KEEP = 30;
/** Where the phone's file picker opens. It is only a suggestion: if the folder isn't there, it opens where it was last. */
const FOLDER = `content://com.android.externalstorage.documents/document/primary%3A${encodeURIComponent(phone.folder)}`;

// Kept here and not in a page, because a backup also runs when no page shows it.
type State = { made: Made | null; failed: boolean };
let now: State | null = null;
const listeners = new Set<() => void>();
const set = (next: State) => {
  now = next;
  listeners.forEach((tell) => tell());
};
const listen = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const useBackup = (store: Store) => useSyncExternalStore(listen, () => (now ??= { made: store.made(), failed: false }));

let queue: Promise<unknown> = Promise.resolve();

function make(store: Store, auto: boolean) {
  const run = queue.then(async () => {
    const data = store.load();
    if (!data.settings) return;
    const last = store.made();
    const date = new Date();
    const day = dateOf(date);
    const print = printOf(data);
    const today = last?.day === day;
    if (auto && today && last.print === print) return; // it has everything already
    const number = auto && today && last.auto ? last.number : (last?.number ?? 0) + 1;
    const made: Made = { number, day, saved: date.toISOString(), print, auto: auto ? 1 : 0 };
    await phone.backup(backupName(day, number), writeBackup(data, number, made.saved), KEEP);
    store.setMade(made);
    set({ made, failed: false });
  });
  queue = run.catch(() => set({ made: store.made(), failed: true }));
  return run;
}

/** When the app opens and when it is left. Does nothing if today's backup is up to date. */
export const backUpToday = (store: Store) => void make(store, true).catch(() => {});
export const backUpNow = once((store: Store) => make(store, false));

export const sendBackup = once(async (store: Store) => {
  await make(store, true);
  const made = store.made();
  if (!made) return;
  const file = fileToSend(backupName(made.day, made.number));
  file.write(writeBackup(store.load(), made.number, made.saved));
  await phone.send(file.contentUri, 'application/json');
});

/** One to choose from in the app. */
export type Listed = { uri: string; number: number; saved: string };
export const listBackups = async (): Promise<Listed[]> =>
  (await phone.backups().catch(() => [])).map((b) => ({ uri: b.uri, number: numberIn(b.name), saved: new Date(b.seconds * 1000).toISOString() })).filter((b) => b.number > 0);

/** The backup in a file, or why it can't be used. */
export async function openBackup(file: File): Promise<Backup | string> {
  try {
    return (file.size ?? 0) > 20_000_000 ? NOT_OURS : readBackup(await file.text());
  } catch {
    return 'This file can’t be opened. Pick another one.';
  }
}
/** With the phone's own file picker, for one from another phone or from before the app was installed again. Null when nothing was picked. */
export async function pickBackup(): Promise<Backup | string | null> {
  const { canceled, result } = await File.pickFileAsync({ initialUri: FOLDER, mimeTypes: '*/*' });
  return canceled ? null : openBackup(result);
}

/** Puts a backup in place of what is in the app, which is backed up first. Gives back why it didn't work, or nothing. */
export async function restoreBackup(store: Store, b: Backup): Promise<string | undefined> {
  try {
    await make(store, false);
  } catch {
    return 'What’s in the app now couldn’t be backed up first, so nothing was changed. Check that the phone has free space.';
  }
  try {
    store.restore(b.data);
  } catch {
    return DAMAGED;
  }
  const last = store.made();
  const made = { number: Math.max(b.number, last?.number ?? 0), day: last?.day ?? dateOf(new Date(b.saved)), saved: last?.saved ?? b.saved, print: '', auto: 0 };
  store.setMade(made);
  set({ made, failed: false });
}
