package com.bakelite.kitchen;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 只登记最早一次唤醒。收到广播后按最新截止时间处理同批到期项，再登记下一次。
 * 广播和 WebView 桥在同一进程的不同线程运行，登记、认领和撤销共用一把锁。
 */
final class KitchenReminders {
    private static final String CHANNEL = "kitchen_timers";
    private static final String ENTRIES = "entries";
    private static final String ENABLED = "enabled";
    private static final int NOTIFICATION = 1;
    private static boolean foreground;
    private static boolean failed;
    private static boolean inexact;

    private KitchenReminders() {}

    private static SharedPreferences store(Context c) {
        return c.getSharedPreferences("kitchen_reminders", Context.MODE_PRIVATE);
    }

    private static JSONObject load(Context c) throws JSONException {
        return new JSONObject(store(c).getString(ENTRIES, "{}"));
    }

    private static void save(Context c, JSONObject entries) {
        // 提交完成后才能把本次投递视为已认领，否则系统回收后可能重复通知。
        if (!store(c).edit().putString(ENTRIES, entries.toString()).commit()) {
            throw new IllegalStateException("保存计时提醒失败");
        }
    }

    private static boolean canNotify(Context c) {
        if (Build.VERSION.SDK_INT >= 33 &&
                c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (!nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = nm.getNotificationChannel(CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    private static boolean exact(AlarmManager manager) {
        return Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms();
    }

    static synchronized String mode(Context c) {
        if (!store(c).getBoolean(ENABLED, false)) return "off";
        if (!canNotify(c)) return "blocked";
        if (failed) return "failed";
        return !inexact && exact(c.getSystemService(AlarmManager.class)) ? "exact" : "inexact";
    }

    private static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "厨房计时到期",
                NotificationManager.IMPORTANCE_HIGH);
        channel.enableVibration(true);
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }

    static synchronized void setEnabled(Context c, boolean enabled) {
        store(c).edit().putBoolean(ENABLED, enabled).apply();
        if (enabled) ensureChannel(c);
        refresh(c);
    }

    static synchronized void visibility(Context c, boolean visible) {
        foreground = visible;
        refresh(c);
    }

    static synchronized void sync(Context c, String payload) {
        try {
            JSONArray requested = new JSONArray(payload);
            JSONObject old = load(c);
            JSONObject next = new JSONObject();
            for (int i = 0; i < requested.length(); i++) {
                JSONObject item = requested.getJSONObject(i);
                String key = item.getString("key");
                long at = item.getLong("at");
                if (key.isEmpty() || at <= 0 || next.has(key)) throw new JSONException("无效的计时条目");
                JSONObject entry = old.optJSONObject(key);
                if (entry == null || entry.getLong("at") != at) {
                    entry = new JSONObject().put("at", at).put("token", UUID.randomUUID().toString());
                }
                String label = item.getString("label");
                entry.put("label", label.substring(0, Math.min(120, label.length())));
                next.put(key, entry);
            }
            save(c, next);
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            for (java.util.Iterator<String> keys = old.keys(); keys.hasNext();) {
                String key = keys.next();
                if (!next.has(key)) nm.cancel(old.getJSONObject(key).getString("token"), NOTIFICATION);
            }
            refresh(c);
        } catch (JSONException | RuntimeException e) {
            failed = true;
        }
    }

    static synchronized String claim(Context c, String key) {
        if (!foreground) return "wait";
        try {
            JSONObject entries = load(c);
            JSONObject entry = entries.optJSONObject(key);
            if (entry == null) return "play";
            if (entry.optBoolean("delivered")) return "delivered";
            entry.put("delivered", true);
            save(c, entries);
            refresh(c);
        } catch (JSONException | RuntimeException e) {
            failed = true;
        }
        return "play";
    }

    static synchronized void refresh(Context c) {
        try {
            JSONObject entries = load(c);
            boolean enabled = store(c).getBoolean(ENABLED, false);
            if (enabled) ensureChannel(c);
            boolean allowed = enabled && canNotify(c);
            long now = System.currentTimeMillis();
            long next = Long.MAX_VALUE;
            boolean changed = false;
            failed = false;
            for (java.util.Iterator<String> keys = entries.keys(); keys.hasNext();) {
                JSONObject entry = entries.getJSONObject(keys.next());
                if (!enabled && entry.optBoolean("delivered")) {
                    c.getSystemService(NotificationManager.class).cancel(entry.getString("token"), NOTIFICATION);
                }
                if (!allowed || entry.optBoolean("delivered")) continue;
                long at = entry.getLong("at");
                if (at > now) {
                    next = Math.min(next, at);
                } else if (!foreground) {
                    try {
                        notifyDue(c, entry);
                        entry.put("delivered", true);
                        changed = true;
                    } catch (RuntimeException e) {
                        // 通知权限可能在检查后被系统撤销，保留未投递状态让前台补报。
                        failed = true;
                    }
                }
            }
            if (changed) save(c, entries);
            schedule(c, next);
        } catch (JSONException | RuntimeException e) {
            failed = true;
        }
    }

    private static void schedule(Context c, long at) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent wake = PendingIntent.getBroadcast(c, 0, new Intent(c, KitchenTimerReceiver.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        inexact = false;
        if (at == Long.MAX_VALUE) {
            am.cancel(wake);
            return;
        }
        if (exact(am)) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake);
                return;
            } catch (SecurityException ignored) {
                // 授权检查与登记之间可能失去权限，退回允许延迟的系统提醒。
            }
        }
        inexact = true;
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake);
    }

    private static void notifyDue(Context c, JSONObject entry) throws JSONException {
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, 0, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder notification = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_kitchen_timer)
                .setContentTitle("甜帮帮 · 计时器时间到")
                .setContentText(entry.getString("label"))
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setWhen(entry.getLong("at"))
                .setOnlyAlertOnce(true)
                .setContentIntent(tap)
                .setAutoCancel(true);
        c.getSystemService(NotificationManager.class).notify(entry.getString("token"), NOTIFICATION, notification.build());
    }
}
