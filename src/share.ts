// Share this app: the download link, and Android's share menu with the app file. The phone side of that is in modules/share-app.
import { Share } from 'react-native';
import { requireNativeModule } from 'expo';
import places from '../updates.json';

/** Always the newest version. The QR code (scripts/qr.mjs) opens the same link. */
const LINK = `${places.online}/${places.onlineFile}`;
const phone = requireNativeModule<{ share(): Promise<void> }>('ShareApp');

let last = 0;
/** A double tap would open the share menu twice. */
const once = (open: () => Promise<unknown>) => () => {
  if (Date.now() - last < 1000) return;
  last = Date.now();
  open().catch(() => {});
};
export const sendLink = once(() => Share.share({ message: `BBudgeTrakker for Android: ${LINK}` }));
export const sendFile = once(() => phone.share());
