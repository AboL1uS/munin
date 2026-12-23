package com.munin.app.alarm;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.munin.app.MainActivity;
import com.munin.app.R;

/**
 * Таймер фокуса. Обычное уведомление в нужную минуту: страница Munin в фоне засыпает,
 * поэтому сигнал подаёт система. В отличие от будильника, не звенит по кругу.
 */
public class TimerReceiver extends BroadcastReceiver {
    private static final String TAG = "MuninTimer";
    private static final String CHANNEL = "munin_timer";
    private static final String CHANNEL_SILENT = "munin_timer_silent";
    private static final int NOTIFICATION_ID = 4202;
    private static final String TITLE = "title";
    private static final String TEXT = "text";
    private static final String SILENT = "silent";

    static void start(Context c, long at, String title, String text, boolean silent) {
        cancel(c);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = intent(c, title, text, silent);
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                return;
            }
        } catch (SecurityException e) {
            Log.w(TAG, "Система не дала точное время", e);
        }
        // Без разрешения сигнал всё равно придёт, но может опоздать на пару минут
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    }

    static void cancel(Context c) {
        c.getSystemService(AlarmManager.class).cancel(intent(c, "", "", false));
        c.getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID);
    }

    private static PendingIntent intent(Context c, String title, String text, boolean silent) {
        Intent i = new Intent(c, TimerReceiver.class).putExtra(TITLE, title).putExtra(TEXT, text).putExtra(SILENT, silent);
        return PendingIntent.getBroadcast(c, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void createChannels(NotificationManager nm) {
        NotificationChannel loud = new NotificationChannel(CHANNEL, "Таймер", NotificationManager.IMPORTANCE_HIGH);
        loud.setDescription("Конец фокуса и перерыва");
        loud.enableVibration(true);
        nm.createNotificationChannel(loud);
        NotificationChannel silent = new NotificationChannel(CHANNEL_SILENT, "Таймер без звука", NotificationManager.IMPORTANCE_DEFAULT);
        silent.setSound(null, null);
        nm.createNotificationChannel(silent);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        createChannels(nm);
        PendingIntent open = PendingIntent.getActivity(context, 4,
                new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        nm.notify(NOTIFICATION_ID, new NotificationCompat.Builder(context,
                intent.getBooleanExtra(SILENT, false) ? CHANNEL_SILENT : CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_alarm)
                .setContentTitle(intent.getStringExtra(TITLE))
                .setContentText(intent.getStringExtra(TEXT))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }
}
