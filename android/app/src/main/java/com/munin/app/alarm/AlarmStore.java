package com.munin.app.alarm;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/**
 * Всё, что будильнику нужно знать без интерфейса: список звонков, настройки звука,
 * отложенный звонок и события для интерфейса («Встал» по такому-то делу).
 * Лежит в хранилище, доступном сразу после перезагрузки, ещё до разблокировки.
 */
public final class AlarmStore {
    private static final String PREFS = "munin_alarm";
    private static final String ALARMS = "alarms";
    private static final String FIRED = "fired";
    private static final String SNOOZE = "snooze";
    private static final String TEST = "test";
    private static final String EVENTS = "events";
    private static final String SETTINGS = "settings";
    private static final String SAVED_VOLUME = "savedVolume";

    private AlarmStore() {
    }

    private static SharedPreferences prefs(Context c) {
        return c.createDeviceProtectedStorageContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // --- Настройки ---

    public static class Settings {
        public boolean enabled = true;
        public String sound = "classic";
        public String uri = "";
        public int volume = 80;
        public boolean vibrate = true;

        public static Settings fromJson(JSONObject o) {
            Settings s = new Settings();
            if (o == null) return s;
            s.enabled = o.optBoolean("enabled", true);
            s.sound = o.optString("sound", "classic");
            s.uri = o.optString("uri", "");
            s.volume = Math.max(10, Math.min(100, o.optInt("volume", 80)));
            s.vibrate = o.optBoolean("vibrate", true);
            return s;
        }
    }

    public static Settings settings(Context c) {
        try {
            return Settings.fromJson(new JSONObject(prefs(c).getString(SETTINGS, "{}")));
        } catch (JSONException e) {
            return new Settings();
        }
    }

    // --- Список звонков из интерфейса ---

    public static synchronized void save(Context c, JSONArray alarms, JSONObject settings) {
        JSONObject fired = firedMap(c);
        // Старые отметки «уже прозвенел» больше не нужны
        long old = System.currentTimeMillis() - 2L * 24 * 3600 * 1000;
        for (Iterator<String> it = fired.keys(); it.hasNext(); ) {
            if (fired.optLong(it.next()) < old) it.remove();
        }
        SharedPreferences.Editor e = prefs(c).edit()
                .putString(ALARMS, alarms.toString())
                .putString(SETTINGS, settings.toString())
                .putString(FIRED, fired.toString());
        if (!settings.optBoolean("enabled", true)) e.remove(SNOOZE);
        e.apply();
    }

    public static List<AlarmItem> alarms(Context c) {
        List<AlarmItem> list = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString(ALARMS, "[]"));
            for (int i = 0; i < a.length(); i++) {
                AlarmItem item = AlarmItem.fromJson(a.optJSONObject(i));
                if (item != null) list.add(item);
            }
        } catch (JSONException ignored) {
        }
        AlarmItem snooze = AlarmItem.fromString(prefs(c).getString(SNOOZE, null));
        if (snooze != null) list.add(snooze);
        AlarmItem test = AlarmItem.fromString(prefs(c).getString(TEST, null));
        if (test != null) list.add(test);
        return list;
    }

    // --- «Уже прозвенел»: чтобы один звонок не повторялся ---

    private static JSONObject firedMap(Context c) {
        try {
            return new JSONObject(prefs(c).getString(FIRED, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    public static boolean isFired(Context c, AlarmItem item) {
        return firedMap(c).has(item.key);
    }

    public static synchronized void markFired(Context c, AlarmItem item) {
        JSONObject fired = firedMap(c);
        try {
            fired.put(item.key, item.at);
        } catch (JSONException ignored) {
        }
        SharedPreferences.Editor e = prefs(c).edit().putString(FIRED, fired.toString());
        AlarmItem snooze = AlarmItem.fromString(prefs(c).getString(SNOOZE, null));
        if (snooze != null && snooze.key.equals(item.key)) e.remove(SNOOZE);
        AlarmItem test = AlarmItem.fromString(prefs(c).getString(TEST, null));
        if (test != null && test.key.equals(item.key)) e.remove(TEST);
        e.apply();
    }

    // --- Отложить на 5 минут и проверочный звонок ---

    public static void setSnooze(Context c, AlarmItem item) {
        prefs(c).edit().putString(SNOOZE, item.toJson().toString()).apply();
    }

    public static void setTest(Context c, AlarmItem item) {
        prefs(c).edit().putString(TEST, item.toJson().toString()).apply();
    }

    // --- События для интерфейса ---

    public static synchronized void addEvent(Context c, String type, AlarmItem item) {
        try {
            JSONArray events = new JSONArray(prefs(c).getString(EVENTS, "[]"));
            JSONObject o = item.toJson();
            o.put("type", type);
            events.put(o);
            prefs(c).edit().putString(EVENTS, events.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    public static synchronized JSONArray takeEvents(Context c) {
        JSONArray events;
        try {
            events = new JSONArray(prefs(c).getString(EVENTS, "[]"));
        } catch (JSONException e) {
            events = new JSONArray();
        }
        prefs(c).edit().remove(EVENTS).apply();
        return events;
    }

    // --- Громкость будильника телефона, которую мы временно подняли ---

    public static void saveVolume(Context c, int v) {
        prefs(c).edit().putInt(SAVED_VOLUME, v).commit();
    }

    public static int takeSavedVolume(Context c) {
        int v = prefs(c).getInt(SAVED_VOLUME, -1);
        prefs(c).edit().remove(SAVED_VOLUME).commit();
        return v;
    }
}
