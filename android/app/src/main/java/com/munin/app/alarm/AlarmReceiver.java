package com.munin.app.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

/** Система будит приложение в нужную минуту: запускаем звонок. */
public class AlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_RING = "com.munin.app.alarm.RING";
    public static final String EXTRA_ITEM = "item";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTION_RING.equals(intent.getAction())) return;
        Intent service = new Intent(context, AlarmService.class)
                .setAction(AlarmService.ACTION_RING)
                .putExtra(EXTRA_ITEM, intent.getStringExtra(EXTRA_ITEM));
        ContextCompat.startForegroundService(context, service);
    }
}
