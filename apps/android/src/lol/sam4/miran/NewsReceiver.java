package lol.sam4.miran;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After the phone restarts, after an update of the app, and at every check of the connection. */
public class NewsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (!News.on(c)) return; NewsService s = NewsService.now;
        if (s != null) s.poke(); else { Home.load(c); News.start(c); }
        News.nextTick(c);
    }
}
