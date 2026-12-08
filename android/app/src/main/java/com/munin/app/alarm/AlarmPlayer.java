package com.munin.app.alarm;

import android.content.ContentResolver;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.munin.app.R;

/**
 * Играет звук по кругу через поток будильника: его слышно в «Не беспокоить»
 * (если там разрешены будильники) и при выключенном звуке звонка.
 */
public class AlarmPlayer {
    private static final String TAG = "MuninAlarm";

    private final Context context;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private float volume = 1f;
    private float current = 1f;

    public AlarmPlayer(Context context) {
        this.context = context.getApplicationContext();
    }

    private static int rawFor(String sound) {
        switch (sound) {
            case "bells": return R.raw.alarm_bells;
            case "soft": return R.raw.alarm_soft;
            case "siren": return R.raw.alarm_siren;
            default: return R.raw.alarm_classic;
        }
    }

    private Uri rawUri(int id) {
        return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + id);
    }

    /**
     * @param volumePercent 10–100, доля от громкости будильника телефона
     * @param gradual       начать тише и за 15 секунд дойти до полной громкости
     */
    public void start(String sound, String uri, int volumePercent, boolean gradual) {
        stop();
        volume = volumePercent / 100f;
        boolean external = ("custom".equals(sound) || "system".equals(sound)) && uri != null && !uri.isEmpty();
        Uri source = external ? Uri.parse(uri) : rawUri(rawFor(sound));
        try {
            player = create(source);
        } catch (Exception e) {
            // Файл удалили или телефон ещё не разблокирован после перезагрузки:
            // будильник всё равно должен прозвенеть
            Log.w(TAG, "Звук не открылся, играю классический", e);
            try {
                player = create(rawUri(R.raw.alarm_classic));
            } catch (Exception e2) {
                Log.e(TAG, "Не удалось включить звук", e2);
                return;
            }
        }
        current = gradual ? volume * 0.3f : volume;
        player.setVolume(current, current);
        player.start();
        if (gradual) handler.postDelayed(ramp, 1000);
    }

    private MediaPlayer create(Uri source) throws Exception {
        MediaPlayer p = new MediaPlayer();
        try {
            p.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            p.setDataSource(context, source);
            p.setLooping(true);
            p.prepare();
            return p;
        } catch (Exception e) {
            p.release();
            throw e;
        }
    }

    private final Runnable ramp = new Runnable() {
        @Override
        public void run() {
            if (player == null) return;
            current = Math.min(volume, current + volume * 0.05f);
            player.setVolume(current, current);
            if (current < volume) handler.postDelayed(this, 1000);
        }
    };

    public void stop() {
        handler.removeCallbacks(ramp);
        if (player != null) {
            try {
                player.stop();
            } catch (IllegalStateException ignored) {
            }
            player.release();
            player = null;
        }
    }

    // --- Громкость будильника телефона ---

    /** Если будильник телефона почти на нуле, поднимаем его на время звонка. */
    public static void raiseAlarmStream(Context c, int volumePercent) {
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
        int now = am.getStreamVolume(AudioManager.STREAM_ALARM);
        int need = Math.max(1, Math.round(max * Math.max(volumePercent, 50) / 100f));
        if (now < need) {
            AlarmStore.saveVolume(c, now);
            try {
                am.setStreamVolume(AudioManager.STREAM_ALARM, need, 0);
            } catch (SecurityException ignored) {
            }
        }
    }

    public static void restoreAlarmStream(Context c) {
        int saved = AlarmStore.takeSavedVolume(c);
        if (saved < 0) return;
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        try {
            am.setStreamVolume(AudioManager.STREAM_ALARM, saved, 0);
        } catch (SecurityException ignored) {
        }
    }
}
