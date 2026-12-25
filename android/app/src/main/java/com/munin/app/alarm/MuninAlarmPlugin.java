package com.munin.app.alarm;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.lang.ref.WeakReference;

/** Мост между интерфейсом Munin (JavaScript) и нативным будильником. */
@CapacitorPlugin(
        name = "MuninAlarm",
        permissions = @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS}))
public class MuninAlarmPlugin extends Plugin {
    private static WeakReference<MuninAlarmPlugin> instance = new WeakReference<>(null);
    private AlarmPlayer preview;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable stopPreviewLater = this::stopPreviewNow;

    @Override
    public void load() {
        instance = new WeakReference<>(this);
        AlarmService.createChannel(getContext());
    }

    /** Звонок закончился «Встал», пока Munin открыт: сказать интерфейсу забрать события. */
    static void notifyEvents() {
        MuninAlarmPlugin p = instance.get();
        if (p != null) p.notifyListeners("alarmEvent", new JSObject());
    }

    /** Получить список звонков и настройки, завести ближайший. */
    @PluginMethod
    public void sync(PluginCall call) {
        JSONArray alarms = call.getArray("alarms", new JSArray());
        JSONObject settings = call.getObject("settings", new JSObject());
        AlarmStore.save(getContext(), alarms, settings);
        long next = AlarmScheduler.scheduleNext(getContext());
        JSObject r = new JSObject();
        r.put("next", next);
        call.resolve(r);
    }

    @PluginMethod
    public void consumeEvents(PluginCall call) {
        JSObject r = new JSObject();
        r.put("events", AlarmStore.takeEvents(getContext()));
        call.resolve(r);
    }

    /** Проверка: звонок через несколько секунд. Можно закрыть Munin и заблокировать экран. */
    @PluginMethod
    public void test(PluginCall call) {
        long at = System.currentTimeMillis() + call.getInt("seconds", 60) * 1000L;
        AlarmStore.setTest(getContext(), new AlarmItem("test#" + at, at, "Проверка будильника", "", ""));
        JSObject r = new JSObject();
        r.put("next", AlarmScheduler.scheduleNext(getContext()));
        call.resolve(r);
    }

    // --- Таймер фокуса ---

    @PluginMethod
    public void startTimer(PluginCall call) {
        Long at = call.getLong("at");
        if (at == null) {
            call.reject("Не указано время");
            return;
        }
        TimerReceiver.start(getContext(), at, call.getString("title", "Munin"), call.getString("text", ""),
                Boolean.TRUE.equals(call.getBoolean("silent", false)));
        call.resolve();
    }

    @PluginMethod
    public void cancelTimer(PluginCall call) {
        TimerReceiver.cancel(getContext());
        call.resolve();
    }

    // --- Разрешения и настройки телефона ---

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled());
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        r.put("exactAlarms", Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms());
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        r.put("battery", pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        r.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
        r.put("android", Build.VERSION.RELEASE);
        r.put("maker", Build.MANUFACTURER);
        call.resolve(r);
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsResult");
        } else {
            status(call);
        }
    }

    @PermissionCallback
    private void notificationsResult(PluginCall call) {
        status(call);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String which = call.getString("which", "app");
        String pkg = getContext().getPackageName();
        Intent i;
        switch (which) {
            case "battery":
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + pkg));
                break;
            case "exactAlarms":
                i = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                        ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg))
                        : appDetails(pkg);
                break;
            case "fullScreen":
                i = Build.VERSION.SDK_INT >= 34
                        ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + pkg))
                        : appDetails(pkg);
                break;
            case "notifications":
                i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
                break;
            default:
                i = appDetails(pkg);
        }
        try {
            getActivity().startActivity(i);
        } catch (Exception e) {
            getActivity().startActivity(appDetails(pkg));
        }
        call.resolve();
    }

    private static Intent appDetails(String pkg) {
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
    }

    // --- Выбор звука ---

    @PluginMethod
    public void pickSystemSound(PluginCall call) {
        Intent i = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
                .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
                .putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Звук будильника")
                .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
                .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, false);
        String current = call.getString("uri");
        if (current != null && !current.isEmpty()) {
            i.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(current));
        }
        startActivityForResult(call, i, "systemSoundResult");
    }

    @ActivityCallback
    private void systemSoundResult(PluginCall call, ActivityResult result) {
        Intent data = result.getData();
        Uri uri = data != null ? data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI) : null;
        if (uri == null) {
            call.reject("cancelled");
            return;
        }
        String name = "Звук телефона";
        Ringtone r = RingtoneManager.getRingtone(getContext(), uri);
        if (r != null) name = r.getTitle(getContext());
        JSObject o = new JSObject();
        o.put("uri", uri.toString());
        o.put("name", name);
        call.resolve(o);
    }

    @PluginMethod
    public void pickFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("audio/*");
        startActivityForResult(call, i, "fileResult");
    }

    @ActivityCallback
    private void fileResult(PluginCall call, ActivityResult result) {
        Intent data = result.getData();
        Uri uri = data != null ? data.getData() : null;
        if (uri == null) {
            call.reject("cancelled");
            return;
        }
        // Чтобы файл открывался и после перезапуска телефона
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {
        }
        String name = "Свой файл";
        try (Cursor cur = getContext().getContentResolver().query(uri,
                new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cur != null && cur.moveToFirst()) name = cur.getString(0);
        } catch (Exception ignored) {
        }
        JSObject o = new JSObject();
        o.put("uri", uri.toString());
        o.put("name", name);
        call.resolve(o);
    }

    @PluginMethod
    public void preview(PluginCall call) {
        stopPreviewNow();
        preview = new AlarmPlayer(getContext());
        preview.start(call.getString("sound", "classic"), call.getString("uri", ""),
                call.getInt("volume", 80), false);
        handler.postDelayed(stopPreviewLater, 10_000);
        call.resolve();
    }

    @PluginMethod
    public void stopPreview(PluginCall call) {
        stopPreviewNow();
        call.resolve();
    }

    private void stopPreviewNow() {
        handler.removeCallbacks(stopPreviewLater);
        if (preview != null) {
            preview.stop();
            preview = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopPreviewNow();
    }
}
