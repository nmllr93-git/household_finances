// After `cap add android`: copy launcher icons, allow plain-http home servers, set the app name/colors.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const M = path.join(__dirname, '..'), ROOT = path.join(M, '..'), RES = path.join(M, 'android', 'app', 'src', 'main', 'res');
if (!fs.existsSync(RES)) { console.error('Run `npx cap add android` first.'); process.exit(1); }
const I = path.join(ROOT, 'apps', 'icons', 'android');
for (const d of fs.readdirSync(I).filter((x) => x.startsWith('mipmap-'))) {
  fs.mkdirSync(path.join(RES, d), { recursive: true });
  for (const f of fs.readdirSync(path.join(I, d))) { fs.copyFileSync(path.join(I, d, f), path.join(RES, d, f)); fs.copyFileSync(path.join(I, d, f), path.join(RES, d, f.replace('ic_launcher', 'ic_launcher_round'))); }
}
fs.mkdirSync(path.join(RES, 'mipmap-anydpi-v26'), { recursive: true });
for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) fs.copyFileSync(path.join(I, 'ic_launcher.xml'), path.join(RES, 'mipmap-anydpi-v26', f));
fs.mkdirSync(path.join(RES, 'values'), { recursive: true });
fs.copyFileSync(path.join(I, 'ic_launcher_background.xml'), path.join(RES, 'values', 'ic_launcher_background.xml'));
// home servers are usually plain http on the local network or Tailscale
const man = path.join(M, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
let x = fs.readFileSync(man, 'utf8');
if (!x.includes('android.permission.CAMERA')) x = x.replace('<application', '<uses-permission android:name="android.permission.CAMERA" />\n    <application'); // scan the host's QR code and take receipt photos
if (!x.includes('usesCleartextTraffic')) x = x.replace('<application', '<application android:usesCleartextTraffic="true"');
// Android's automatic backup goes through our agent, which skips the cloud copy unless it's turned on in Settings → This phone
// (the dashboard data in phone-only mode lives in the app's storage). Device-to-device transfer to a new phone still works.
if (!x.includes('android:backupAgent')) x = x.replace('<application', '<application android:backupAgent=".LarenestBackupAgent" android:fullBackupOnly="true"');
if (!/android:allowBackup=/.test(x)) x = x.replace('<application', '<application android:allowBackup="true"');
// home-screen widget (mobile/native/android): Java classes, layout, and the widget receiver
const N = path.join(M, 'native', 'android'), JAVA = path.join(M, 'android', 'app', 'src', 'main', 'java', 'com', 'larenest', 'app');
fs.mkdirSync(JAVA, { recursive: true });
for (const f of fs.readdirSync(path.join(N, 'java'))) fs.copyFileSync(path.join(N, 'java', f), path.join(JAVA, f));
for (const d of fs.readdirSync(path.join(N, 'res'))) { fs.mkdirSync(path.join(RES, d), { recursive: true }); for (const f of fs.readdirSync(path.join(N, 'res', d))) fs.copyFileSync(path.join(N, 'res', d, f), path.join(RES, d, f)); }
// four widgets (the first keeps its original class name so widgets already placed keep working), plus the refresh receiver
const W = [['LarenestWidget', 'Larenest · Budget &amp; bills', 'larenest_widget_info'], ['InvestWidget', 'Larenest · Investments', 'invest_widget_info'],
  ['MarketsWidget', 'Larenest · Markets', 'markets_widget_info'], ['MoversWidget', 'Larenest · Market movers', 'movers_widget_info'], ['BillsWidget', 'Larenest · Bills &amp; subscriptions', 'bills_widget_info']];
let rx = '';
for (const [cls, label, info] of W) if (!x.includes('.' + cls + '"')) rx += `    <receiver android:name=".${cls}" android:exported="false" android:label="${label}">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/${info}" />
        </receiver>
`;
if (!x.includes('.WidgetRefreshReceiver')) rx += `    <receiver android:name=".WidgetRefreshReceiver" android:exported="false">
            <intent-filter><action android:name="com.larenest.app.WIDGET_REFRESH" /></intent-filter>
            <intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /><action android:name="android.intent.action.MY_PACKAGE_REPLACED" /></intent-filter>
        </receiver>
`;
if (!x.includes('.WidgetConfigActivity')) rx += `    <activity android:name=".WidgetConfigActivity" android:exported="true" android:theme="@android:style/Theme.Translucent.NoTitleBar" android:excludeFromRecents="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_CONFIGURE" /></intent-filter>
        </activity>
`;
if (rx) x = x.replace('</application>', rx + '    </application>');
if (!x.includes('POST_NOTIFICATIONS')) x = x.replace('<application', '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <application');
if (!x.includes('RECEIVE_BOOT_COMPLETED')) x = x.replace('<application', '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />\n    <application');
// download Google's QR scanner screen with the app instead of on the first scan
if (!x.includes('com.google.mlkit.vision.DEPENDENCIES')) x = x.replace('</application>', '    <meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="barcode_ui" />\n    </application>');
fs.writeFileSync(man, x);
// libraries for the app lock (fingerprint / face) and receipt scanning (on-device text recognition)
const gradle = path.join(M, 'android', 'app', 'build.gradle'); let g = fs.readFileSync(gradle, 'utf8');
const deps = ['androidx.biometric:biometric:1.1.0', 'com.google.mlkit:text-recognition:16.0.1', 'com.google.android.gms:play-services-code-scanner:16.1.0'];
for (const d of deps) if (!g.includes(d.split(':').slice(0, 2).join(':'))) g = g.replace(/\ndependencies\s*\{/, (m) => `${m}\n    implementation "${d}"`);
// R8 (android-r8 branch): shrink release builds. The Capacitor 9 template already
// enables minify; add resource shrinking and native debug symbols, and install our
// keep rules (Capacitor plugins, the JS bridge, ML Kit) over the template comments.
fs.copyFileSync(path.join(N, 'proguard-rules.pro'), path.join(M, 'android', 'app', 'proguard-rules.pro'));
if (!/release\s*\{[^}]*shrinkResources true/.test(g)) g = g.replace(/(\n\s*release\s*\{)/, '$1\n            shrinkResources true');
if (g.includes('minifyEnabled false')) g = g.replace(/minifyEnabled false/g, 'minifyEnabled true');
// Note: ndk.debugSymbolLevel is a no-op under AGP 9 (no symbol-packaging task runs).
// Play debug symbols are packaged manually in the workflows from the merged .so files.
// Minimum Android version: 8.0 (API 26), the Capacitor 9 floor. Android 7 (API 24) was
// tried in 1.6.30, but Capacitor 9 core and its notifications plugin call API 26 code at
// start-up and the app crashed on launch there (Dec 14, 2026). Fail here if the template
// changes shape or sets a different floor, so the minimum never moves silently; the
// Android build check also runs Lint NewApi and launches the app on an API 26 emulator.
const MIN_SDK = 26;
const varsPath = path.join(M, 'android', 'variables.gradle');
if (!fs.existsSync(varsPath)) { console.error(`minSdk pin: ${varsPath} not found, so Android ${MIN_SDK} support can't be set.`); process.exit(1); }
{
  let v = fs.readFileSync(varsPath, 'utf8');
  const found = v.match(/^\s*minSdkVersion\s*=\s*\d+\s*$/gm) || [];
  if (found.length !== 1) { console.error(`minSdk pin: expected one "minSdkVersion = N" line in variables.gradle, found ${found.length}.`); process.exit(1); }
  v = v.replace(/^(\s*minSdkVersion\s*=\s*)\d+(\s*)$/m, `$1${MIN_SDK}$2`);
  fs.writeFileSync(varsPath, v);
  if (!new RegExp(`^\\s*minSdkVersion\\s*=\\s*${MIN_SDK}\\s*$`, 'm').test(fs.readFileSync(varsPath, 'utf8'))) { console.error('minSdk pin: variables.gradle was not updated.'); process.exit(1); }
}
// Nothing in app/build.gradle may hard-code a higher floor than variables.gradle.
for (const m of g.matchAll(/minSdk(?:Version)?\s*=?\s*(\d+)/g)) if (+m[1] > MIN_SDK) { console.error(`minSdk pin: app/build.gradle sets minSdk ${m[1]}.`); process.exit(1); }
fs.writeFileSync(gradle, g);
console.log('Android project configured');
