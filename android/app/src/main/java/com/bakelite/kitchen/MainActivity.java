package com.bakelite.kitchen;

import android.Manifest;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private volatile boolean cookingVolumeFlipActive = false;
    private volatile boolean jsCanHandleBack = false;

    private volatile boolean closing = false;
    private final Handler alarmHandler = new Handler(Looper.getMainLooper());
    private Ringtone activeRingtone = null;
    private ToneGenerator activeToneGenerator = null;
    private Vibrator activeVibrator = null;
    private final Runnable autoStopAlarmRunnable = this::stopNativeAlarmInternal;
    private final Runnable releaseToneRunnable = this::releaseActiveTone;

    private static final long MAX_BACKUP_BYTES = 200L * 1024L * 1024L;
    private static final long BACKUP_CACHE_TTL_MS = 24L * 60L * 60L * 1000L;
    private final ConcurrentHashMap<String, BackupExportSession> backupSessions = new ConcurrentHashMap<>();
    private final ExecutorService backupIoExecutor = Executors.newSingleThreadExecutor();
    private ActivityResultLauncher<Intent> createBackupDocLauncher;
    private ActivityResultLauncher<String> requestNotifications;
    private volatile File pendingSafBackupFile = null;
    private volatile String pendingSafFileName = null;

    private static final class BackupExportSession {
        final File tempFile;
        final String fileName;
        final BufferedOutputStream outputStream;
        long bytesWritten = 0L;

        BackupExportSession(File tempFile, String fileName, BufferedOutputStream outputStream) {
            this.tempFile = tempFile;
            this.fileName = fileName;
            this.outputStream = outputStream;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSafeAreaAndStatusBar();

        requestNotifications = registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
            KitchenReminders.refresh(this);
            dispatchReminderState();
        });

        // Android 7~9 (API 24~28) 导出备份兜底：使用系统 SAF 文件创建器，无需申请存储权限
        createBackupDocLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> handleSafBackupPickerResult(result.getResultCode(), result.getData())
        );

        WebView webView = getLiveWebView();
        if (webView != null) {
            webView.addJavascriptInterface(new BakeLiteNativeBridge(), "BakeLiteNative");
        }

        // 接管安卓物理返回键 / 边缘侧滑返回，交给前端路由或抽屉平滑返回
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getLiveWebView();
                if (wv != null && jsCanHandleBack) {
                    wv.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('bakelite-android-back'));",
                            null
                    );
                } else {
                    setEnabled(false);
                    try {
                        getOnBackPressedDispatcher().onBackPressed();
                    } finally {
                        setEnabled(true);
                    }
                }
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        KitchenReminders.visibility(this, true);
        dispatchReminderState();
    }

    @Override
    public void onPause() {
        KitchenReminders.visibility(this, false);
        super.onPause();
    }

    private void dispatchReminderState() {
        runOnUiThread(() -> {
            WebView view = getLiveWebView();
            if (view != null) view.evaluateJavascript(
                    "window.dispatchEvent(new Event('bakelite-reminders-changed'));", null);
        });
    }

    private void configureReminders(String action) {
        if (closing || isFinishing() || isDestroyed()) return;
        Uri app = Uri.fromParts("package", getPackageName(), null);
        try {
            if ("disable".equals(action)) {
                KitchenReminders.setEnabled(this, false);
            } else if ("enable".equals(action)) {
                KitchenReminders.setEnabled(this, true);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                    requestNotifications.launch(Manifest.permission.POST_NOTIFICATIONS);
                }
            } else if ("accuracy".equals(action) && Build.VERSION.SDK_INT >= 31) {
                startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app));
            } else if ("notifications".equals(action)) {
                if (Build.VERSION.SDK_INT >= 26) {
                    startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                } else {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
                }
            }
        } catch (RuntimeException unavailable) {
            // 定制系统可能没有分项设置入口，仍然保留前台计时。
            try {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
            } catch (RuntimeException ignored) { }
        }
        dispatchReminderState();
    }

    @Override
    public void onDestroy() {
        try {
            disposeNativeBridge();
        } finally {
            super.onDestroy();
        }
    }

    @Override
    public void onDetachedFromWindow() {
        try {
            disposeNativeBridge();
        } finally {
            // Capacitor 6 在这里销毁 WebView，初始化失败时其 bridge 可能为空。
            if (getBridge() != null) super.onDetachedFromWindow();
        }
    }

    private WebView getLiveWebView() {
        return closing || isDestroyed() || getBridge() == null ? null : getBridge().getWebView();
    }

    private void disposeNativeBridge() {
        if (closing) return;
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        closing = true;
        cookingVolumeFlipActive = false;
        jsCanHandleBack = false;
        alarmHandler.removeCallbacksAndMessages(null);
        stopNativeAlarmInternal();
        Window window = getWindow();
        if (window != null) window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        closeAllBackupSessions();
        backupIoExecutor.shutdownNow();
        if (webView != null) webView.removeJavascriptInterface("BakeLiteNative");
    }

    private File getBackupCacheDir() throws IOException {
        File dir = new File(getCacheDir(), "backups");
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("无法创建备份缓存目录");
        }
        return dir;
    }

    private void cleanupStaleBackupCache(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - BACKUP_CACHE_TTL_MS;
        for (File f : files) {
            if (f.isFile() && f.lastModified() < cutoff) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }

    private String sanitizeBackupFileName(@Nullable String rawName) {
        String name = rawName == null ? "" : rawName.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        while (name.contains("..")) {
            name = name.replace("..", "_");
        }
        name = name.replaceAll("^\\.+", "");
        if (name.isEmpty()) {
            name = "甜帮帮_备份.json";
        }
        if (!name.toLowerCase().endsWith(".json")) {
            name = name + ".json";
        }
        if (name.length() > 80) {
            name = name.substring(0, 75) + ".json";
        }
        return name;
    }

    private String makeJsonResult(boolean ok, @Nullable String mode, @Nullable String fileName, @Nullable String displayPath, @Nullable String sessionId, @Nullable String error) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("ok", ok);
            if (mode != null) obj.put("mode", mode);
            if (fileName != null) obj.put("fileName", fileName);
            if (displayPath != null) obj.put("displayPath", displayPath);
            if (sessionId != null) obj.put("sessionId", sessionId);
            if (error != null) obj.put("error", error);
        } catch (Exception ignored) {
            return ok ? "{\"ok\":true}" : "{\"ok\":false,\"error\":\"内部序列化失败\"}";
        }
        return obj.toString();
    }

    private void closeSessionQuietly(@Nullable BackupExportSession session, boolean deleteTemp) {
        if (session == null) return;
        try {
            session.outputStream.close();
        } catch (IOException ignored) {
            // ignore
        }
        if (deleteTemp && session.tempFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            session.tempFile.delete();
        }
    }

    private void closeAllBackupSessions() {
        for (Map.Entry<String, BackupExportSession> entry : backupSessions.entrySet()) {
            closeSessionQuietly(entry.getValue(), true);
        }
        backupSessions.clear();
        File safFile = pendingSafBackupFile;
        pendingSafBackupFile = null;
        pendingSafFileName = null;
        if (safFile != null && safFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            safFile.delete();
        }
    }

    private void copyFileToStream(File src, OutputStream out) throws IOException {
        byte[] buffer = new byte[32 * 1024];
        try (InputStream in = new FileInputStream(src)) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            out.flush();
        }
    }

    private String queryDisplayName(Uri uri, String fallbackName) {
        try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String resolved = cursor.getString(idx);
                    if (resolved != null && !resolved.trim().isEmpty()) return resolved.trim();
                }
            }
        } catch (Exception ignored) {
            // ignore
        }
        return fallbackName;
    }

    private String saveBackupViaMediaStore(File sourceFile, String fileName) throws IOException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            throw new IOException("当前系统版本不支持 MediaStore.Downloads");
        }
        ContentResolver resolver = getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/甜帮帮");
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri targetUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (targetUri == null) {
            throw new IOException("无法在下载目录创建备份文件");
        }
        boolean committed = false;
        try {
            try (OutputStream out = resolver.openOutputStream(targetUri)) {
                if (out == null) throw new IOException("无法写入下载目录");
                copyFileToStream(sourceFile, out);
            }
            ContentValues doneValues = new ContentValues();
            doneValues.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(targetUri, doneValues, null, null);
            committed = true;
            return queryDisplayName(targetUri, fileName);
        } finally {
            if (!committed) {
                try {
                    resolver.delete(targetUri, null, null);
                } catch (Exception ignored) {
                    // ignore
                }
            }
        }
    }

    private void dispatchNativeBackupEvent(String jsonPayload) {
        runOnUiThread(() -> {
            WebView wv = getLiveWebView();
            if (wv != null) {
                wv.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('bakelite-native-backup-result', { detail: " + jsonPayload + " }));",
                        null
                );
            }
        });
    }

    private void handleSafBackupPickerResult(int resultCode, @Nullable Intent data) {
        final File sourceFile = pendingSafBackupFile;
        final String fileName = pendingSafFileName != null ? pendingSafFileName : "甜帮帮_备份.json";
        pendingSafBackupFile = null;
        pendingSafFileName = null;

        if (sourceFile == null || !sourceFile.exists()) {
            dispatchNativeBackupEvent(makeJsonResult(false, "save", fileName, null, null, "备份临时文件已失效，请重新导出"));
            return;
        }
        final Uri targetUri = resultCode == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (targetUri == null) {
            //noinspection ResultOfMethodCallIgnored
            sourceFile.delete();
            dispatchNativeBackupEvent(makeJsonResult(false, "save", fileName, null, null, "CANCELLED"));
            return;
        }
        backupIoExecutor.execute(() -> {
            try (OutputStream out = getContentResolver().openOutputStream(targetUri)) {
                if (out == null) throw new IOException("无法写入所选位置");
                copyFileToStream(sourceFile, out);
                String actualName = queryDisplayName(targetUri, fileName);
                dispatchNativeBackupEvent(makeJsonResult(true, "save", actualName, "所选保存位置/" + actualName, null, null));
            } catch (Exception err) {
                dispatchNativeBackupEvent(makeJsonResult(false, "save", fileName, null, null, "保存备份文件失败，请重试"));
            } finally {
                //noinspection ResultOfMethodCallIgnored
                sourceFile.delete();
            }
        });
    }

    private Intent buildNativeBackupShareChooser(File backupFile, String fileName) {
        Uri contentUri = FileProvider.getUriForFile(
                this,
                getPackageName() + ".fileprovider",
                backupFile
        );
        Intent shareIntent = new Intent(Intent.ACTION_SEND);
        shareIntent.setType("application/json");
        shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
        shareIntent.putExtra(Intent.EXTRA_SUBJECT, fileName);
        shareIntent.putExtra(Intent.EXTRA_TITLE, fileName);
        shareIntent.setClipData(ClipData.newRawUri(fileName, contentUri));
        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

        Intent chooser = Intent.createChooser(shareIntent, "分享甜帮帮备份文件");
        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return chooser;
    }

    /**
     * 兼容 Android 15 (API 35) Edge-to-Edge 强制全屏与软键盘避让策略：
     * 1) 顶部状态栏/刘海挖孔绘制奶白 #FBF6EE，底部手势导航栏绘制纯白 #FFFFFF，消除白底栏与手势条色差；
     * 2) 同步监听 systemBars()、displayCutout() 与 ime()，软键盘弹出时自动抬高 WebView，避免底部输入框被盖住；
     * 3) 仅消耗已施加的 insets 而非直接 CONSUMED，保证 Android 15 IME 动画流畅无 FrameTracker 超时。
     */
    @SuppressWarnings("deprecation")
    private void configureSafeAreaAndStatusBar() {
        Window window = getWindow();
        if (window == null) return;

        final int topBarColor = Color.parseColor("#FBF6EE");
        final int bottomBarColor = Color.parseColor("#FFFFFF");

        WindowCompat.setDecorFitsSystemWindows(window, false);
        if (Build.VERSION.SDK_INT < 35) {
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(topBarColor);
            window.setNavigationBarColor(bottomBarColor);
        }

        View decorView = window.getDecorView();
        decorView.setBackgroundColor(topBarColor);

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            decorView.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }

        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            final EdgeToEdgeBarDrawable barDrawable = new EdgeToEdgeBarDrawable(topBarColor, bottomBarColor);
            contentRoot.setBackground(barDrawable);
            ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                boolean imeVisible = ime.bottom > bars.bottom;
                int bottomPad = Math.max(bars.bottom, ime.bottom);
                barDrawable.setBottomBarHeight(imeVisible ? 0 : bars.bottom);
                v.setPadding(bars.left, bars.top, bars.right, bottomPad);
                return new WindowInsetsCompat.Builder(windowInsets)
                        .setInsets(
                                WindowInsetsCompat.Type.systemBars()
                                        | WindowInsetsCompat.Type.displayCutout()
                                        | WindowInsetsCompat.Type.ime(),
                                Insets.NONE
                        )
                        .build();
            });
            ViewCompat.requestApplyInsets(contentRoot);
        }
    }

    private static final class EdgeToEdgeBarDrawable extends Drawable {
        private final Paint topPaint = new Paint();
        private final Paint bottomPaint = new Paint();
        private int bottomBarHeight = 0;

        EdgeToEdgeBarDrawable(int topColor, int bottomColor) {
            topPaint.setColor(topColor);
            bottomPaint.setColor(bottomColor);
        }

        void setBottomBarHeight(int height) {
            if (bottomBarHeight != height) {
                bottomBarHeight = Math.max(0, height);
                invalidateSelf();
            }
        }

        @Override
        public void draw(@NonNull Canvas canvas) {
            Rect bounds = getBounds();
            canvas.drawRect(bounds, topPaint);
            if (bottomBarHeight > 0 && bounds.height() > bottomBarHeight) {
                canvas.drawRect(
                        bounds.left,
                        bounds.bottom - bottomBarHeight,
                        bounds.right,
                        bounds.bottom,
                        bottomPaint
                );
            }
        }

        @Override
        public void setAlpha(int alpha) {
            topPaint.setAlpha(alpha);
            bottomPaint.setAlpha(alpha);
        }

        @Override
        public void setColorFilter(@Nullable ColorFilter colorFilter) {
            topPaint.setColorFilter(colorFilter);
            bottomPaint.setColorFilter(colorFilter);
        }

        @Override
        @SuppressWarnings("deprecation")
        public int getOpacity() {
            return PixelFormat.OPAQUE;
        }
    }

    private Vibrator getNativeVibrator() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        return (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
    }

    /**
     * 触发安卓原生高可靠厨房计时器到期响铃 + 持续震动（绕过 WebView 音频自动播放限制，
     * 使用闹钟音频通道确保媒体静音时也能听清，15 秒后自动停止或点「知道了」立刻停止）。
     */
    @SuppressWarnings("deprecation")
    private void startNativeAlarm() {
        runOnUiThread(() -> {
            if (closing || isFinishing() || isDestroyed()) return;
            stopNativeAlarmInternal();

            // 1. 原生强震动波形（循环直至用户点“知道了”或 15 秒超时）
            try {
                Vibrator vibrator = getNativeVibrator();
                if (vibrator != null && vibrator.hasVibrator()) {
                    activeVibrator = vibrator;
                    long[] pattern = new long[]{0, 450, 180, 450, 180, 650, 350};
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        int[] amplitudes = new int[]{0, 255, 0, 255, 0, 255, 0};
                        vibrator.vibrate(VibrationEffect.createWaveform(pattern, amplitudes, 0));
                    } else {
                        vibrator.vibrate(pattern, 0);
                    }
                }
            } catch (Exception ignored) {
                // 部分无马达设备安全忽略
            }

            // 2. 优先播放实际配置的系统闹钟铃声。
            boolean ringtoneStarted = false;
            try {
                Uri alarmUri = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM);
                if (alarmUri != null) {
                    activeRingtone = RingtoneManager.getRingtone(getApplicationContext(), alarmUri);
                    if (activeRingtone != null) {
                        activeRingtone.setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_ALARM)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build());
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            activeRingtone.setLooping(true);
                        }
                        activeRingtone.play();
                        ringtoneStarted = activeRingtone.isPlaying();
                    }
                }
            } catch (RuntimeException ignored) {
                // 铃声不可用时使用蜂鸣兜底。
            }

            if (!ringtoneStarted) {
                stopActiveRingtone();
                try {
                    activeToneGenerator = new ToneGenerator(AudioManager.STREAM_ALARM, 100);
                    if (activeToneGenerator.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 2500)) {
                        alarmHandler.postDelayed(releaseToneRunnable, 2500);
                    } else {
                        releaseActiveTone();
                    }
                } catch (RuntimeException ignored) {
                    releaseActiveTone();
                }
            }

            // 15 秒安全自动止铃，防止无人值守时无限响铃。
            alarmHandler.postDelayed(autoStopAlarmRunnable, 15000);
        });
    }

    private void stopNativeAlarm() {
        runOnUiThread(this::stopNativeAlarmInternal);
    }

    private void stopActiveRingtone() {
        Ringtone ringtone = activeRingtone;
        activeRingtone = null;
        if (ringtone == null) return;
        try {
            ringtone.stop();
        } catch (RuntimeException ignored) {
            // 系统播放器可能已不可用。
        }
    }

    private void releaseActiveTone() {
        alarmHandler.removeCallbacks(releaseToneRunnable);
        ToneGenerator tone = activeToneGenerator;
        activeToneGenerator = null;
        if (tone == null) return;
        try {
            // release 会停止播放并释放原生资源。
            tone.release();
        } catch (RuntimeException ignored) {
            // 音频服务可能已不可用。
        }
    }

    private void stopNativeAlarmInternal() {
        alarmHandler.removeCallbacks(autoStopAlarmRunnable);
        stopActiveRingtone();
        releaseActiveTone();
        Vibrator vibrator = activeVibrator;
        activeVibrator = null;
        if (vibrator == null) return;
        try {
            vibrator.cancel();
        } catch (RuntimeException ignored) {
            // 震动服务可能已不可用。
        }
    }

    /**
     * 厨房实操模式下拦截一加 / iQOO 机身侧边物理音量键，转发给前端切换步骤；
     * 非实操模式正常调节手机音量。
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (!closing && !isFinishing() && cookingVolumeFlipActive) {
            int keyCode = event.getKeyCode();
            if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
                if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                    final String jsKey = keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
                            ? "AudioVolumeDown"
                            : "AudioVolumeUp";
                    runOnUiThread(() -> {
                        WebView webView = getLiveWebView();
                        if (webView != null) {
                            webView.evaluateJavascript(
                                    "window.dispatchEvent(new KeyboardEvent('keydown', { key: '" + jsKey + "', bubbles: true }));",
                                    null
                            );
                        }
                    });
                }
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private class BakeLiteNativeBridge {
        @JavascriptInterface
        public String kitchenReminderMode() {
            return KitchenReminders.mode(MainActivity.this);
        }

        @JavascriptInterface
        public void configureKitchenReminders(String action) {
            runOnUiThread(() -> configureReminders(action));
        }

        @JavascriptInterface
        public void syncKitchenTimers(String payload) {
            if (closing || payload == null) return;
            KitchenReminders.sync(MainActivity.this, payload);
            dispatchReminderState();
        }

        @JavascriptInterface
        public String claimKitchenAlarm(String key) {
            return closing ? "wait" : KitchenReminders.claim(MainActivity.this, key);
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean enabled) {
            runOnUiThread(() -> {
                if (closing || isFinishing() || isDestroyed()) return;
                Window window = getWindow();
                if (window == null) return;
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void setCookingMode(final boolean active) {
            if (!closing) cookingVolumeFlipActive = active;
        }

        @JavascriptInterface
        public void setCanHandleBack(final boolean canHandle) {
            if (!closing) jsCanHandleBack = canHandle;
        }

        @JavascriptInterface
        public void triggerKitchenAlarm(final String label) {
            startNativeAlarm();
        }

        @JavascriptInterface
        public void stopKitchenAlarm() {
            stopNativeAlarm();
        }

        @JavascriptInterface
        public String beginBackupExport(final String rawFileName) {
            if (closing || isFinishing() || isDestroyed()) {
                return makeJsonResult(false, null, null, null, null, "应用正在退出，无法导出");
            }
            try {
                File dir = getBackupCacheDir();
                cleanupStaleBackupCache(dir);
                String safeName = sanitizeBackupFileName(rawFileName);
                String sessionId = "bk_" + UUID.randomUUID().toString().replace("-", "");
                File tempFile = new File(dir, sessionId + "_" + safeName);
                BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(tempFile), 32 * 1024);
                backupSessions.put(sessionId, new BackupExportSession(tempFile, safeName, out));
                return makeJsonResult(true, null, safeName, null, sessionId, null);
            } catch (Exception err) {
                return makeJsonResult(false, null, null, null, null, "无法准备备份文件，请检查手机剩余空间");
            }
        }

        @JavascriptInterface
        public String appendBackupChunk(final String sessionId, final String chunk) {
            if (sessionId == null || chunk == null) {
                return makeJsonResult(false, null, null, null, null, "备份数据块无效");
            }
            BackupExportSession session = backupSessions.get(sessionId);
            if (session == null) {
                return makeJsonResult(false, null, null, null, null, "备份会话不存在或已过期");
            }
            try {
                byte[] bytes = chunk.getBytes(StandardCharsets.UTF_8);
                if (session.bytesWritten + bytes.length > MAX_BACKUP_BYTES) {
                    backupSessions.remove(sessionId);
                    closeSessionQuietly(session, true);
                    return makeJsonResult(false, null, session.fileName, null, null, "备份文件超出 200 MB 上限");
                }
                session.outputStream.write(bytes);
                session.bytesWritten += bytes.length;
                return makeJsonResult(true, null, session.fileName, null, sessionId, null);
            } catch (Exception err) {
                backupSessions.remove(sessionId);
                closeSessionQuietly(session, true);
                return makeJsonResult(false, null, session.fileName, null, null, "写入备份数据失败，请检查手机剩余空间");
            }
        }

        @JavascriptInterface
        public String finishBackupExport(final String sessionId, final String mode) {
            if (sessionId == null) {
                return makeJsonResult(false, mode, null, null, null, "备份会话无效");
            }
            BackupExportSession session = backupSessions.remove(sessionId);
            if (session == null) {
                return makeJsonResult(false, mode, null, null, null, "备份会话不存在或已结束");
            }
            try {
                session.outputStream.flush();
                session.outputStream.close();
            } catch (IOException err) {
                closeSessionQuietly(session, true);
                return makeJsonResult(false, mode, session.fileName, null, null, "关闭备份文件失败");
            }

            if ("share".equals(mode)) {
                try {
                    File dir = getBackupCacheDir();
                    File shareFile = new File(dir, session.fileName);
                    if (shareFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        shareFile.delete();
                    }
                    File readyFile = session.tempFile.renameTo(shareFile) ? shareFile : session.tempFile;
                    Intent chooser = buildNativeBackupShareChooser(readyFile, session.fileName);
                    runOnUiThread(() -> {
                        if (closing || isFinishing() || isDestroyed()) return;
                        try {
                            startActivity(chooser);
                        } catch (Exception ignored) {
                            // 系统分享异常静默保护
                        }
                    });
                    return makeJsonResult(true, "share", session.fileName, null, null, null);
                } catch (Exception err) {
                    //noinspection ResultOfMethodCallIgnored
                    session.tempFile.delete();
                    return makeJsonResult(false, "share", session.fileName, null, null, "拉起系统分享失败，请改用保存到下载目录");
                }
            }

            // 默认 mode = "save"：Android 10+ 免权限直存「下载/甜帮帮」；Android 7~9 调用系统保存位置选择器
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    String actualName = saveBackupViaMediaStore(session.tempFile, session.fileName);
                    return makeJsonResult(true, "save", actualName, "下载/甜帮帮/" + actualName, null, null);
                } catch (Exception err) {
                    return makeJsonResult(false, "save", session.fileName, null, null, "保存到下载目录失败，请尝试分享导出");
                } finally {
                    //noinspection ResultOfMethodCallIgnored
                    session.tempFile.delete();
                }
            } else {
                File oldPending = pendingSafBackupFile;
                if (oldPending != null && oldPending.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    oldPending.delete();
                }
                pendingSafBackupFile = session.tempFile;
                pendingSafFileName = session.fileName;
                runOnUiThread(() -> {
                    if (closing || isFinishing() || isDestroyed() || createBackupDocLauncher == null) {
                        handleSafBackupPickerResult(Activity.RESULT_CANCELED, null);
                        return;
                    }
                    Intent createIntent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    createIntent.addCategory(Intent.CATEGORY_OPENABLE);
                    createIntent.setType("application/json");
                    createIntent.putExtra(Intent.EXTRA_TITLE, session.fileName);
                    createBackupDocLauncher.launch(createIntent);
                });
                return makeJsonResult(true, "save_picker", session.fileName, null, null, null);
            }
        }

        @JavascriptInterface
        public void abortBackupExport(final String sessionId) {
            if (sessionId == null) return;
            BackupExportSession session = backupSessions.remove(sessionId);
            closeSessionQuietly(session, true);
        }
    }
}
