// Check for Updates: asks the places in updates.json for their newest version and downloads it.
// Each place has a latest.json next to the app file. `npm run apk` makes both.
import { useSyncExternalStore } from 'react';
import { nativeApplicationVersion, nativeBuildVersion } from 'expo-application';
import { File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';
import places from '../updates.json';

export const VERSION = nativeApplicationVersion ?? '';
/** Goes up by one with every version. Android and this check both go by it. */
const CODE = Number(nativeBuildVersion);

const PLACES = [places.online, ...places.laptop.map((host) => `http://${host}:${places.port}`)];
const PATIENCE = 6000;

type Latest = { version: string; code: number; size: number; url: string };
export type Update =
  | { step: 'idle' | 'checking' | 'failed' | 'newest' }
  | { step: 'found' | 'stopped'; next: Latest }
  | { step: 'getting'; next: Latest; got: number }
  | { step: 'ready'; next: Latest; uri: string };

// Kept here and not in the Settings page, so a download goes on when she leaves that page.
let now: Update = { step: 'idle' };
const listeners = new Set<() => void>();
const set = (next: Update) => {
  now = next;
  listeners.forEach((tell) => tell());
};
export const useUpdate = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => now);

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function ask(place: string, signal: AbortSignal): Promise<Latest | null> {
  try {
    const answer = await fetch(`${place}/latest.json`, { signal, headers: { 'Cache-Control': 'no-cache' } });
    const { version, code, file, size } = answer.ok ? await answer.json() : {};
    if (typeof version !== 'string' || typeof code !== 'number' || typeof file !== 'string') return null;
    return { version, code, size: Number(size) || 0, url: `${place}/${encodeURIComponent(file)}` };
  } catch {
    return null; // not there, no internet, or too slow: all the same to her
  }
}

/** All places at once. The first one with something newer ends the wait. */
function askAll() {
  const stop = new AbortController();
  return new Promise<Latest[]>((done) => {
    const answers: Latest[] = [];
    let open = PLACES.length;
    const end = () => done(answers);
    setTimeout(end, PATIENCE);
    for (const place of PLACES)
      ask(place, stop.signal).then((answer) => {
        if (answer) answers.push(answer);
        if (--open === 0 || (answer && answer.code > CODE)) end();
        else if (answer) setTimeout(end, 1500);
      });
  }).finally(() => stop.abort());
}

export async function checkForUpdate() {
  if (now.step === 'checking' || now.step === 'getting') return;
  set({ step: 'checking' });
  const [answers] = await Promise.all([askAll(), wait(900)]); // long enough to see that it really looked
  const best = answers.sort((a, b) => b.code - a.code)[0];
  if (!best) set({ step: 'failed' });
  else set(best.code > CODE ? { step: 'found', next: best } : { step: 'newest' });
}

export async function downloadUpdate(next: Latest) {
  set({ step: 'getting', next, got: 0 });
  try {
    const file = await File.downloadFileAsync(next.url, new File(Paths.cache, 'update.apk'), {
      idempotent: true,
      onProgress: ({ bytesWritten, totalBytes }) => {
        const all = next.size || totalBytes;
        const got = all > 0 ? Math.min(100, Math.floor((bytesWritten / all) * 100)) : 0;
        if (now.step === 'getting' && got > now.got) set({ step: 'getting', next, got });
      },
    });
    if (next.size && file.size !== next.size) throw new Error('The file is not complete');
    set({ step: 'ready', next, uri: file.contentUri });
    install(file.contentUri);
  } catch {
    set({ step: 'stopped', next });
  }
}

/** Hands the file to Android, which asks her before it installs anything. */
export function install(uri: string) {
  startActivityAsync('android.intent.action.VIEW', { data: uri, type: 'application/vnd.android.package-archive', flags: 1 }).catch(() => {});
}

/** When she leaves Settings: an old answer shouldn't still be there the next time. */
export function forgetAnswer() {
  if (now.step === 'failed' || now.step === 'newest') set({ step: 'idle' });
}

/** When she opens Settings: the file of an update that is already in can go. */
export function tidyUp() {
  if (now.step !== 'idle') return;
  try {
    const file = new File(Paths.cache, 'update.apk');
    if (file.exists) file.delete();
  } catch {} // it is in the cache, so Android clears it when it needs the space
}
