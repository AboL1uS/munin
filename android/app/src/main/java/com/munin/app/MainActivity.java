package com.munin.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.munin.app.alarm.MuninAlarmPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Свой плагин регистрируется до super.onCreate
        registerPlugin(MuninAlarmPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
