package com.arcticnebula.batteryfloat;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private TextView status;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(24);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("Battery Ring");
        title.setTextSize(26);
        title.setTextColor(Color.rgb(32, 36, 43));
        title.setGravity(Gravity.CENTER_HORIZONTAL);

        status = new TextView(this);
        status.setTextSize(16);
        status.setPadding(0, dp(16), 0, dp(24));
        status.setGravity(Gravity.CENTER_HORIZONTAL);

        Button enable = new Button(this);
        enable.setText("Enable floating ring");
        enable.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                requestOverlayAndStart();
            }
        });

        Button stop = new Button(this);
        stop.setText("Stop floating ring");
        stop.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                stopService(new Intent(MainActivity.this, BatteryOverlayService.class));
                updateStatus();
            }
        });

        root.addView(title);
        root.addView(status);
        root.addView(enable);
        root.addView(stop);
        setContentView(root);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (Settings.canDrawOverlays(this)) {
            startOverlayService();
        }
        updateStatus();
    }

    private void requestOverlayAndStart() {
        if (!Settings.canDrawOverlays(this)) {
            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } else {
            startOverlayService();
            updateStatus();
        }
    }

    private void startOverlayService() {
        Intent svc = new Intent(this, BatteryOverlayService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
    }

    private void updateStatus() {
        boolean canOverlay = Settings.canDrawOverlays(this);
        status.setText(canOverlay
                ? "Overlay permission granted. The battery ring starts automatically and also after reboot."
                : "Please grant \"Display over other apps\" permission, then return here.");
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
