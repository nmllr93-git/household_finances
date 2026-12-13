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
if (!g.includes('debugSymbolLevel')) g = g.replace(/(testInstrumentationRunner\s+"[^"]*")/, `$1\n        ndk { debugSymbolLevel 'SYMBOL_TABLE' }`);
// Play native debug symbols: the setting must also sit in the release build type for
// AGP to package symbols into the .aab (and emit native-debug-symbols.zip for upload).
if (!/release\s*\{[^}]*debugSymbolLevel/.test(g)) g = g.replace(/(\n\s*release\s*\{[^}]*shrinkResources true)/, `$1\n            ndk { debugSymbolLevel 'SYMBOL_TABLE' }`);
// Keep supporting Android 7 devices (API 24) as before Capacitor 9: its template
// variables raise minSdkVersion to 26, which Play reports as losing phones still in
// use. If a dependency ever forces 26, the manifest merger fails this build loudly.
const varsPath = path.join(M, 'android', 'variables.gradle');
if (fs.existsSync(varsPath)) { let v = fs.readFileSync(varsPath, 'utf8'); v = v.replace(/minSdkVersion = \d+/, 'minSdkVersion = 24'); fs.writeFileSync(varsPath, v); }
fs.writeFileSync(gradle, g);
console.log('Android project configured');
