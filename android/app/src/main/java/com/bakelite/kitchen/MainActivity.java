package com.bakelite.kitchen;

import android.content.Context;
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
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSafeAreaAndStatusBar();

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
        if (webView != null) webView.removeJavascriptInterface("BakeLiteNative");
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
    }
}
