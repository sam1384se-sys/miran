package lol.sam4.miran;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.app.NotificationManager;
import android.os.Build;
import android.os.PowerManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * The Miran app. Its screens are installed with it (assets/www) and open from the phone; only data comes from the server.
 * When the server has a newer release than the installed screens, the newer ones are used, so nobody works with an old version.
 */
public class MainActivity extends Activity {
    static final String NOTE = "android.permission.POST_NOTIFICATIONS";
    /** The chat that is on the screen right now; news of that chat needs no notification. */
    static volatile String looking = "";
    static final String CSP = "default-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://miran.sam4.lol https://miran.saman84.loc.cc; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
    static final int FILE = 1, SAVE = 2, PLACE = 3, TELL = 4;

    private WebView web;
    private ValueCallback<Uri[]> picking;
    private GeolocationPermissions.Callback placing;
    private String placeOrigin;
    private byte[] saving;
    private FrameLayout root;
    private View splash;
    private volatile boolean current = true, opening;
    private volatile CountDownLatch checked = new CountDownLatch(1);
    private String open = "", shown = "";
    private long seen;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(0x17, 0x14, 0x5a));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        web.setOnLongClickListener(new View.OnLongClickListener() { @Override public boolean onLongClick(View v) { return web.getHitTestResult().getType() != WebView.HitTestResult.EDIT_TEXT_TYPE; } });
        root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        splash = logo();
        root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.postDelayed(new Runnable() { @Override public void run() { reveal(); } }, 9000);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setUserAgentString(s.getUserAgentString() + " MiranApp/3.0");
        web.addJavascriptInterface(new Bridge(), "MiranApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        Home.load(this);
        open = state != null ? state.getString("at", "") : link(getIntent());
        home();
    }

    private static String link(Intent i) { String l = i == null ? null : i.getStringExtra(News.LINK); return News.good(l) ? l : ""; }

    /** Finds the address that works, compares the installed screens with it, and opens it. The logo stays on the screen meanwhile. */
    private void home() {
        if (opening) return; opening = true;
        new Thread() { @Override public void run() {
            final boolean ours = Home.choose(getApplicationContext()); checked = new CountDownLatch(1); check(); seen = System.currentTimeMillis();
            runOnUiThread(new Runnable() { @Override public void run() { opening = false; if (isDestroyed()) return; if (!ours) { sorry(web); return; } shown = Home.host; web.loadUrl(Home.url() + open); open = ""; } });
        } }.start();
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i); String l = link(i); if (l.isEmpty()) return;
        if (opening) open = l; else web.evaluateJavascript("globalThis.openNotice&&openNotice('" + l + "')", null);
    }

    /** Opening screen: the Miran logo on navy until the first page is ready. */
    private View logo() {
        FrameLayout f = new FrameLayout(this);
        f.setBackgroundColor(Color.rgb(0x17, 0x14, 0x5a));
        ImageView i = new ImageView(this);
        i.setImageResource(R.drawable.logo);
        int w = Math.round(230 * getResources().getDisplayMetrics().density);
        f.addView(i, new FrameLayout.LayoutParams(w, w, Gravity.CENTER));
        return f;
    }

    private void reveal() {
        final View s = splash;
        if (s == null) return;
        splash = null;
        s.animate().alpha(0).setDuration(250).withEndAction(new Runnable() { @Override public void run() { root.removeView(s); } });
    }

    private static byte[] read(InputStream in) throws IOException {
        try { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); return o.toByteArray(); } finally { in.close(); }
    }

    /** Compares the installed release with the server's. sw.js changes with every release. No answer means: use the installed screens. */
    private void check() {
        new Thread() { @Override public void run() {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(Home.url() + "sw.js").openConnection();
                c.setConnectTimeout(4000); c.setReadTimeout(4000); c.setUseCaches(false);
                if (c.getResponseCode() == 200) current = Arrays.equals(read(c.getInputStream()), read(getAssets().open("www/sw.js")));
            } catch (IOException e) { /* offline or slow: installed screens */ } finally { checked.countDown(); }
        } }.start();
    }

    private static String type(String p) {
        return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".webp") ? "image/webp" : p.endsWith(".png") ? "image/png" : p.endsWith(".woff2") ? "font/woff2" : "application/json";
    }

    /** An installed screen file, or null to load it from the server. */
    private WebResourceResponse installed(WebResourceRequest r) {
        Uri u = r.getUrl();
        String p = u.getPath();
        if (!"GET".equals(r.getMethod()) || !"https".equals(u.getScheme()) || !Home.host.equals(u.getHost()) || p == null || p.startsWith("/api/") || p.startsWith("/app/") || p.contains("..")) return null;
        try { checked.await(4500, TimeUnit.MILLISECONDS); } catch (InterruptedException e) { return null; }
        if (!current) return null;
        if (p.equals("/") || p.isEmpty()) p = "/index.html";
        try {
            Map<String, String> h = new HashMap<String, String>();
            h.put("Cache-Control", "no-store");
            h.put("Content-Security-Policy", CSP);
            return new WebResourceResponse(type(p), "utf-8", 200, "OK", h, getAssets().open("www" + p));
        } catch (IOException e) { return null; }
    }

    /** Only our own site stays inside; maps, phone calls and everything else open in their own app. */
    private boolean outside(Uri u) {
        if ("https".equals(u.getScheme()) && Home.host.equals(u.getHost())) return false;
        String k = String.valueOf(u.getScheme());
        if (k.equals("miran")) { home(); return true; }
        if (k.equals("https") || k.equals("http") || k.equals("tel") || k.equals("sms") || k.equals("geo") || k.equals("neshan")) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException e) { say("برنامه‌ای برای باز کردن این لینک نصب نیست."); }
        }
        return true;
    }

    private void say(final String t) { runOnUiThread(new Runnable() { @Override public void run() { Toast.makeText(MainActivity.this, t, Toast.LENGTH_LONG).show(); } }); }

    private class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return installed(r); }
        @Override public void onPageFinished(final WebView v, String url) {
            v.postDelayed(new Runnable() { @Override public void run() { reveal(); } }, 350);
            // First page on the other address: bring along what was still waiting on this phone.
            String c = Home.box(MainActivity.this).getString("carry", ""); if (!url.startsWith(Home.url()) || !Home.box(MainActivity.this).getBoolean("moved", false)) return;
            Home.box(MainActivity.this).edit().putBoolean("moved", false).apply(); if (c.length() > 4) v.evaluateJavascript("globalThis.unpack&&unpack(" + c + ")", null);
        }

        @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return outside(Uri.parse(url)); }

        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) sorry(v);
        }
    }

    private static void sorry(WebView v) {
            v.loadDataWithBaseURL(null, "<!DOCTYPE html><html lang=fa dir=rtl><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
                + "<body style='margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:18px;background:#17145a;color:#fff;font:17px/1.9 sans-serif;text-align:center;padding:24px;box-sizing:border-box'>"
                + "<b style='font-size:21px'>به سامانه میران وصل نشدیم</b><span>اینترنت گوشی را بررسی کنید.</span>"
                + "<a href='miran:retry' style='background:#d3141c;color:#fff;text-decoration:none;font-weight:bold;padding:12px 30px;border-radius:14px'>تلاش دوباره</a>", "text/html", "utf-8", null);
    }

    private class Chrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = cb;
            try { startActivityForResult(p.createIntent(), FILE); } catch (RuntimeException e) { picking = null; say("برنامه‌ای برای انتخاب عکس پیدا نشد."); return false; }
            return true;
        }

        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!Home.host.equals(Uri.parse(origin).getHost())) { cb.invoke(origin, false, false); return; }
            if (located()) { cb.invoke(origin, true, false); return; }
            placing = cb; placeOrigin = origin;
            requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, PLACE);
        }
    }

    private boolean located() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        if (code == PLACE && placing != null) { placing.invoke(placeOrigin, located(), false); placing = null; }
        if (code == TELL) { if (told()) battery(true); changed(); }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code == FILE && picking != null) {
            picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); picking = null;
        } else if (code == SAVE) {
            if (result == RESULT_OK && data != null && data.getData() != null && saving != null) {
                try {
                    OutputStream o = getContentResolver().openOutputStream(data.getData());
                    try { o.write(saving); } finally { o.close(); }
                    say("فایل ذخیره شد.");
                } catch (Exception e) { say("فایل ذخیره نشد."); }
            }
            saving = null;
        }
    }

    private boolean told() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(NOTE) != PackageManager.PERMISSION_GRANTED) return false;
        if (Build.VERSION.SDK_INT >= 24) try { return (Boolean) NotificationManager.class.getMethod("areNotificationsEnabled").invoke(News.manager(this)); } catch (Exception e) { /* treated as allowed */ }
        return true;
    }

    private boolean rested() { return ((PowerManager) getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()); }

    /** Asks to be left running in the background. By itself only once; the button on the account page asks again. */
    private void battery(boolean once) {
        if (rested() || once && Home.box(this).getBoolean("asked", false)) return; Home.box(this).edit().putBoolean("asked", true).apply();
        try { startActivity(new Intent("android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", Uri.parse("package:" + getPackageName()))); } catch (RuntimeException e) { say("این گزینه در این گوشی نیست."); }
    }

    private void changed() { web.evaluateJavascript("globalThis.noteChanged&&noteChanged()", null); }

    /** What a web page cannot do inside an app by itself. */
    final class Bridge {
        /** Tells the page that its files are installed, so it needs no browser cache of its own. */
        @JavascriptInterface public boolean bundled() { return true; }

        /** Somebody signed in: start listening for their news. */
        @JavascriptInterface public void live() {
            runOnUiThread(new Runnable() { @Override public void run() {
                CookieManager.getInstance().flush(); News.turnOn(MainActivity.this);
                if (told()) battery(true); else if (Build.VERSION.SDK_INT >= 33 && !Home.box(MainActivity.this).getBoolean("noted", false)) { Home.box(MainActivity.this).edit().putBoolean("noted", true).apply(); requestPermissions(new String[] { NOTE }, TELL); }
            } });
        }

        @JavascriptInterface public void mute() { runOnUiThread(new Runnable() { @Override public void run() { News.turnOff(MainActivity.this); } }); }

        @JavascriptInterface public String noteState() { return !told() ? "off" : rested() ? "on" : "battery"; }

        @JavascriptInterface public void noteFix() {
            runOnUiThread(new Runnable() { @Override public void run() {
                if (told()) { battery(false); return; }
                if (Build.VERSION.SDK_INT >= 33 && shouldShowRequestPermissionRationale(NOTE)) { requestPermissions(new String[] { NOTE }, TELL); return; }
                try { startActivity(new Intent("android.settings.APP_NOTIFICATION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE", getPackageName()).putExtra("app_package", getPackageName()).putExtra("app_uid", getApplicationInfo().uid)); }
                catch (RuntimeException e) { startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS", Uri.parse("package:" + getPackageName()))); }
            } });
        }

        @JavascriptInterface public void print() {
            runOnUiThread(new Runnable() { @Override public void run() {
                PrintManager m = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (m == null) { say("چاپ در این گوشی فعال نیست."); return; }
                try { m.print("Miran", web.createPrintDocumentAdapter("miran"), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()); }
                catch (RuntimeException e) { say("چاپ در این گوشی فعال نیست."); }
            } });
        }

        @JavascriptInterface public void save(String name, String text, String type) { try { keep(name, text.getBytes("UTF-8"), type); } catch (java.io.UnsupportedEncodingException e) { say("فایل ذخیره نشد."); } }
        /** Files that are not text (the PDF guide) come as base64. */
        @JavascriptInterface public void saveData(String name, String data, String type) { try { keep(name, android.util.Base64.decode(data, android.util.Base64.DEFAULT), type); } catch (IllegalArgumentException e) { say("فایل ذخیره نشد."); } }
        private void keep(final String name, final byte[] data, final String type) {
            runOnUiThread(new Runnable() { @Override public void run() {
                try {
                    saving = data;
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
                } catch (Exception e) { saving = null; say("فایل ذخیره نشد."); }
            } });
        }
    }

    /** Back closes an open window first, then goes back a page, then leaves the app running in the background. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){var d=document.querySelector('#picker[open]')||document.querySelector('#sheet[open]');if(d){d.close();return 1}return 0})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                if ("1".equals(v)) return;
                if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
            }
        });
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); String u = web.getUrl(); int h = u == null ? -1 : u.indexOf('#'); if (h > 0) b.putString("at", u.substring(h)); }
    @Override protected void onPause() { super.onPause(); looking = ""; CookieManager.getInstance().flush();
        web.evaluateJavascript("globalThis.carry?carry():''", new ValueCallback<String>() { @Override public void onReceiveValue(String v) { if (v != null && v.length() > 4) Home.box(MainActivity.this).edit().putString("carry", v).apply(); } });
        web.onPause();
    }
    @Override protected void onResume() {
        super.onResume(); web.onResume(); watchChat();
        // Back after a while: is the address still ours and alive, or did the service already move to the other one?
        if (!opening && !shown.isEmpty()) { if (!shown.equals(Home.host)) home(); else if (System.currentTimeMillis() - seen > 600000) { seen = System.currentTimeMillis(); new Thread() { @Override public void run() { final boolean ok = Home.choose(getApplicationContext()); runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed() && (!ok || !shown.equals(Home.host))) home(); } }); } }.start(); } }
    }

    private boolean front;
    private void watchChat() {
        if (front) return; front = true;
        root.postDelayed(new Runnable() { @Override public void run() { if (isDestroyed()) return; String u = hasWindowFocus() ? web.getUrl() : null; int h = u == null ? -1 : u.indexOf('#'); looking = h < 0 ? "" : u.substring(h); if (isFinishing()) return; if (web.isShown()) root.postDelayed(this, 1500); else front = false; } }, 1500);
    }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
