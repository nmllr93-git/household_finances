package com.larenest.app;

import android.content.Context;
import android.net.http.SslCertificate;
import android.os.Bundle;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.HashSet;
import java.util.Set;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

// The certificates this app trusts for your own Larenest computer(s): each one pinned by its SHA-256 fingerprint,
// learned from the QR code (or the first time you connected), and tied to that computer's address.
// Anything else gets Android's normal checks.
final class Pins {
    private Pins() {}
    private static final String PREFS = "larenest_tls";

    // Each pin is stored as "host|FINGERPRINT", so a certificate pinned for one computer is never accepted for another
    // address. Pins saved by older versions (fingerprint only) are tied to the first address they're used with.
    static synchronized void add(Context c, String host, String fp) {
        if (fp == null || !fp.matches("[0-9A-Fa-f]{64}")) return;
        String h = norm(host); if (h.isEmpty()) return;
        Set<String> s = all(c);
        s.remove(fp.toUpperCase()); s.add(h + "|" + fp.toUpperCase()); if (s.size() > 20) { s.clear(); s.add(h + "|" + fp.toUpperCase()); }
        save(c, s);
    }
    private static Set<String> all(Context c) { return new HashSet<>(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet("fps", new HashSet<>())); }
    private static void save(Context c, Set<String> s) { c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet("fps", s).apply(); }
    static String norm(String host) { return host == null ? "" : host.trim().toLowerCase(java.util.Locale.ROOT); }
    // the "host" or "host:port" of a URL, written the way the start screen's new URL(u).host writes it
    static String hostOf(String url) {
        try { android.net.Uri u = android.net.Uri.parse(url); String h = u.getHost(); if (h == null) return "";
            if (h.indexOf(':') >= 0 && !h.startsWith("[")) h = "[" + h + "]";
            int port = u.getPort(); boolean def = port == -1 || ("https".equals(u.getScheme()) && port == 443) || ("http".equals(u.getScheme()) && port == 80);
            return norm(def ? h : h + ":" + port); }
        catch (Exception e) { return ""; }
    }
    static synchronized boolean has(Context c, String host, String fp) {
        if (fp == null || fp.isEmpty()) return false;
        String h = norm(host); Set<String> s = all(c);
        if (!h.isEmpty() && s.contains(h + "|" + fp)) return true;
        if (!h.isEmpty() && s.contains(fp)) { s.remove(fp); s.add(h + "|" + fp); save(c, s); return true; } // older pin: tie it to this address now
        return false;
    }
    // any address (for the widgets' TLS check; the hostname check below then requires the right address)
    private static boolean hasAny(Context c, String fp) {
        if (fp == null || fp.isEmpty()) return false;
        for (String e : all(c)) if (e.equals(fp) || e.endsWith("|" + fp)) return true;
        return false;
    }

    static String fp(byte[] der) {
        try { byte[] h = MessageDigest.getInstance("SHA-256").digest(der); StringBuilder b = new StringBuilder(); for (byte x : h) b.append(String.format("%02X", x)); return b.toString(); }
        catch (Exception e) { return ""; }
    }
    // the WebView reports a certificate it doesn't know: is it one we pinned?
    static boolean trusted(Context c, String url, SslCertificate cert) {
        try { Bundle b = SslCertificate.saveState(cert); byte[] der = b == null ? null : b.getByteArray("x509-certificate"); return der != null && has(c, hostOf(url), fp(der)); }
        catch (Exception e) { return false; }
    }

    // for the widgets' background refresh (HttpsURLConnection): system trust first, then our pins
    static SSLSocketFactory socketFactory(final Context c) {
        try {
            TrustManagerFactory tf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()); tf.init((java.security.KeyStore) null);
            final X509TrustManager sys = (X509TrustManager) tf.getTrustManagers()[0];
            X509TrustManager tm = new X509TrustManager() {
                public void checkClientTrusted(X509Certificate[] ch, String a) throws CertificateException { sys.checkClientTrusted(ch, a); }
                public void checkServerTrusted(X509Certificate[] ch, String a) throws CertificateException {
                    try { sys.checkServerTrusted(ch, a); } catch (CertificateException e) { if (ch == null || ch.length == 0 || !hasAny(c, fp(ch[0].getEncoded()))) throw e; } }
                public X509Certificate[] getAcceptedIssuers() { return sys.getAcceptedIssuers(); }
            };
            SSLContext ctx = SSLContext.getInstance("TLS"); ctx.init(null, new TrustManager[] { tm }, null); return ctx.getSocketFactory();
        } catch (Exception e) { return null; }
    }
    // pinned certificates are trusted by fingerprint, so the name in them doesn't have to match the address
    static HostnameVerifier verifier(final Context c) {
        final HostnameVerifier def = javax.net.ssl.HttpsURLConnection.getDefaultHostnameVerifier();
        return (host, session) -> {
            try { java.security.cert.Certificate[] ch = session.getPeerCertificates(); String f = ch.length > 0 ? fp(ch[0].getEncoded()) : "";
                // a pinned certificate must be the one pinned for this address (with or without its port)
                if (hasAny(c, f)) return has(c, host + (session.getPeerPort() > 0 ? ":" + session.getPeerPort() : ""), f) || has(c, host, f);
            } catch (Exception e) { return false; }
            return def.verify(host, session); };
    }
}
