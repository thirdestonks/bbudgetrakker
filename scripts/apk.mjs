// npm run apk: tests, builds and signs the Android app into builds/, with a latest.json that tells the app about it.
//
// Before a new version, raise "version" (what people see) and "versionCode" (a whole number, always one higher) in app.json.
// Android and Check for Updates only go by versionCode.
//
// Every version must be signed with the same key (keys/bbudgets.jks). With another key, Android refuses to
// install it over the old one, and uninstalling first would delete everything typed into the app.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => join(root, ...p);
const javaHome = process.env.BBUDGETS_JAVA_HOME ?? join(homedir(), '.jdks', 'temurin-17');
const sdk = process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');
const java = join(javaHome, 'bin', 'java');
const { version, android: { versionCode } } = JSON.parse(readFileSync(at('app.json'), 'utf8')).expo;

function run(what, cmd, args, cwd = root) {
  console.log(`\n> ${what}`);
  const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, EXPO_NO_TELEMETRY: '1', EXPO_NO_GIT_STATUS: '1', CI: '1' };
  const { status, error } = spawnSync(cmd, args, { cwd, env, stdio: 'inherit' });
  if (error || status !== 0) {
    console.error(`\nStopped: "${what}" failed.${error ? ` ${error.message}` : ''}`);
    process.exit(1);
  }
}

for (const [name, path] of [['Java 17', javaHome], ['The Android SDK', sdk]])
  if (!existsSync(path)) {
    console.error(`${name} was not found at ${path}`);
    process.exit(1);
  }

const key = at('keys', 'bbudgets.jks');
const password = at('keys', 'password.txt');
if (!existsSync(key)) {
  mkdirSync(at('keys'), { recursive: true });
  writeFileSync(password, randomBytes(24).toString('hex'), { flag: 'wx' });
  run('make the signing key (first time only)', join(javaHome, 'bin', 'keytool'), [
    '-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-alias', 'bbudgets', '-keyalg', 'RSA', '-keysize', '3072',
    '-validity', '36500', '-dname', 'CN=BBudgeTrakker', '-storepass:file', password,
  ]);
}

run('money and database tests', process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--test', 'src/*.test.ts']);
run('QR code', process.execPath, [at('scripts', 'qr.mjs')]);
run('Android project', process.execPath, [at('node_modules', 'expo', 'bin', 'cli'), 'prebuild', '--platform', 'android', '--no-install']);
run('build', java, [
  '-jar', at('android', 'gradle', 'wrapper', 'gradle-wrapper.jar'), 'assembleRelease', '--console=plain',
  '--init-script', at('scripts', 'init.gradle'),
  `-Dbbudgets.ninja=${at('tools', 'ninja.exe').replaceAll('\\', '/')}`,
  // The two phone types, plus x86_64 so the same file also runs on the emulator.
  '-PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64',
  '-Pexpo.useLegacyPackaging=true', // compresses the native code, so the file is quicker to send
  '-Dorg.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g',
], at('android'));

const tools = readdirSync(join(sdk, 'build-tools')).sort((a, b) => parseInt(a) - parseInt(b)).at(-1);
const apksigner = join(sdk, 'build-tools', tools, 'lib', 'apksigner.jar');
mkdirSync(at('builds'), { recursive: true });
const file = `BBudgeTrakker-${version}.apk`;
const out = at('builds', file);
run('sign', java, [
  '-jar', apksigner, 'sign', '--ks', key, '--ks-pass', `file:${password}`, '--v4-signing-enabled', 'false', '--out', out,
  at('android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
]);
run('check the signature', java, ['-jar', apksigner, 'verify', '--print-certs', out]);
const { size } = statSync(out);
const about = (name) => `${JSON.stringify({ version, code: versionCode, file: name, size }, null, 2)}\n`;
writeFileSync(at('builds', 'latest.json'), about(file));

// For the GitHub release: both files, nothing else. The app file has the same name in every version, so the QR and the link never change.
const { onlineFile } = JSON.parse(readFileSync(at('updates.json'), 'utf8'));
mkdirSync(at('builds', 'online'), { recursive: true });
copyFileSync(out, at('builds', 'online', onlineFile));
writeFileSync(at('builds', 'online', 'latest.json'), about(onlineFile));
console.log(`\nReady: ${out} (${(size / 1e6).toFixed(1)} MB)\nFor a GitHub release, upload the two files in ${at('builds', 'online')}`);
