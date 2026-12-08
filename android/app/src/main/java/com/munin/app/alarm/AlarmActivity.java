package com.munin.app.alarm;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Полноэкранное окно звонка поверх экрана блокировки.
 * Сделано без WebView: оно должно открыться мгновенно, даже если Munin был закрыт.
 */
public class AlarmActivity extends Activity {
    private TextView clock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SimpleDateFormat format = new SimpleDateFormat("HH:mm", Locale.forLanguageTag("ru"));

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            clock.setText(format.format(new Date()));
            handler.postDelayed(this, 10_000);
        }
    };

    private final BroadcastReceiver finished = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        AlarmItem item = AlarmService.current;
        if (item == null) {
            finish();
            return;
        }
        setContentView(buildLayout(item.title));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // Кнопкой «Назад» будильник не выключается (Android 13+)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> { });
        }
        ContextCompat.registerReceiver(this, finished, new IntentFilter(AlarmService.ACTION_FINISHED),
                ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (AlarmService.current == null) {
            finish();
            return;
        }
        if (clock != null) handler.post(tick);
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(tick);
    }

    @Override
    protected void onDestroy() {
        try {
            unregisterReceiver(finished);
        } catch (IllegalArgumentException ignored) {
        }
        super.onDestroy();
    }

    @SuppressWarnings({"MissingSuperCall", "deprecation"})
    @Override
    public void onBackPressed() {
        // Кнопкой «Назад» будильник не выключается (Android 12 и старше)
    }

    private void send(String action) {
        startService(new Intent(this, AlarmService.class).setAction(action));
        finish();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private LinearLayout buildLayout(String title) {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(dp(32), dp(32), dp(32), dp(48));
        root.setBackgroundColor(Color.parseColor("#09090b"));

        clock = new TextView(this);
        clock.setTextColor(Color.WHITE);
        clock.setTextSize(TypedValue.COMPLEX_UNIT_SP, 84);
        clock.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        clock.setGravity(Gravity.CENTER);
        clock.setText(format.format(new Date()));
        root.addView(clock);

        TextView name = new TextView(this);
        name.setText(title);
        name.setTextColor(Color.parseColor("#a1a1aa"));
        name.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        name.setGravity(Gravity.CENTER);
        name.setPadding(0, dp(8), 0, dp(64));
        root.addView(name);

        root.addView(button("Встал", true, () -> send(AlarmService.ACTION_DISMISS)));
        root.addView(button("Ещё 5 минут", false, () -> send(AlarmService.ACTION_SNOOZE)));
        return root;
    }

    private Button button(String text, boolean primary, Runnable onClick) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, primary ? 20 : 16);
        b.setTextColor(primary ? Color.parseColor("#09090b") : Color.parseColor("#a1a1aa"));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(40));
        if (primary) bg.setColor(Color.WHITE);
        else bg.setStroke(dp(1), Color.parseColor("#3f3f46"));
        b.setBackground(bg);
        b.setOnClickListener(v -> onClick.run());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(280), dp(primary ? 64 : 52));
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        return b;
    }
}
