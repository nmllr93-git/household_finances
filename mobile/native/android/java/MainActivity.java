package com.larenest.app;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetPlugin.class); // home-screen widget (phone-only pages, which have Capacitor)
        registerPlugin(BiometricPlugin.class); // fingerprint / face unlock for the app lock
        registerPlugin(OcrPlugin.class); // receipt scanning
        registerPlugin(QrPlugin.class); // scan the computer's QR code
        super.onCreate(savedInstanceState);
        // Pages served by your computer don't get Capacitor's bridge, so give every page in this app a tiny,
        // widget-only connection: it can save the widgets' summary and set their refresh schedule, nothing else.
        final Context ctx = getApplicationContext();
        getBridge().getWebView().addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void update(String data) {
                if (data == null || data.length() > 400000) return;
                WidgetStore.save(ctx, data);
                WidgetRender.renderAll(ctx);
                Alerts.check(ctx);
            }
            // receipt scanning for pages served by your computer: the photo's text, read on this phone (runs on the bridge's own thread)
            @JavascriptInterface
            public String ocr(String b64) { try { return OcrPlugin.readText(b64); } catch (Exception e) { return ""; } }
            // Android's cloud backup of this app's data: off unless turned on in Settings (see LarenestBackupAgent)
            @JavascriptInterface
            public boolean cloudBackup() { return LarenestBackupAgent.cloudOn(ctx); }
            @JavascriptInterface
            public void setCloudBackup(boolean on) { LarenestBackupAgent.setCloud(ctx, on); try { new android.app.backup.BackupManager(ctx).dataChanged(); } catch (Exception e) {} }
            @JavascriptInterface
            public void schedule(int minutes) { WidgetStore.schedule(ctx, Math.max(0, Math.min(1440, minutes))); }
            // phone alerts need the notification permission (Android 13+); returns true when allowed
            @JavascriptInterface
            public boolean alertsAllowed(boolean ask) {
                if (android.os.Build.VERSION.SDK_INT < 33) return true;
                boolean ok = checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED;
                if (!ok && ask) runOnUiThread(() -> requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 77));
                return ok;
            }
        }, "LarenestWidgetNative");
        // HTTPS to your own computer: accept its certificate only if it's the one pinned for it (see Pins)
        getBridge().setWebViewClient(new com.getcapacitor.BridgeWebViewClient(getBridge()) {
            @Override
            public void onReceivedSslError(android.webkit.WebView view, android.webkit.SslErrorHandler handler, android.net.http.SslError error) {
                if (error != null && Pins.trusted(ctx, error.getUrl(), error.getCertificate())) handler.proceed(); else handler.cancel();
            }
            // The app window shows the app's own screens and the computer you connected to. A link from your computer's
            // pages to any other site (SimpleFIN Bridge, a bank, help pages) opens in your browser instead, so other
            // sites never run inside the app, where they could reach its native features.
            @Override
            public boolean shouldOverrideUrlLoading(android.webkit.WebView view, android.webkit.WebResourceRequest request) {
                android.net.Uri to = request.getUrl();
                if (request.isForMainFrame() && to != null && ("http".equals(to.getScheme()) || "https".equals(to.getScheme()))) {
                    String cur = view.getUrl();
                    if (cur != null && !isAppPage(getBridge(), cur) && !isAppPage(getBridge(), to.toString())) {
                        String a = android.net.Uri.parse(cur).getHost(), b = to.getHost();
                        if (a != null && b != null && !a.equalsIgnoreCase(b)) {
                            try { startActivity(new Intent(Intent.ACTION_VIEW, to)); } catch (Exception e) {}
                            return true;
                        }
                    }
                }
                return super.shouldOverrideUrlLoading(view, request);
            }
        });
        goFrom(getIntent());
    }

    // Is this URL one of the app's own screens (served from inside the app), not a computer's page or another site?
    static boolean isAppPage(com.getcapacitor.Bridge bridge, String url) {
        if (url == null || bridge == null || bridge.getLocalUrl() == null) return false;
        try { android.net.Uri u = android.net.Uri.parse(url), app = android.net.Uri.parse(bridge.getLocalUrl());
            return app.getScheme() != null && app.getScheme().equalsIgnoreCase(u.getScheme()) && app.getHost() != null && app.getHost().equalsIgnoreCase(u.getHost()) && app.getPort() == u.getPort(); }
        catch (Exception e) { return false; }
    }

    @Override
    protected void onNewIntent(Intent intent) { super.onNewIntent(intent); goFrom(intent); }

    // opened from a widget or an alert: show that section (and dashboard) once the page is ready
    private void goFrom(Intent i) {
        if (i == null) return; String go = i.getStringExtra("go"), book = i.getStringExtra("book");
        if (go == null || go.isEmpty() || !go.matches("[a-z-]{1,30}")) return;
        if (book == null || !book.matches("[A-Za-z0-9_-]{0,64}")) book = "";
        i.removeExtra("go");
        final String js = "window.__fdGo={s:'" + go + "',b:'" + book + "'};window.FDGo&&window.FDGo('" + go + "','" + book + "');";
        getBridge().getWebView().postDelayed(() -> getBridge().getWebView().evaluateJavascript(js, null), 400);
    }
}
