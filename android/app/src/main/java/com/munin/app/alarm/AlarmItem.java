package com.munin.app.alarm;

import org.json.JSONException;
import org.json.JSONObject;

/** Один звонок: когда, что написать на экране и какое дело отметить после «Встал». */
public class AlarmItem {
    public final String key;
    public final long at;
    public final String title;
    public final String dateKey;
    public final String blockId;

    public AlarmItem(String key, long at, String title, String dateKey, String blockId) {
        this.key = key;
        this.at = at;
        this.title = title;
        this.dateKey = dateKey;
        this.blockId = blockId;
    }

    public AlarmItem withTime(String newKey, long newAt) {
        return new AlarmItem(newKey, newAt, title, dateKey, blockId);
    }

    public JSONObject toJson() {
        JSONObject o = new JSONObject();
        try {
            o.put("key", key);
            o.put("at", at);
            o.put("title", title);
            o.put("dateKey", dateKey);
            o.put("blockId", blockId);
        } catch (JSONException ignored) {
        }
        return o;
    }

    public static AlarmItem fromJson(JSONObject o) {
        if (o == null) return null;
        return new AlarmItem(
                o.optString("key"),
                o.optLong("at"),
                o.optString("title", "Будильник"),
                o.optString("dateKey", ""),
                o.optString("blockId", ""));
    }

    public static AlarmItem fromString(String s) {
        if (s == null) return null;
        try {
            return fromJson(new JSONObject(s));
        } catch (JSONException e) {
            return null;
        }
    }
}
