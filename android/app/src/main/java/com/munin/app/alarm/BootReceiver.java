package com.munin.app.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * После перезагрузки, смены времени или обновления приложения система забывает будильники.
 * Заводим ближайший заново из сохранённого списка.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        AlarmScheduler.scheduleNext(context);
    }
}
