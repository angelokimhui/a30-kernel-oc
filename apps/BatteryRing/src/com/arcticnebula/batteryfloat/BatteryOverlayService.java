package com.arcticnebula.batteryfloat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.BatteryManager;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;

public class BatteryOverlayService extends Service {
    private static final String CHANNEL_ID = "battery_ring";
    private static final int NOTIFICATION_ID = 1001;

    private WindowManager windowManager;
    private BatteryRingView ringView;
    private BroadcastReceiver batteryReceiver;
    private boolean receiverRegistered;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification());

        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return;
        }

        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        addOverlay();
        registerBatteryReceiver();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ringView == null) {
            windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
            addOverlay();
        }
        if (!receiverRegistered) {
            registerBatteryReceiver();
        }
        return START_STICKY;
    }

    private void addOverlay() {
        ringView = new BatteryRingView(this);
        int size = dp(44);

        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                size, size,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.END;
        lp.x = dp(8);
        lp.y = dp(72);
        windowManager.addView(ringView, lp);
    }

    private void registerBatteryReceiver() {
        batteryReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL;
                if (level >= 0 && scale > 0 && ringView != null) {
                    int pct = Math.round(level * 100f / scale);
                    ringView.setBattery(pct, charging);
                }
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
        Intent sticky = registerReceiver(batteryReceiver, filter);
        receiverRegistered = true;
        if (sticky != null) {
            batteryReceiver.onReceive(this, sticky);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "Battery Ring", NotificationManager.IMPORTANCE_MIN);
            channel.setDescription("Keeps the floating battery ring active");
            channel.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setSmallIcon(android.R.drawable.ic_menu_info_details)
                .setContentTitle("Battery Ring")
                .setContentText("Floating battery indicator active")
                .setOngoing(true)
                .build();
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onDestroy() {
        if (receiverRegistered) {
            try {
                unregisterReceiver(batteryReceiver);
            } catch (IllegalArgumentException ignored) {
            }
            receiverRegistered = false;
        }
        if (ringView != null && windowManager != null) {
            try {
                windowManager.removeView(ringView);
            } catch (IllegalArgumentException ignored) {
            }
            ringView = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    static class BatteryRingView extends View {
        private final Paint backgroundPaint;
        private final Paint ringBackgroundPaint;
        private final Paint ringPaint;
        private final Paint textPaint;
        private int level = 100;
        private boolean charging = false;

        BatteryRingView(Context context) {
            super(context);
            float density = getResources().getDisplayMetrics().density;

            backgroundPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            backgroundPaint.setStyle(Paint.Style.FILL);
            backgroundPaint.setColor(Color.argb(185, 16, 20, 26));

            ringBackgroundPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            ringBackgroundPaint.setStyle(Paint.Style.STROKE);
            ringBackgroundPaint.setStrokeWidth(4f * density);
            ringBackgroundPaint.setStrokeCap(Paint.Cap.ROUND);
            ringBackgroundPaint.setColor(Color.argb(110, 255, 255, 255));

            ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            ringPaint.setStyle(Paint.Style.STROKE);
            ringPaint.setStrokeWidth(4f * density);
            ringPaint.setStrokeCap(Paint.Cap.ROUND);

            textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            textPaint.setColor(Color.WHITE);
            textPaint.setTextAlign(Paint.Align.CENTER);
            textPaint.setTypeface(Typeface.DEFAULT_BOLD);
        }

        void setBattery(int pct, boolean isCharging) {
            int clamped = Math.max(0, Math.min(100, pct));
            if (clamped == level && isCharging == charging) {
                return;
            }
            level = clamped;
            charging = isCharging;
            invalidate();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float density = getResources().getDisplayMetrics().density;
            float cx = getWidth() / 2f;
            float cy = getHeight() / 2f;
            float stroke = 4f * density;
            float radius = Math.min(getWidth(), getHeight()) / 2f - stroke / 2f - 1f * density;

            canvas.drawCircle(cx, cy, radius + stroke / 2f + 1f * density, backgroundPaint);

            RectF oval = new RectF(cx - radius, cy - radius, cx + radius, cy + radius);
            canvas.drawArc(oval, -90f, 360f, false, ringBackgroundPaint);

            if (charging) {
                ringPaint.setColor(Color.rgb(52, 211, 235));
            } else if (level <= 15) {
                ringPaint.setColor(Color.rgb(255, 82, 82));
            } else if (level <= 30) {
                ringPaint.setColor(Color.rgb(255, 176, 32));
            } else {
                ringPaint.setColor(Color.rgb(52, 211, 153));
            }
            float sweep = 360f * level / 100f;
            if (sweep > 0f) {
                canvas.drawArc(oval, -90f, sweep, false, ringPaint);
            }

            String label = level + "%";
            textPaint.setTextSize(radius * (label.length() > 3 ? 0.56f : 0.66f));
            float baseline = cy - (textPaint.descent() + textPaint.ascent()) / 2f;
            canvas.drawText(label, cx, baseline, textPaint);
        }
    }
}
