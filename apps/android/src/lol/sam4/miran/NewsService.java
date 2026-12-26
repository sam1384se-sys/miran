package lol.sam4.miran;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkRequest;
import android.os.IBinder;
import android.os.PowerManager;
import java.io.IOException;

/** Keeps one quiet connection to the server, so news arrives at once while the app is closed. */
public class NewsService extends Service implements Runnable {
    static volatile NewsService now;
    private volatile Wire.Live live;
    private volatile boolean stop, again;
    private final Object nap = new Object();
    private Thread thread;
    private PowerManager.WakeLock awake;
    private ConnectivityManager.NetworkCallback net;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate(); now = this; Home.load(this);
        awake = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "miran:news"); awake.setReferenceCounted(false);
        net = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network n) { wake(); }
            @Override public void onLost(Network n) { drop(); }
        };
        try { ((ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE)).registerNetworkCallback(new NetworkRequest.Builder().build(), net); } catch (RuntimeException e) { net = null; }
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        Notification.Builder b = News.builder(this, "run", "روشن بودن برنامه", 1).setSmallIcon(R.drawable.note).setContentTitle("میران آماده گرفتن خبرهاست").setPriority(Notification.PRIORITY_MIN).setShowWhen(false).setContentIntent(News.opens(this, "#/"));
        startForeground(1, b.build());
        if (!News.on(this)) { stopSelf(); return START_NOT_STICKY; }
        if (thread == null) { thread = new Thread(this, "news"); thread.start(); News.nextTick(this); } else wake();
        return START_STICKY;
    }

    private void wake() { synchronized (nap) { again = true; nap.notifyAll(); } }

    private void drop() { final Wire.Live l = live; if (l != null) new Thread() { @Override public void run() { l.close(); } }.start(); }

    /** Checks the connection: no answer within 15 seconds means it is dead and has to be made again. */
    void poke() {
        awake.acquire(25000); wake(); final Wire.Live l = live; if (l == null) return;
        new Thread() { @Override public void run() {
            long t = System.nanoTime();
            try { l.ping(); for (int i = 0; i < 30 && l.heard - t < 0; i++) Thread.sleep(500); if (l.heard - t < 0) l.close(); } catch (IOException e) { l.close(); } catch (InterruptedException e) { /* stopping */ }
        } }.start();
    }

    @Override public void run() {
        long wait = 5000;
        while (!stop) {
            awake.acquire(40000); int r = News.fetch(this);
            if (r == 401) { stopSelf(); return; }
            if (r == 200) try {
                live = new Wire.Live(Home.host, Home.cookie()); wait = 5000; News.fetch(this); if (stop) drop();
                while (true) { if ("n".equals(live.read())) { awake.acquire(30000); News.fetch(this); } }
            } catch (IOException e) { /* connect again below */ } finally { Wire.Live l = live; live = null; if (l != null) l.close(); }
            else Home.recheck(this);
            synchronized (nap) { if (!again && !stop) try { nap.wait(wait); } catch (InterruptedException e) { return; } if (again) { again = false; wait = 5000; } else wait = Math.min(wait * 2, 300000); }
            // A network that flickers must not turn this into a busy loop.
            try { Thread.sleep(1000); } catch (InterruptedException e) { return; }
        }
    }

    @Override public void onDestroy() {
        stop = true; if (now == this) now = null; wake(); drop();
        if (net != null) ((ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE)).unregisterNetworkCallback(net);
        if (awake.isHeld()) awake.release(); super.onDestroy();
    }
}
