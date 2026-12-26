package lol.sam4.miran;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Fallback for phones that stop the service to save battery: asks for news every 15 minutes. */
public class NewsJob extends JobService {
    @Override public boolean onStartJob(final JobParameters p) {
        if (!News.on(this)) return false;
        new Thread() { @Override public void run() { if (NewsService.now == null) { Home.load(NewsJob.this); if (News.fetch(NewsJob.this) == 0) Home.recheck(NewsJob.this); News.start(NewsJob.this); } jobFinished(p, false); } }.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return true; }
}
