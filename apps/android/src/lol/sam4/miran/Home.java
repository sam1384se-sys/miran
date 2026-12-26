package lol.sam4.miran;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.CookieManager;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.FutureTask;

/** Which of the two addresses is in use, and the way from one to the other without signing in again. */
final class Home {
    static volatile String host = Wire.hosts[0];
    private static long asked;

    private Home() { }

    static SharedPreferences box(Context c) { return c.getSharedPreferences("miran", Context.MODE_PRIVATE); }

    static void load(Context c) { String h = box(c).getString("host", host); for (String x : Wire.hosts) if (x.equals(h)) host = h; }

    static String url() { return Wire.base(host) + "/"; }

    static String cookie() { return CookieManager.getInstance().getCookie(Wire.base(host) + "/api/live"); }

    /** Takes the first address that proves to be ours. Returns false only if the address in use now belongs to somebody else and there is no other. */
    static synchronized boolean choose(Context c) {
        int mine = Wire.DOWN, n = Wire.hosts.length; List<FutureTask<Integer>> asks = new ArrayList<FutureTask<Integer>>();
        // All are asked at once, so a dead address costs no extra time.
        for (final String h : Wire.hosts) { FutureTask<Integer> t = new FutureTask<Integer>(new Callable<Integer>() { @Override public Integer call() { return Wire.hello(h); } }); asks.add(t); new Thread(t).start(); }
        for (int i = 0; i < n; i++) { String h = Wire.hosts[i]; int s; try { s = asks.get(i).get(); } catch (Exception e) { s = Wire.DOWN; } if (s == Wire.OK) { if (!h.equals(host)) move(c, h); return true; } if (h.equals(host)) mine = s; }
        return mine != Wire.WRONG;
    }

    /** For the background service: not more than once in ten minutes. */
    static void recheck(Context c) { long t = System.currentTimeMillis(); if (Math.abs(t - asked) < 600000) return; asked = t; choose(c); }

    /** Both addresses use one database, so the same session is valid on the other one. */
    private static void move(Context c, String next) {
        CookieManager m = CookieManager.getInstance(); String now = cookie();
        if (now != null) for (String p : now.split(";\\s*")) if (p.startsWith("miran_s=") || p.startsWith("miran_shop=")) m.setCookie(Wire.base(next) + "/api", p + "; Path=/api; HttpOnly; SameSite=Strict; Max-Age=2592000" + (Wire.tls ? "; Secure" : ""));
        m.flush(); host = next; box(c).edit().putString("host", next).putBoolean("moved", true).apply();
    }
}
