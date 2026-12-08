package com.munin.app.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

import androidx.core.app.NotificationCompat;

import com.munin.app.R;

/**
 * Звонок: звук, вибрация и уведомление, которое открывает полноэкранное окно
 * поверх экрана блокировки. Живёт, пока не нажали «Встал» или «Ещё 5 минут».
 */
public class AlarmService extends Service {
    public static final String ACTION_RING = "com.munin.app.alarm.SERVICE_RING";
    public static final String ACTION_DISMISS = "com.munin.app.alarm.DISMISS";
    public static final String ACTION_SNOOZE = "com.munin.app.alarm.SNOOZE";
    /** Окно звонка закрывается, когда звонок закончился */
    public static final String ACTION_FINISHED = "com.munin.app.alarm.FINISHED";

    static final String CHANNEL = "munin_alarm_ring";
    private static final int NOTIFICATION_ID = 4201;
    private static final long SNOOZE_MS = 5 * 60 * 1000L;
    /** Никто не подошёл за 10 минут: пауза и ещё одна попытка */
    private static final long AUTO_SNOOZE_MS = 10 * 60 * 1000L;

    /** Что звенит прямо сейчас (для окна звонка) */
    public static volatile AlarmItem current;

    private AlarmPlayer player;
    private Vibrator vibrator;
    private PowerManager.WakeLock wakeLock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable autoSnooze = () -> finish(false);

    @Override
    public void onCreate() {
        super.onCreate();
        player = new AlarmPlayer(this);
        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_RING.equals(action)) {
            AlarmItem item = AlarmItem.fromString(intent.getStringExtra(AlarmReceiver.EXTRA_ITEM));
            if (item == null) item = new AlarmItem("unknown:" + System.currentTimeMillis(),
                    System.currentTimeMillis(), "Будильник", "", "");
            ring(item);
        } else if (ACTION_DISMISS.equals(action)) {
            finish(true);
        } else if (ACTION_SNOOZE.equals(action)) {
            finish(false);
        } else if (current == null) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void ring(AlarmItem item) {
        // Новый звонок, пока старый ещё звенит: старый считаем отложенным
        if (current != null && !current.key.equals(item.key)) snooze(current);
        current = item;
        AlarmStore.markFired(this, item);

        Notification n = buildNotification(item);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, n);
        }

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (wakeLock == null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "munin:alarm");
            wakeLock.acquire(AUTO_SNOOZE_MS + 60_000);
        }

        AlarmStore.Settings s = AlarmStore.settings(this);
        AlarmPlayer.raiseAlarmStream(this, s.volume);
        player.start(s.sound, s.uri, s.volume, true);
        if (s.vibrate && vibrator != null && vibrator.hasVibrator()) {
            long[] pattern = {0, 800, 600};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0),
                        new android.os.VibrationAttributes.Builder()
                                .setUsage(android.os.VibrationAttributes.USAGE_ALARM).build());
            } else {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0),
                        new android.media.AudioAttributes.Builder()
                                .setUsage(android.media.AudioAttributes.USAGE_ALARM).build());
            }
        }

        handler.removeCallbacks(autoSnooze);
        handler.postDelayed(autoSnooze, AUTO_SNOOZE_MS);

        // Сразу заводим следующий звонок, чтобы он не потерялся
        AlarmScheduler.scheduleNext(this);

        // Экран включён и разблокирован: система покажет только плашку, поэтому открываем окно сами
        try {
            startActivity(new Intent(this, AlarmActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION));
        } catch (Exception ignored) {
            // Android может не разрешить: тогда остаются уведомление и полноэкранное окно
        }
    }

    private void snooze(AlarmItem item) {
        AlarmStore.setSnooze(this, item.withTime(item.key.split("#snooze")[0] + "#snooze" + System.currentTimeMillis(),
                System.currentTimeMillis() + SNOOZE_MS));
    }

    /** @param done true — «Встал», false — «Ещё 5 минут» */
    private void finish(boolean done) {
        AlarmItem item = current;
        current = null;
        handler.removeCallbacks(autoSnooze);
        player.stop();
        if (vibrator != null) vibrator.cancel();
        AlarmPlayer.restoreAlarmStream(this);

        if (item != null) {
            if (done) {
                AlarmStore.addEvent(this, "done", item);
                MuninAlarmPlugin.notifyEvents();
            } else {
                snooze(item);
            }
        }
        AlarmScheduler.scheduleNext(this);

        sendBroadcast(new Intent(ACTION_FINISHED).setPackage(getPackageName()));
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    static void createChannel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Будильник", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Звонок будильника Munin");
        ch.setSound(null, null); // звук играет сам будильник
        ch.enableVibration(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }

    private Notification buildNotification(AlarmItem item) {
        createChannel(this);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent full = PendingIntent.getActivity(this, 10,
                new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION),
                flags);
        PendingIntent dismiss = PendingIntent.getService(this, 11,
                new Intent(this, AlarmService.class).setAction(ACTION_DISMISS), flags);
        PendingIntent snooze = PendingIntent.getService(this, 12,
                new Intent(this, AlarmService.class).setAction(ACTION_SNOOZE), flags);
        String time = android.text.format.DateFormat.getTimeFormat(this).format(new java.util.Date(item.at));
        return new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_alarm)
                .setContentTitle(item.title)
                .setContentText(time + " · Munin")
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setFullScreenIntent(full, true)
                .setContentIntent(full)
                .addAction(0, "Встал", dismiss)
                .addAction(0, "Ещё 5 минут", snooze)
                .build();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(autoSnooze);
        player.stop();
        if (vibrator != null) vibrator.cancel();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
