package lol.sam4.miran;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;

/** Asks the server for this person's news and shows it. Used by the service, the fallback job and after a restart of the phone. */
final class News {
    static final String LINK = "link";
    static final int IMMUTABLE = 0x04000000;

    private News() { }

    static boolean on(Context c) { return Home.box(c).getBoolean("on", false); }

    /** Returns 200 when done, 401 when nobody is signed in, 0 when there was no usable answer. */
    static synchronized int fetch(Context c) {
        String cookie = Home.cookie(); if (cookie == null || !cookie.contains("miran_s")) return 401;
        SharedPreferences b = Home.box(c); long last = b.getLong("last", -1);
        try {
            Wire.Reply r = Wire.get(Home.host, "/api/notices" + (last < 0 ? "" : "?after=" + last), cookie, 15000);
            if (r.code != 200) return r.code == 401 ? 401 : 0;
            JSONObject o = new JSONObject(r.body); JSONArray l = o.getJSONArray("list"); b.edit().putLong("last", o.getLong("last")).apply();
            for (int i = 0; i < l.length(); i++) { JSONObject n = l.getJSONObject(i); show(c, n.getString("title"), n.getString("body"), n.getString("link")); }
            return 200;
        } catch (Exception e) { return 0; }
    }

    static boolean good(String link) { return link != null && link.matches("#/[\\w/:-]{0,80}"); }

    /** Notification channels exist since Android 8; the app is built against an older SDK, so they are reached by name. */
    static Notification.Builder builder(Context c, String channel, String name, int importance) {
        Notification.Builder b = new Notification.Builder(c);
        if (Build.VERSION.SDK_INT >= 26) try {
            Class<?> k = Class.forName("android.app.NotificationChannel"); Object ch = k.getConstructor(String.class, CharSequence.class, int.class).newInstance(channel, name, importance);
            if (importance <= 1) k.getMethod("setShowBadge", boolean.class).invoke(ch, false);
            manager(c).getClass().getMethod("createNotificationChannel", k).invoke(manager(c), ch);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, channel);
        } catch (Exception e) { throw new IllegalStateException(e); }
        return b;
    }

    static NotificationManager manager(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

    static PendingIntent opens(Context c, String link) {
        Intent i = new Intent(c, MainActivity.class).setAction("open" + link).putExtra(LINK, link).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, link.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE);
    }

    static void show(Context c, String title, String body, String link) {
        if (!good(link)) link = "#/"; if (link.startsWith("#/chat/") && link.equals(MainActivity.looking)) return;
        Notification.Builder b = builder(c, "news", "خبرهای تازه", 4).setSmallIcon(R.drawable.note).setColor(Color.rgb(0xd3, 0x14, 0x1c)).setContentTitle(title).setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setContentIntent(opens(c, link)).setAutoCancel(true).setShowWhen(true).setCategory(Notification.CATEGORY_MESSAGE).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        manager(c).notify(link.hashCode() | 2, b.build());
    }

    static void start(Context c) {
        if (!on(c)) return; Intent i = new Intent(c, NewsService.class);
        // Newer phones may refuse a start from the background; the fallback job then keeps news coming every 15 minutes.
        try { if (Build.VERSION.SDK_INT >= 26) Context.class.getMethod("startForegroundService", Intent.class).invoke(c, i); else c.startService(i); } catch (Exception e) { /* see above */ }
    }

    static void turnOn(Context c) {
        Home.box(c).edit().putBoolean("on", true).apply(); start(c);
        JobScheduler j = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        j.schedule(new JobInfo.Builder(7, new ComponentName(c, NewsJob.class)).setPeriodic(900000).setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }

    static void turnOff(Context c) {
        Home.box(c).edit().putBoolean("on", false).apply(); c.stopService(new Intent(c, NewsService.class));
        ((JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).cancel(7); ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(tick(c)); manager(c).cancelAll();
    }

    private static PendingIntent tick(Context c) { return PendingIntent.getBroadcast(c, 8, new Intent(c, NewsReceiver.class).setAction("tick"), PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE); }

    /** Wakes a sleeping phone now and then to check that the connection is still alive. */
    static void nextTick(Context c) { ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 240000, tick(c)); }
}
