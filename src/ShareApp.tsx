// Share this app: a QR code to scan, the same link to send, and the app file for when there is no internet.
import { memo } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Row } from './Settings.tsx';
import { sendFile, sendLink } from './share.ts';
import { Bar, C, Icon, T } from './ui.tsx';

export const ShareApp = memo(function ShareApp({ onClose }: { onClose: () => void }) {
  return (
    <View style={{ flex: 1 }}>
      <Bar title="Share this app" onBack={onClose} />
      <ScrollView overScrollMode="never" showsVerticalScrollIndicator={false}>
        <View style={s.card} accessible accessibilityRole="image" accessibilityLabel="QR code that downloads the app">
          <Image source={require('../assets/qr.png')} fadeDuration={0} style={s.qr} />
        </View>
        <T bold size={24} style={s.middle}>Scan to download</T>
        <T size={18} color={C.soft} style={[s.middle, { marginTop: 4, marginBottom: 20, lineHeight: 24 }]}>Point the other phone’s camera here. It works on any Wi-Fi or mobile data.</T>
        <Row title="Send the link" about="For someone who isn’t beside you" onPress={sendLink}><Icon name="share" size={24} color={C.soft} /></Row>
        <Row title="Send the app file" about="Works without internet, with Quick Share" onPress={sendFile}><Icon name="share" size={24} color={C.soft} /></Row>
        <T size={16} color={C.soft} style={s.quiet}>Only the app is shared, never your budget. It works on Android phones.</T>
      </ScrollView>
    </View>
  );
});

const s = StyleSheet.create({
  // the white around it is part of the QR: cameras need it
  card: { alignSelf: 'center', marginTop: 18, marginBottom: 20, padding: 28, borderRadius: 20, backgroundColor: '#fff' },
  qr: { width: 222, height: 222 },
  middle: { textAlign: 'center', paddingHorizontal: 32 },
  quiet: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24, lineHeight: 22 },
});
