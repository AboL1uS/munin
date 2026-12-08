package com.munin.app.alarm;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

import com.munin.app.MainActivity;

/**
 * Заводит в системе ровно один ближайший звонок через setAlarmClock.
 * Это тот же механизм, что у стандартного будильника: срабатывает в режиме сна,
 * а в шторке и на экране блокировки видно значок будильника.
 */
public final class AlarmScheduler {
    private static final String TAG = "MuninAlarm";
    private static final int REQUEST_RING = 1;
    private static final int REQUEST_SHOW = 2;

    private AlarmScheduler() {
    }

    /** Ближайший звонок, который ещё не звенел. */
    public static AlarmItem next(Context c) {
        long now = System.currentTimeMillis();
        AlarmItem best = null;
        for (AlarmItem item : AlarmStore.alarms(c)) {
            if (item.at <= now || AlarmStore.isFired(c, item)) continue;
            if (best == null || item.at < best.at) best = item;
        }
        return best;
    }

    /** Пересчитать и завести. Возвращает время звонка или 0, если звонков нет. */
    public static long scheduleNext(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent ring = ringIntent(c, null);
        am.cancel(ring);

        AlarmItem item = AlarmStore.settings(c).enabled ? next(c) : null;
        if (item == null) {
            Log.i(TAG, "Звонков нет");
            return 0;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
            Log.w(TAG, "Нет разрешения на точные будильники");
            return -1;
        }
        Intent show = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent showPi = PendingIntent.getActivity(c, REQUEST_SHOW, show,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(item.at, showPi), ringIntent(c, item));
            Log.i(TAG, "Заведён на " + new java.util.Date(item.at) + ": " + item.title);
            return item.at;
        } catch (SecurityException e) {
            Log.e(TAG, "Система не дала завести будильник", e);
            return -1;
        }
    }

    private static PendingIntent ringIntent(Context c, AlarmItem item) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(AlarmReceiver.ACTION_RING);
        if (item != null) i.putExtra(AlarmReceiver.EXTRA_ITEM, item.toJson().toString());
        return PendingIntent.getBroadcast(c, REQUEST_RING, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
