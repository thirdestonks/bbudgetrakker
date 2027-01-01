// Android only allows encrypted connections (https). The laptop at home gives updates over plain http, so this
// allows that for the laptop's addresses in updates.json and for nothing else.
// A changed file could not be installed: Android only accepts an update signed with the same key as the app.
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const { laptop } = require('../updates.json');

const RULES = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
${laptop.map((host) => `    <domain includeSubdomains="false">${host}</domain>`).join('\n')}
  </domain-config>
</network-security-config>
`;

module.exports = (config) => {
  config = withAndroidManifest(config, (c) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults).$['android:networkSecurityConfig'] = '@xml/network_rules';
    return c;
  });
  return withDangerousMod(config, ['android', (c) => {
    const folder = join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'network_rules.xml'), RULES);
    return c;
  }]);
};
