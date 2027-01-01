// The pictures of the QR Bank. They are files in the app's own folder; the database only holds their names.
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import type { Qr } from './logic.ts';
import { fileToSend, once, phone } from './phone.ts';

const folder = new Directory(Paths.document, 'qr');
/** Pictures of this session. One can be waiting for its name, so these are left alone when the folder is tidied. */
const fresh = new Set<string>();

export const pictureOf = (name: string) => ({ uri: `${folder.uri.replace(/\/$/, '')}/${name}` });

/** Keeps only the QR of a picture, or the whole picture when no QR is found in it. */
export async function keepPicture(from: string) {
  const name = await phone.cutQr(from, folder.uri, randomUUID());
  fresh.add(name);
  return { name, found: name.endsWith('.png') };
}

/** Clears pictures no QR uses any more. Gives back the QRs whose picture isn't there. */
export function tidyPictures(qrs: Qr[]): Qr[] {
  const used = new Set(qrs.map((q) => q.picture));
  const here = folder.exists ? folder.list() : [];
  for (const file of here) if (file instanceof File && !used.has(file.name) && !fresh.has(file.name)) file.delete();
  const names = new Set(here.map((f) => f.name));
  return qrs.filter((q) => q.picture && !names.has(q.picture));
}

export const sendQr = once(async (q: Qr) => {
  if (!q.picture) return;
  const png = q.picture.endsWith('.png');
  const file = fileToSend(`${q.name.replace(/[\\/:*?"<>|]/g, ' ').trim()} QR${png ? '.png' : '.jpg'}`);
  await new File(folder, q.picture).copy(file);
  await phone.send(file.contentUri, png ? 'image/png' : 'image/jpeg');
});
