// The app's own Android part, in modules/phone.
import { requireNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';

export const phone = requireNativeModule<{
  /** where backups are, as the phone's Files app shows it */
  folder: string;
  sendApp(): Promise<void>;
  send(file: string, type: string): Promise<void>;
  backup(name: string, text: string, keep: number): Promise<void>;
  /** the ones this app made itself, newest first */
  backups(): Promise<{ uri: string; name: string; seconds: number }[]>;
  /** null when nothing was picked */
  pickPicture(): Promise<string | null>;
  /** the name of the new file: .png is a QR that was cut out, .jpg the whole picture because no QR was found */
  cutQr(picture: string, folder: string, id: string): Promise<string>;
  bright(on: boolean): Promise<void>;
}>('Phone');

/** A new file to hand to another app, with the name it will have there. The one that was sent before is cleared. */
export function fileToSend(name: string) {
  const folder = new Directory(Paths.cache, 'send');
  if (folder.exists) folder.delete();
  folder.create();
  return new File(folder, name);
}

let last = 0;
/** A double tap would open the share menu, or a picker, twice. */
export const once = <A extends unknown[]>(open: (...args: A) => Promise<unknown>) => (...args: A) => {
  if (Date.now() - last < 1000) return;
  last = Date.now();
  open(...args).catch(() => {});
};
