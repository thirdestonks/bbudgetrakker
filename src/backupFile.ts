// What is inside a backup file, and the checks before one is used. No imports with side effects, so the tests run in plain Node.
import type { Data } from './logic.ts';

const APP = 'BBudgeTrakker';
/** Only goes up when a file can no longer be read by the versions before it. */
const FORMAT = 1;

export type Backup = { number: number; saved: string; data: Data };

/** 2027-01-15_backup-12_BBudgeTrakker.json. The date comes first, because the phone's file picker cuts long names off. */
export const backupName = (date: string, number: number) => `${date}_backup-${number}_${APP}.json`;
export const numberIn = (name: string) => Number(name.match(/_backup-(\d+)_/)?.[1] ?? NaN);

/** The names of the saved QRs go along, their pictures don't. */
const packed = ({ qrs, ...data }: Data) => ({ ...data, qrs: qrs.map(({ id, name, position }) => ({ id, name, position })) });

export const writeBackup = (data: Data, number: number, saved: string) =>
  JSON.stringify({ app: APP, format: FORMAT, number, saved, data: packed(data) }, null, 1);

/** A short code that is different as soon as anything in the budget is. */
export function printOf(data: Data) {
  const text = JSON.stringify(packed(data));
  let a = 5381, b = 52711;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = (Math.imul(a, 33) ^ c) >>> 0;
    b = (Math.imul(b, 31) + c) >>> 0;
  }
  return `${text.length}-${a.toString(36)}-${b.toString(36)}`;
}

// ---------- reading one ----------

type Check = (v: unknown) => boolean;
const text: Check = (v) => typeof v === 'string';
const whole: Check = (v) => Number.isSafeInteger(v);
const month: Check = (v) => typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const date: Check = (v) => typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
const one = (...of: unknown[]): Check => (v) => of.includes(v);
const list = (each: Check): Check => (v) => Array.isArray(v) && v.every(each);
const row = (shape: Record<string, Check>): Check => (v) =>
  typeof v === 'object' && v !== null && Object.entries(shape).every(([key, ok]) => ok((v as Record<string, unknown>)[key]));

const DATA = row({
  settings: row({ name: text, starting_balance: whole, first_month: month, view: one('side', 'long'), remind: one(0, 1), qr_view: one('wallet', 'swipe') }),
  lines: list(row({ id: text, name: text, type: one('income', 'expense'), position: whole, hidden: one(0, 1) })),
  entries: list(row({ id: text, line_id: text, month, amount: whole })),
  notes: list(row({ line_id: text, month, text })),
  loans: list(row({ id: text, line_id: text, amount: whole, due_day: whole, next_due: date, payments_left: whole, paid: list(row({ due: date, month, entry: text })) })),
  repeats: list(row({ line_id: text, month, amounts: (v) => v === null || list(whole)(v) })),
  qrs: list(row({ id: text, name: text, position: whole })),
});

export const NOT_OURS = 'This isn’t a BBudgeTrakker backup.';
export const DAMAGED = 'This backup is damaged, so it can’t be used. Pick another one.';
export const TOO_NEW = 'This backup was made by a newer version of the app. Update the app first, then restore it.';

/** The backup in a file, or why it can't be used. Nothing that passes here can leave the app with a budget it can't open. */
export function readBackup(file: string): Backup | string {
  let b: { app?: unknown; format?: unknown; number?: unknown; saved?: unknown; data?: unknown } | null;
  try {
    b = JSON.parse(file.replace(/^\uFEFF/, ''));
  } catch {
    return file.includes(`"${APP}"`) ? DAMAGED : NOT_OURS; // cut off halfway, or something else altogether
  }
  if (b?.app !== APP) return NOT_OURS;
  if (typeof b.format === 'number' && b.format > FORMAT) return TOO_NEW;
  if (b.format !== FORMAT || !whole(b.number) || typeof b.saved !== 'string' || isNaN(Date.parse(b.saved)) || !DATA(b.data)) return DAMAGED;
  return { number: b.number as number, saved: b.saved, data: b.data as Data };
}
