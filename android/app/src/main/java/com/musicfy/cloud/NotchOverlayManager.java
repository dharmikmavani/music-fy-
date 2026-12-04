package com.musicfy.cloud;

import android.animation.ValueAnimator;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.animation.LinearInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.content.ContextCompat;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.net.HttpURLConnection;
import java.net.NetworkInterface;
import java.net.URL;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class NotchOverlayManager {

    private static volatile NotchOverlayManager instance;

    public static NotchOverlayManager getInstance(Context context) {
        if (instance == null) {
            synchronized (NotchOverlayManager.class) {
                if (instance == null) {
                    instance = new NotchOverlayManager(context.getApplicationContext());
                }
            }
        }
        return instance;
    }

    private static final String PREFS_NAME = "musicfy_notch_prefs";
    private static final String KEY_OVERLAY_ENABLED = "overlay_enabled";
    private static final String KEY_DOCK_MODE = "dock_mode"; // auto | right | left | wide

    private final Context appContext;
    private final WindowManager windowManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService imgExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService statusExecutor = Executors.newSingleThreadExecutor();

    private FrameLayout rootContainer;
    private LinearLayout collapsedView;
    private LinearLayout sideBubbleView;
    private LinearLayout expandedView;
    private ImageView collapsedArt;
    private ImageView sideArt;
    private ImageView expandedArt;
    private WaveformView collapsedWave;
    private WaveformView sideWave;
    private WaveformView expandedWave;
    private TextView collapsedTitle;
    private TextView collapsedArtist;
    private TextView expandedTitle;
    private TextView expandedArtist;
    private TextView expandedMeta;
    private View progressTrack;
    private View progressFill;
    private TextView expandedCurrentTime;
    private TextView expandedTotalTime;
    private TextView dockModeBtn;
    private ControlIconView playPauseIcon;
    private View cutoutSpacer;
    private WindowManager.LayoutParams layoutParams;

    private boolean isAttached = false;
    private boolean isExpanded = false;
    private boolean isPlaying = false;
    private boolean overlayEnabled = true;
    private boolean receiverRegistered = false;
    private long lastExpandedAtMs = 0L;

    private String dockMode = "auto"; // auto | right | left | wide
    private volatile boolean systemPillActive = false;
    private volatile boolean wifiApBroadcastActive = false;

    private String currentTitle = "Music-fy";
    private String currentArtist = "Streaming";
    private String currentAlbum = "Music-fy Cloud";
    private String qualityLabel = "Lossless HD";
    private String currentArtUrl = "";
    private double currentPositionSec = 0.0;
    private double currentDurationSec = 0.0;
    private Bitmap cachedArtwork = null;
    private String cachedArtUrl = "";

    private Rect knownCutoutRect = null;

    private final Runnable autoCollapseTask = () -> {
        if (isExpanded) {
            setExpanded(false);
        }
    };

    private final Runnable systemPollTask = new Runnable() {
        @Override
        public void run() {
            if (!isAttached) return;
            refreshSystemPillStateAsync();
            mainHandler.postDelayed(this, 2500);
        }
    };

    private final BroadcastReceiver systemStatusReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null) return;
            String action = intent.getAction();
            if ("android.net.wifi.WIFI_AP_STATE_CHANGED".equals(action)) {
                int state = intent.getIntExtra("wifi_state", -1);
                if (state == 12 || state == 13) {
                    wifiApBroadcastActive = true;
                } else if (state == 10 || state == 11) {
                    wifiApBroadcastActive = false;
                }
            }
            refreshSystemPillStateAsync();
        }
    };

    private NotchOverlayManager(Context context) {
        this.appContext = context;
        this.windowManager = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
        this.overlayEnabled = context
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_OVERLAY_ENABLED, true);
        String savedDock = context
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_DOCK_MODE, "auto");
        this.dockMode = savedDock != null ? savedDock : "auto";
    }

    public void setKnownCutoutRect(Rect rect) {
        if (rect != null && rect.width() > 0 && rect.height() > 0) {
            knownCutoutRect = new Rect(rect);
            mainHandler.post(this::repositionOverlay);
        }
    }

    public boolean hasHardwareCutout() {
        return resolveCutoutRect() != null;
    }

    public boolean canDrawOverlay() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(appContext);
    }

    public boolean isOverlayEnabled() {
        return overlayEnabled;
    }

    public void setOverlayEnabled(boolean enabled) {
        this.overlayEnabled = enabled;
        appContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_OVERLAY_ENABLED, enabled)
            .apply();
        mainHandler.post(() -> {
            if (!enabled) {
                hide();
            } else if (!currentTitle.isEmpty() && isPlaying) {
                showOrUpdate(currentTitle, currentArtist, currentAlbum, currentArtUrl, isPlaying);
            }
        });
    }

    public void setQualityLabel(String label) {
        if (label == null || label.trim().isEmpty()) return;
        this.qualityLabel = label.trim();
        mainHandler.post(this::updateTextAndIcons);
    }

    public void updateProgress(double positionSec, double durationSec) {
        this.currentPositionSec = Math.max(0.0, positionSec);
        if (durationSec > 1.5) {
            this.currentDurationSec = durationSec;
        }
        mainHandler.post(this::updateProgressUi);
    }

    public void showOrUpdate(String title, String artist, String artUrl, boolean playing) {
        showOrUpdate(title, artist, this.currentAlbum, artUrl, playing);
    }

    public void showOrUpdate(String title, String artist, String album, String artUrl, boolean playing) {
        boolean trackChanged = title != null && !title.trim().equals(this.currentTitle);
        this.currentTitle = title != null && !title.trim().isEmpty() ? title.trim() : "Music-fy";
        this.currentArtist = artist != null && !artist.trim().isEmpty() ? artist.trim() : "Lossless Audio";
        if (album != null && !album.trim().isEmpty()) {
            this.currentAlbum = album.trim();
        }
        if (trackChanged) {
            this.currentPositionSec = 0.0;
            this.currentDurationSec = 0.0;
        }
        this.isPlaying = playing;

        String cleanArt = artUrl != null ? artUrl.trim() : "";
        boolean artChanged = !cleanArt.equals(this.currentArtUrl);
        this.currentArtUrl = cleanArt;

        mainHandler.post(() -> {
            if (!overlayEnabled || !canDrawOverlay()) {
                hideInternal();
                return;
            }
            ensureViewsCreated();
            updateTextAndIcons();
            updateProgressUi();
            if (artChanged) {
                loadArtworkAsync(cleanArt);
            }
            if (!isAttached) {
                attachToWindow();
            } else {
                updateCollapsedVisibility();
                repositionOverlay();
            }
            refreshSystemPillStateAsync();
            syncWaveStates(playing);
        });
    }

    public void updatePlayingState(boolean playing) {
        this.isPlaying = playing;
        mainHandler.post(() -> {
            if (playPauseIcon != null) {
                playPauseIcon.setMode(playing ? ControlIconView.Mode.PAUSE : ControlIconView.Mode.PLAY);
            }
            syncWaveStates(playing);
        });
    }

    private void syncWaveStates(boolean playing) {
        if (collapsedWave != null) collapsedWave.setPlaying(playing);
        if (sideWave != null) sideWave.setPlaying(playing);
        if (expandedWave != null) expandedWave.setPlaying(playing);
    }

    public void hide() {
        mainHandler.post(this::hideInternal);
    }

    private void hideInternal() {
        mainHandler.removeCallbacks(autoCollapseTask);
        mainHandler.removeCallbacks(systemPollTask);
        unregisterSystemReceiver();
        syncWaveStates(false);
        if (isAttached && rootContainer != null) {
            try {
                windowManager.removeViewImmediate(rootContainer);
            } catch (Exception ignored) {}
            isAttached = false;
        }
        isExpanded = false;
    }

    private void registerSystemReceiver() {
        if (receiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction("android.net.wifi.WIFI_AP_STATE_CHANGED");
            filter.addAction("android.net.conn.TETHER_STATE_CHANGED");
            ContextCompat.registerReceiver(appContext, systemStatusReceiver, filter, ContextCompat.RECEIVER_EXPORTED);
            receiverRegistered = true;
        } catch (Throwable ignored) {}
    }

    private void unregisterSystemReceiver() {
        if (!receiverRegistered) return;
        try {
            appContext.unregisterReceiver(systemStatusReceiver);
        } catch (Throwable ignored) {}
        receiverRegistered = false;
    }

    private void refreshSystemPillStateAsync() {
        statusExecutor.execute(() -> {
            boolean detected = wifiApBroadcastActive;

            // 1. Safe reflection check for SoftAP / Hotspot state
            if (!detected) {
                try {
                    WifiManager wm = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
                    if (wm != null) {
                        Method m = wm.getClass().getMethod("getWifiApState");
                        Object val = m.invoke(wm);
                        if (val instanceof Integer) {
                            int ap = (Integer) val;
                            if (ap == 12 || ap == 13) detected = true;
                        }
                    }
                } catch (Throwable ignored) {}
            }

            // 2. Active hotspot/tether interface check (ap0, swlan0, softap0, rndis0, bt-pan)
            if (!detected) {
                try {
                    Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
                    if (ifaces != null) {
                        for (NetworkInterface nif : Collections.list(ifaces)) {
                            if (!nif.isUp() || nif.isLoopback()) continue;
                            String name = nif.getName() != null ? nif.getName().toLowerCase(Locale.US) : "";
                            if (name.startsWith("p2p")) continue;
                            boolean isTether =
                                name.startsWith("ap") ||
                                name.startsWith("swlan") ||
                                name.startsWith("softap") ||
                                name.startsWith("rndis") ||
                                name.startsWith("usb") ||
                                name.startsWith("bt-pan");
                            if (isTether && nif.getInetAddresses().hasMoreElements()) {
                                detected = true;
                                break;
                            }
                        }
                    }
                } catch (Throwable ignored) {}
            }

            // 3. Active phone/VoIP call check (system call pill in status bar)
            if (!detected) {
                try {
                    AudioManager am = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
                    if (am != null) {
                        int mode = am.getMode();
                        if (mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION) {
                            detected = true;
                        }
                    }
                } catch (Throwable ignored) {}
            }

            final boolean nextState = detected;
            if (nextState != systemPillActive) {
                systemPillActive = nextState;
                mainHandler.post(() -> {
                    if (isAttached && !isExpanded) {
                        updateCollapsedVisibility();
                        repositionOverlay();
                    }
                });
            }
        });
    }

    private boolean shouldUseSideBubble() {
        if ("wide".equals(dockMode)) return false;
        if ("right".equals(dockMode) || "left".equals(dockMode)) return true;
        return systemPillActive;
    }

    private void cycleDockMode() {
        if ("auto".equals(dockMode)) dockMode = "right";
        else if ("right".equals(dockMode)) dockMode = "left";
        else if ("left".equals(dockMode)) dockMode = "wide";
        else dockMode = "auto";

        appContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DOCK_MODE, dockMode)
            .apply();

        updateTextAndIcons();
        resetAutoCollapse();
        if (isAttached && !isExpanded) {
            updateCollapsedVisibility();
            repositionOverlay();
        }
    }

    private Rect resolveCutoutRect() {
        if (knownCutoutRect != null) return knownCutoutRect;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                WindowInsets insets = windowManager.getCurrentWindowMetrics().getWindowInsets();
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null) {
                    List<Rect> rects = cutout.getBoundingRects();
                    if (rects != null && !rects.isEmpty()) {
                        knownCutoutRect = new Rect(rects.get(0));
                        return knownCutoutRect;
                    }
                }
            } catch (Exception ignored) {}
        }
        return null;
    }

    private int dp(int value) {
        DisplayMetrics dm = appContext.getResources().getDisplayMetrics();
        return Math.round(value * dm.density);
    }

    private int getScreenWidth() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return windowManager.getCurrentWindowMetrics().getBounds().width();
        }
        DisplayMetrics dm = appContext.getResources().getDisplayMetrics();
        return dm.widthPixels;
    }

    private void attachExpandTapListener(View targetView) {
        final float[] touchDown = new float[2];
        targetView.setOnTouchListener((v, event) -> {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    touchDown[0] = event.getRawX();
                    touchDown[1] = event.getRawY();
                    return true;
                case MotionEvent.ACTION_UP:
                    float dx = Math.abs(event.getRawX() - touchDown[0]);
                    float dy = Math.abs(event.getRawY() - touchDown[1]);
                    if (dx <= dp(18) && dy <= dp(18)) {
                        setExpanded(true);
                    }
                    return true;
                default:
                    return true;
            }
        });
    }

    private void ensureViewsCreated() {
        if (rootContainer != null) return;

        rootContainer = new FrameLayout(appContext);
        rootContainer.setClipChildren(false);
        rootContainer.setClipToPadding(false);
        rootContainer.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_OUTSIDE && isExpanded) {
                if (System.currentTimeMillis() - lastExpandedAtMs > 380) {
                    setExpanded(false);
                }
                return true;
            }
            return false;
        });

        // ─── 1. Wide Hardware-Notch Hug Capsule (Normal Mode) ───
        collapsedView = new LinearLayout(appContext);
        collapsedView.setOrientation(LinearLayout.HORIZONTAL);
        collapsedView.setGravity(Gravity.CENTER_VERTICAL);
        collapsedView.setClickable(true);
        collapsedView.setFocusable(false);
        GradientDrawable collapsedBg = new GradientDrawable();
        collapsedBg.setColor(0xFF000000);
        collapsedBg.setCornerRadius(dp(999));
        collapsedBg.setStroke(dp(1), 0x44FFFFFF);
        collapsedView.setBackground(collapsedBg);
        collapsedView.setPadding(dp(8), dp(4), dp(9), dp(4));

        LinearLayout leftWing = new LinearLayout(appContext);
        leftWing.setOrientation(LinearLayout.HORIZONTAL);
        leftWing.setGravity(Gravity.CENTER_VERTICAL);
        collapsedView.addView(leftWing, new LinearLayout.LayoutParams(dp(78), ViewGroup.LayoutParams.WRAP_CONTENT));

        collapsedArt = new ImageView(appContext);
        collapsedArt.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable circleClip = new GradientDrawable();
        circleClip.setShape(GradientDrawable.OVAL);
        circleClip.setColor(0xFFFA2D48);
        collapsedArt.setBackground(circleClip);
        collapsedArt.setClipToOutline(true);
        leftWing.addView(collapsedArt, new LinearLayout.LayoutParams(dp(24), dp(24)));

        collapsedTitle = new TextView(appContext);
        collapsedTitle.setTextColor(Color.WHITE);
        collapsedTitle.setTextSize(10.5f);
        collapsedTitle.setTypeface(Typeface.DEFAULT_BOLD);
        collapsedTitle.setSingleLine(true);
        collapsedTitle.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams cTitleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        cTitleLp.setMarginStart(dp(6));
        leftWing.addView(collapsedTitle, cTitleLp);

        cutoutSpacer = new View(appContext);
        collapsedView.addView(cutoutSpacer, new LinearLayout.LayoutParams(dp(38), dp(24)));

        LinearLayout rightWing = new LinearLayout(appContext);
        rightWing.setOrientation(LinearLayout.HORIZONTAL);
        rightWing.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
        collapsedView.addView(rightWing, new LinearLayout.LayoutParams(dp(78), ViewGroup.LayoutParams.WRAP_CONTENT));

        collapsedArtist = new TextView(appContext);
        collapsedArtist.setTextColor(0xB8FFFFFF);
        collapsedArtist.setTextSize(10f);
        collapsedArtist.setSingleLine(true);
        collapsedArtist.setEllipsize(TextUtils.TruncateAt.END);
        collapsedArtist.setGravity(Gravity.END);
        LinearLayout.LayoutParams cArtistLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        cArtistLp.setMarginEnd(dp(6));
        rightWing.addView(collapsedArtist, cArtistLp);

        collapsedWave = new WaveformView(appContext, Color.parseColor("#FA2D48"));
        rightWing.addView(collapsedWave, new LinearLayout.LayoutParams(dp(26), dp(16)));
        attachExpandTapListener(collapsedView);

        // ─── 2. Compact Side Mini Icon (Sits right next to Hotspot / System Pill when center is covered) ───
        sideBubbleView = new LinearLayout(appContext);
        sideBubbleView.setOrientation(LinearLayout.HORIZONTAL);
        sideBubbleView.setGravity(Gravity.CENTER_VERTICAL);
        sideBubbleView.setClickable(true);
        sideBubbleView.setFocusable(false);
        GradientDrawable sideBg = new GradientDrawable();
        sideBg.setColor(0xFF000000);
        sideBg.setCornerRadius(dp(999));
        sideBg.setStroke(dp(1), 0x88FA2D48);
        sideBubbleView.setBackground(sideBg);
        sideBubbleView.setPadding(dp(4), dp(3), dp(6), dp(3));
        sideBubbleView.setVisibility(View.GONE);

        sideArt = new ImageView(appContext);
        sideArt.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable sideClip = new GradientDrawable();
        sideClip.setShape(GradientDrawable.OVAL);
        sideClip.setColor(0xFFFA2D48);
        sideArt.setBackground(sideClip);
        sideArt.setClipToOutline(true);
        sideBubbleView.addView(sideArt, new LinearLayout.LayoutParams(dp(20), dp(20)));

        sideWave = new WaveformView(appContext, Color.parseColor("#FA2D48"));
        LinearLayout.LayoutParams sideWaveLp = new LinearLayout.LayoutParams(dp(14), dp(12));
        sideWaveLp.setMarginStart(dp(4));
        sideBubbleView.addView(sideWave, sideWaveLp);
        attachExpandTapListener(sideBubbleView);

        // ─── 3. Full Details Expanded Card (On Tap of Notch OR Mini Side Icon) ───
        expandedView = new LinearLayout(appContext);
        expandedView.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable expandedBg = new GradientDrawable();
        expandedBg.setColor(0xF508080A);
        expandedBg.setCornerRadius(dp(26));
        expandedBg.setStroke(dp(1), 0x38FFFFFF);
        expandedView.setBackground(expandedBg);
        expandedView.setPadding(dp(14), dp(12), dp(14), dp(12));
        expandedView.setVisibility(View.GONE);

        LinearLayout topRow = new LinearLayout(appContext);
        topRow.setOrientation(LinearLayout.HORIZONTAL);
        topRow.setGravity(Gravity.CENTER_VERTICAL);

        expandedArt = new ImageView(appContext);
        expandedArt.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable artRect = new GradientDrawable();
        artRect.setCornerRadius(dp(12));
        artRect.setColor(0xFFFA2D48);
        expandedArt.setBackground(artRect);
        expandedArt.setClipToOutline(true);
        topRow.addView(expandedArt, new LinearLayout.LayoutParams(dp(48), dp(48)));

        LinearLayout textCol = new LinearLayout(appContext);
        textCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams textLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        textLp.setMarginStart(dp(10));
        textLp.setMarginEnd(dp(8));

        expandedTitle = new TextView(appContext);
        expandedTitle.setTextColor(Color.WHITE);
        expandedTitle.setTextSize(14f);
        expandedTitle.setTypeface(Typeface.DEFAULT_BOLD);
        expandedTitle.setSingleLine(true);
        expandedTitle.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(expandedTitle);

        expandedArtist = new TextView(appContext);
        expandedArtist.setTextColor(0xCCFFFFFF);
        expandedArtist.setTextSize(11.5f);
        expandedArtist.setSingleLine(true);
        expandedArtist.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(expandedArtist);

        expandedMeta = new TextView(appContext);
        expandedMeta.setTextColor(0xFFFA2D48);
        expandedMeta.setTextSize(10f);
        expandedMeta.setTypeface(Typeface.DEFAULT_BOLD);
        expandedMeta.setSingleLine(true);
        expandedMeta.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(expandedMeta);

        topRow.addView(textCol, textLp);

        expandedWave = new WaveformView(appContext, Color.parseColor("#FA2D48"));
        topRow.addView(expandedWave, new LinearLayout.LayoutParams(dp(26), dp(18)));

        topRow.setOnClickListener(v -> openApp());
        expandedView.addView(topRow);

        // Live Track Progress Bar + Minutes/Seconds Row
        FrameLayout trackFrame = new FrameLayout(appContext);
        LinearLayout.LayoutParams trackLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4));
        trackLp.topMargin = dp(10);
        GradientDrawable trackBg = new GradientDrawable();
        trackBg.setColor(0x2BFFFFFF);
        trackBg.setCornerRadius(dp(999));
        trackFrame.setBackground(trackBg);
        progressTrack = trackFrame;

        progressFill = new View(appContext);
        GradientDrawable fillBg = new GradientDrawable();
        fillBg.setColor(0xFFFA2D48);
        fillBg.setCornerRadius(dp(999));
        progressFill.setBackground(fillBg);
        trackFrame.addView(progressFill, new FrameLayout.LayoutParams(0, dp(4)));
        expandedView.addView(trackFrame, trackLp);

        LinearLayout timeRow = new LinearLayout(appContext);
        timeRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams timeLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        timeLp.topMargin = dp(4);

        expandedCurrentTime = new TextView(appContext);
        expandedCurrentTime.setTextColor(0x99FFFFFF);
        expandedCurrentTime.setTextSize(10f);
        expandedCurrentTime.setText("0:00");
        timeRow.addView(expandedCurrentTime);

        View timeSpacer = new View(appContext);
        timeRow.addView(timeSpacer, new LinearLayout.LayoutParams(0, 1, 1f));

        expandedTotalTime = new TextView(appContext);
        expandedTotalTime.setTextColor(0x99FFFFFF);
        expandedTotalTime.setTextSize(10f);
        expandedTotalTime.setText("0:00");
        timeRow.addView(expandedTotalTime);
        expandedView.addView(timeRow, timeLp);

        // Controls row: [Dock Position Chip]   [Prev] [Play/Pause] [Next]   [Close]
        LinearLayout controlsRow = new LinearLayout(appContext);
        controlsRow.setOrientation(LinearLayout.HORIZONTAL);
        controlsRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams ctrlRowLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        ctrlRowLp.topMargin = dp(8);

        dockModeBtn = new TextView(appContext);
        dockModeBtn.setTextColor(Color.WHITE);
        dockModeBtn.setTextSize(9.5f);
        dockModeBtn.setTypeface(Typeface.DEFAULT_BOLD);
        dockModeBtn.setPadding(dp(8), dp(4), dp(8), dp(4));
        GradientDrawable dockBg = new GradientDrawable();
        dockBg.setColor(0x1EFFFFFF);
        dockBg.setCornerRadius(dp(999));
        dockBg.setStroke(dp(1), 0x33FFFFFF);
        dockModeBtn.setBackground(dockBg);
        dockModeBtn.setOnClickListener(v -> cycleDockMode());
        controlsRow.addView(dockModeBtn);

        controlsRow.addView(new View(appContext), new LinearLayout.LayoutParams(0, 1, 1f));

        ControlIconView prevBtn = new ControlIconView(appContext, ControlIconView.Mode.PREV, Color.WHITE, Color.TRANSPARENT);
        prevBtn.setOnClickListener(v -> {
            resetAutoCollapse();
            dispatchMediaAction("prev");
        });
        LinearLayout.LayoutParams sideBtnLp = new LinearLayout.LayoutParams(dp(34), dp(32));
        sideBtnLp.setMarginEnd(dp(12));
        controlsRow.addView(prevBtn, sideBtnLp);

        playPauseIcon = new ControlIconView(appContext, ControlIconView.Mode.PAUSE, Color.BLACK, Color.WHITE);
        playPauseIcon.setOnClickListener(v -> {
            resetAutoCollapse();
            dispatchMediaAction(isPlaying ? "pause" : "play");
        });
        controlsRow.addView(playPauseIcon, new LinearLayout.LayoutParams(dp(40), dp(40)));

        ControlIconView nextBtn = new ControlIconView(appContext, ControlIconView.Mode.NEXT, Color.WHITE, Color.TRANSPARENT);
        nextBtn.setOnClickListener(v -> {
            resetAutoCollapse();
            dispatchMediaAction("next");
        });
        LinearLayout.LayoutParams nextLp = new LinearLayout.LayoutParams(dp(34), dp(32));
        nextLp.setMarginStart(dp(12));
        controlsRow.addView(nextBtn, nextLp);

        controlsRow.addView(new View(appContext), new LinearLayout.LayoutParams(0, 1, 1f));

        ControlIconView collapseBtn = new ControlIconView(appContext, ControlIconView.Mode.CLOSE, 0x99FFFFFF, 0x1AFFFFFF);
        collapseBtn.setOnClickListener(v -> setExpanded(false));
        controlsRow.addView(collapseBtn, new LinearLayout.LayoutParams(dp(28), dp(28)));

        expandedView.addView(controlsRow, ctrlRowLp);

        rootContainer.addView(collapsedView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));
        rootContainer.addView(sideBubbleView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));
        rootContainer.addView(expandedView, new FrameLayout.LayoutParams(
            dp(336),
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));
    }

    private void updateCollapsedVisibility() {
        if (isExpanded) {
            if (collapsedView != null) collapsedView.setVisibility(View.GONE);
            if (sideBubbleView != null) sideBubbleView.setVisibility(View.GONE);
            if (expandedView != null) expandedView.setVisibility(View.VISIBLE);
            return;
        }
        boolean useSide = shouldUseSideBubble();
        if (collapsedView != null) collapsedView.setVisibility(useSide ? View.GONE : View.VISIBLE);
        if (sideBubbleView != null) sideBubbleView.setVisibility(useSide ? View.VISIBLE : View.GONE);
        if (expandedView != null) expandedView.setVisibility(View.GONE);
    }

    private void setExpanded(boolean expand) {
        this.isExpanded = expand;
        if (expand) {
            this.lastExpandedAtMs = System.currentTimeMillis();
        }
        mainHandler.removeCallbacks(autoCollapseTask);
        updateCollapsedVisibility();
        if (expand) {
            updateProgressUi();
            mainHandler.postDelayed(autoCollapseTask, 7500);
        }
        repositionOverlay();
    }

    private void resetAutoCollapse() {
        mainHandler.removeCallbacks(autoCollapseTask);
        if (isExpanded) {
            mainHandler.postDelayed(autoCollapseTask, 7500);
        }
    }

    private void attachToWindow() {
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            layoutParams.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        layoutParams.gravity = Gravity.TOP | Gravity.START;
        updateCollapsedVisibility();
        computeWindowCoordinates(layoutParams);

        try {
            windowManager.addView(rootContainer, layoutParams);
            isAttached = true;
            registerSystemReceiver();
            mainHandler.removeCallbacks(systemPollTask);
            mainHandler.postDelayed(systemPollTask, 1200);
        } catch (Exception ignored) {}
    }

    private void repositionOverlay() {
        if (!isAttached || rootContainer == null || layoutParams == null) return;
        computeWindowCoordinates(layoutParams);
        try {
            windowManager.updateViewLayout(rootContainer, layoutParams);
        } catch (Exception ignored) {}
    }

    private void computeWindowCoordinates(WindowManager.LayoutParams lp) {
        int screenW = getScreenWidth();
        Rect cutout = resolveCutoutRect();

        if (cutoutSpacer != null) {
            ViewGroup.LayoutParams spLp = cutoutSpacer.getLayoutParams();
            int gapWidth = cutout != null ? Math.max(cutout.width() + dp(12), dp(36)) : dp(20);
            int pillHeight = cutout != null ? Math.max(cutout.height() + dp(6), dp(32)) : dp(32);
            if (spLp != null) {
                spLp.width = gapWidth;
                spLp.height = dp(22);
                cutoutSpacer.setLayoutParams(spLp);
            }
            if (collapsedArt != null && collapsedArt.getLayoutParams() != null) {
                int artSize = Math.min(Math.max(pillHeight - dp(8), dp(22)), dp(28));
                collapsedArt.getLayoutParams().width = artSize;
                collapsedArt.getLayoutParams().height = artSize;
            }
        }

        if (isExpanded) {
            int expandedW = Math.min(dp(336), screenW - dp(20));
            if (expandedView != null && expandedView.getLayoutParams() != null) {
                expandedView.getLayoutParams().width = expandedW;
            }
            expandedView.measure(
                View.MeasureSpec.makeMeasureSpec(expandedW, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(dp(320), View.MeasureSpec.AT_MOST)
            );
            int expandedH = Math.max(expandedView.getMeasuredHeight(), dp(138));
            lp.width = expandedW;
            lp.height = expandedH;
            lp.x = Math.max(dp(10), (screenW - expandedW) / 2);
            int topBase = cutout != null ? Math.max(cutout.bottom + dp(8), dp(42)) : dp(44);
            lp.y = topBase;
            mainHandler.post(this::updateProgressUi);
            return;
        }

        boolean useSide = shouldUseSideBubble();
        View activeCollapsed = useSide ? sideBubbleView : collapsedView;
        activeCollapsed.measure(
            View.MeasureSpec.makeMeasureSpec(screenW, View.MeasureSpec.AT_MOST),
            View.MeasureSpec.makeMeasureSpec(dp(80), View.MeasureSpec.AT_MOST)
        );
        int pillW = activeCollapsed.getMeasuredWidth();
        int pillH = activeCollapsed.getMeasuredHeight();
        lp.width = pillW;
        lp.height = pillH;

        int centerX = cutout != null ? cutout.centerX() : (screenW / 2);
        int centerY = cutout != null ? cutout.centerY() : dp(22);

        if (useSide) {
            boolean placeLeft = "left".equals(dockMode);
            int offsetFromCenter = dp(70);
            int rawX = placeLeft
                ? (centerX - offsetFromCenter - pillW)
                : (centerX + offsetFromCenter);
            int clampedX = Math.max(dp(6), Math.min(rawX, screenW - pillW - dp(6)));
            lp.x = clampedX;
            lp.y = Math.max(dp(4), centerY - (pillH / 2));
            return;
        }

        if (cutout != null) {
            int x = centerX - (pillW / 2);
            x = Math.max(dp(6), Math.min(x, screenW - pillW - dp(6)));
            int y = Math.max(dp(4), centerY - (pillH / 2));
            lp.x = x;
            lp.y = y;
        } else {
            lp.x = Math.max(dp(6), (screenW - pillW) / 2);
            lp.y = dp(10);
        }
    }

    private String formatClock(double sec) {
        if (!Double.isFinite(sec) || sec <= 0) return "0:00";
        int total = (int) Math.floor(sec);
        int m = total / 60;
        int s = total % 60;
        return String.format(Locale.US, "%d:%02d", m, s);
    }

    private void updateProgressUi() {
        if (expandedCurrentTime != null) {
            expandedCurrentTime.setText(formatClock(currentPositionSec));
        }
        if (expandedTotalTime != null) {
            expandedTotalTime.setText(formatClock(currentDurationSec));
        }
        if (progressFill != null && progressTrack != null) {
            int trackW = progressTrack.getWidth();
            if (trackW <= 0 && expandedView != null) {
                trackW = Math.max(0, expandedView.getMeasuredWidth() - dp(28));
            }
            if (trackW > 0) {
                double ratio = currentDurationSec > 1.0 ? Math.max(0.0, Math.min(1.0, currentPositionSec / currentDurationSec)) : 0.0;
                int fillW = (int) Math.round(trackW * ratio);
                ViewGroup.LayoutParams flp = progressFill.getLayoutParams();
                if (flp != null && flp.width != fillW) {
                    flp.width = fillW;
                    progressFill.setLayoutParams(flp);
                }
            }
        }
    }

    private void updateTextAndIcons() {
        if (collapsedTitle != null) collapsedTitle.setText(currentTitle);
        if (collapsedArtist != null) collapsedArtist.setText(currentArtist);
        if (expandedTitle != null) expandedTitle.setText(currentTitle);
        if (expandedArtist != null) expandedArtist.setText(currentArtist);
        if (expandedMeta != null) {
            expandedMeta.setText(currentAlbum + " · " + qualityLabel);
        }
        if (dockModeBtn != null) {
            String label;
            if ("right".equals(dockMode)) label = "Side R";
            else if ("left".equals(dockMode)) label = "Side L";
            else if ("wide".equals(dockMode)) label = "Wide";
            else label = systemPillActive ? "Auto: Side" : "Auto";
            dockModeBtn.setText(label);
        }
        if (playPauseIcon != null) {
            playPauseIcon.setMode(isPlaying ? ControlIconView.Mode.PAUSE : ControlIconView.Mode.PLAY);
        }
        if (cachedArtwork != null && cachedArtUrl.equals(currentArtUrl)) {
            if (collapsedArt != null) collapsedArt.setImageBitmap(cachedArtwork);
            if (sideArt != null) sideArt.setImageBitmap(cachedArtwork);
            if (expandedArt != null) expandedArt.setImageBitmap(cachedArtwork);
        }
    }

    private void loadArtworkAsync(String url) {
        if (url == null || !url.startsWith("http")) {
            cachedArtwork = null;
            cachedArtUrl = "";
            if (collapsedArt != null) collapsedArt.setImageDrawable(null);
            if (sideArt != null) sideArt.setImageDrawable(null);
            if (expandedArt != null) expandedArt.setImageDrawable(null);
            return;
        }
        if (url.equals(cachedArtUrl) && cachedArtwork != null) return;

        imgExecutor.execute(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(6000);
                conn.setInstanceFollowRedirects(true);
                try (InputStream is = conn.getInputStream()) {
                    Bitmap bmp = BitmapFactory.decodeStream(is);
                    if (bmp != null) {
                        Bitmap scaled = Bitmap.createScaledBitmap(bmp, Math.min(180, bmp.getWidth()), Math.min(180, bmp.getHeight()), true);
                        mainHandler.post(() -> {
                            cachedArtwork = scaled;
                            cachedArtUrl = url;
                            if (url.equals(currentArtUrl)) {
                                if (collapsedArt != null) collapsedArt.setImageBitmap(scaled);
                                if (sideArt != null) sideArt.setImageBitmap(scaled);
                                if (expandedArt != null) expandedArt.setImageBitmap(scaled);
                            }
                        });
                    }
                }
            } catch (Exception ignored) {}
        });
    }

    private void dispatchMediaAction(String action) {
        NotchMediaService service = NotchMediaService.getInstance();
        if (service != null && service.isHandlingPlayback()) {
            if ("play".equals(action)) {
                service.resumePlayback();
                return;
            } else if ("pause".equals(action)) {
                service.pausePlayback();
                return;
            }
        }
        NotchPlayerPlugin.emitMediaAction(action, null);
    }

    private void openApp() {
        setExpanded(false);
        NotchPlayerPlugin.emitMediaAction("openApp", null);
        Intent intent = appContext.getPackageManager().getLaunchIntentForPackage(appContext.getPackageName());
        if (intent != null) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            appContext.startActivity(intent);
        }
    }

    // ─── Custom Canvas 5-Bar Equalizer Waveform ───
    private static class WaveformView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float[] phases = new float[] { 0.1f, 0.45f, 0.8f, 0.25f, 0.65f };
        private ValueAnimator animator;
        private boolean active = false;
        private float tick = 0f;

        WaveformView(Context context, int barColor) {
            super(context);
            paint.setColor(barColor);
            paint.setStyle(Paint.Style.FILL);
        }

        void setPlaying(boolean playing) {
            if (active == playing) return;
            active = playing;
            if (playing) {
                if (animator == null) {
                    animator = ValueAnimator.ofFloat(0f, (float) (Math.PI * 2));
                    animator.setDuration(1100);
                    animator.setRepeatCount(ValueAnimator.INFINITE);
                    animator.setInterpolator(new LinearInterpolator());
                    animator.addUpdateListener(a -> {
                        tick = (float) a.getAnimatedValue();
                        invalidate();
                    });
                }
                if (!animator.isStarted()) animator.start();
            } else {
                if (animator != null && animator.isRunning()) animator.cancel();
                invalidate();
            }
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float w = getWidth();
            float h = getHeight();
            if (w <= 0 || h <= 0) return;

            int bars = phases.length;
            float gap = w / (bars * 2.2f);
            float barW = Math.max(2f, (w - gap * (bars - 1)) / bars);
            float radius = barW / 2f;

            paint.setAlpha(active ? 255 : 110);
            for (int i = 0; i < bars; i++) {
                float factor = active
                    ? 0.30f + 0.70f * (0.5f + 0.5f * (float) Math.sin(tick + phases[i] * Math.PI * 2))
                    : (0.28f + 0.12f * (i % 3));
                float barH = Math.max(barW * 1.4f, h * factor);
                float left = i * (barW + gap);
                float top = (h - barH) / 2f;
                canvas.drawRoundRect(new RectF(left, top, left + barW, top + barH), radius, radius, paint);
            }
        }
    }

    // ─── Pure Canvas Media Control Icon View ───
    private static class ControlIconView extends View {
        enum Mode { PLAY, PAUSE, PREV, NEXT, CLOSE }

        private Mode mode;
        private final Paint iconPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final int bgColor;

        ControlIconView(Context context, Mode mode, int fgColor, int bgColor) {
            super(context);
            this.mode = mode;
            this.bgColor = bgColor;
            iconPaint.setColor(fgColor);
            iconPaint.setStyle(Paint.Style.FILL);
            iconPaint.setStrokeCap(Paint.Cap.ROUND);
            bgPaint.setColor(bgColor);
            bgPaint.setStyle(Paint.Style.FILL);
        }

        void setMode(Mode next) {
            if (this.mode != next) {
                this.mode = next;
                invalidate();
            }
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float w = getWidth();
            float h = getHeight();
            float cx = w / 2f;
            float cy = h / 2f;
            float r = Math.min(w, h) / 2f;

            if (bgColor != Color.TRANSPARENT) {
                canvas.drawCircle(cx, cy, r, bgPaint);
            }

            float s = r * 0.42f;
            if (mode == Mode.PLAY) {
                android.graphics.Path p = new android.graphics.Path();
                p.moveTo(cx - s * 0.55f, cy - s);
                p.lineTo(cx + s * 0.95f, cy);
                p.lineTo(cx - s * 0.55f, cy + s);
                p.close();
                canvas.drawPath(p, iconPaint);
            } else if (mode == Mode.PAUSE) {
                float bw = s * 0.45f;
                canvas.drawRoundRect(cx - s * 0.72f, cy - s * 0.85f, cx - s * 0.72f + bw, cy + s * 0.85f, bw / 2, bw / 2, iconPaint);
                canvas.drawRoundRect(cx + s * 0.72f - bw, cy - s * 0.85f, cx + s * 0.72f, cy + s * 0.85f, bw / 2, bw / 2, iconPaint);
            } else if (mode == Mode.PREV) {
                float barW = s * 0.32f;
                canvas.drawRect(cx - s * 0.95f, cy - s * 0.85f, cx - s * 0.95f + barW, cy + s * 0.85f, iconPaint);
                android.graphics.Path p = new android.graphics.Path();
                p.moveTo(cx + s * 0.9f, cy - s * 0.85f);
                p.lineTo(cx - s * 0.4f, cy);
                p.lineTo(cx + s * 0.9f, cy + s * 0.85f);
                p.close();
                canvas.drawPath(p, iconPaint);
            } else if (mode == Mode.NEXT) {
                float barW = s * 0.32f;
                canvas.drawRect(cx + s * 0.95f - barW, cy - s * 0.85f, cx + s * 0.95f, cy + s * 0.85f, iconPaint);
                android.graphics.Path p = new android.graphics.Path();
                p.moveTo(cx - s * 0.9f, cy - s * 0.85f);
                p.lineTo(cx + s * 0.4f, cy);
                p.lineTo(cx - s * 0.9f, cy + s * 0.85f);
                p.close();
                canvas.drawPath(p, iconPaint);
            } else if (mode == Mode.CLOSE) {
                iconPaint.setStyle(Paint.Style.STROKE);
                iconPaint.setStrokeWidth(Math.max(3f, s * 0.35f));
                float d = s * 0.75f;
                canvas.drawLine(cx - d, cy - d, cx + d, cy + d, iconPaint);
                canvas.drawLine(cx + d, cy - d, cx - d, cy + d, iconPaint);
                iconPaint.setStyle(Paint.Style.FILL);
            }
        }
    }
}
