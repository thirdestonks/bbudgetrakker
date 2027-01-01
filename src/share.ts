// Share this app: the download link, and Android's share menu with the app file.
import { Share } from 'react-native';
import { once, phone } from './phone.ts';
import places from '../updates.json';

/** Always the newest version. The QR code (scripts/qr.mjs) opens the same link. */
const LINK = `${places.online}/${places.onlineFile}`;

export const sendLink = once(() => Share.share({ message: `BBudgeTrakker for Android: ${LINK}` }));
export const sendFile = once(() => phone.sendApp());
