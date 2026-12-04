package com.musicfy.cloud;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.Intent;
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
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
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

    private final Context appContext;
    private final WindowManager windowManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService imgExecutor = Executors.newSingleThreadExecutor();

    private FrameLayout rootContainer;
    private LinearLayout collapsedView;
    private LinearLayout expandedView;
    private ImageView collapsedArt;
    private ImageView expandedArt;
    private WaveformView collapsedWave;
    private WaveformView expandedWave;
    private TextView collapsedTitle;
    private TextView collapsedArtist;
    private TextView expandedTitle;
    private TextView expandedArtist;
    private ControlIconView playPauseIcon;
    private View cutoutSpacer;
    private WindowManager.LayoutParams layoutParams;

    private boolean isAttached = false;
    private boolean isExpanded = false;
    private boolean isPlaying = false;
    private boolean overlayEnabled = true;
    private long lastExpandedAtMs = 0L;

    private String currentTitle = "Music-fy";
    private String currentArtist = "Streaming";
    private String currentArtUrl = "";
    private Bitmap cachedArtwork = null;
    private String cachedArtUrl = "";

    private Rect knownCutoutRect = null;

    private final Runnable autoCollapseTask = () -> {
        if (isExpanded) {
            setExpanded(false);
        }
    };

    private NotchOverlayManager(Context context) {
        this.appContext = context;
        this.windowManager = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
        this.overlayEnabled = context
            .getSharedPreferences("musicfy_notch_prefs", Context.MODE_PRIVATE)
            .getBoolean("overlay_enabled", true);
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
            .getSharedPreferences("musicfy_notch_prefs", Context.MODE_PRIVATE)
            .edit()
            .putBoolean("overlay_enabled", enabled)
            .apply();
        mainHandler.post(() -> {
            if (!enabled) {
                hide();
            } else if (!currentTitle.isEmpty() && isPlaying) {
                showOrUpdate(currentTitle, currentArtist, currentArtUrl, isPlaying);
            }
        });
    }

    public void showOrUpdate(String title, String artist, String artUrl, boolean playing) {
        this.currentTitle = title != null && !title.trim().isEmpty() ? title.trim() : "Music-fy";
        this.currentArtist = artist != null && !artist.trim().isEmpty() ? artist.trim() : "Lossless Audio";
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
            if (artChanged) {
                loadArtworkAsync(cleanArt);
            }
            if (!isAttached) {
                attachToWindow();
            } else {
                repositionOverlay();
            }
            if (collapsedWave != null) collapsedWave.setPlaying(playing);
            if (expandedWave != null) expandedWave.setPlaying(playing);
        });
    }

    public void updatePlayingState(boolean playing) {
        this.isPlaying = playing;
        mainHandler.post(() -> {
            if (playPauseIcon != null) {
                playPauseIcon.setMode(playing ? ControlIconView.Mode.PAUSE : ControlIconView.Mode.PLAY);
            }
            if (collapsedWave != null) collapsedWave.setPlaying(playing);
            if (expandedWave != null) expandedWave.setPlaying(playing);
        });
    }

    public void hide() {
        mainHandler.post(this::hideInternal);
    }

    private void hideInternal() {
        mainHandler.removeCallbacks(autoCollapseTask);
        if (collapsedWave != null) collapsedWave.setPlaying(false);
        if (expandedWave != null) expandedWave.setPlaying(false);
        if (isAttached && rootContainer != null) {
            try {
                windowManager.removeViewImmediate(rootContainer);
            } catch (Exception ignored) {}
            isAttached = false;
        }
        isExpanded = false;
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

        // ─── Collapsed Hardware-Notch Hug Capsule (Wide Dynamic Island Proportions) ───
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

        // Left symmetric wing: Artwork + Track Title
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
        LinearLayout.LayoutParams artLp = new LinearLayout.LayoutParams(dp(24), dp(24));
        leftWing.addView(collapsedArt, artLp);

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

        // Right symmetric wing: Artist label + Animated Red Waveform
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
        LinearLayout.LayoutParams waveLp = new LinearLayout.LayoutParams(dp(26), dp(16));
        rightWing.addView(collapsedWave, waveLp);

        final float[] touchDown = new float[2];
        collapsedView.setOnTouchListener((v, event) -> {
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

        // ─── Expanded Controls Pill (On Tap) ───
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
        artRect.setCornerRadius(dp(10));
        artRect.setColor(0xFFFA2D48);
        expandedArt.setBackground(artRect);
        expandedArt.setClipToOutline(true);
        topRow.addView(expandedArt, new LinearLayout.LayoutParams(dp(42), dp(42)));

        LinearLayout textCol = new LinearLayout(appContext);
        textCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams textLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        textLp.setMarginStart(dp(10));
        textLp.setMarginEnd(dp(8));

        expandedTitle = new TextView(appContext);
        expandedTitle.setTextColor(Color.WHITE);
        expandedTitle.setTextSize(13.5f);
        expandedTitle.setTypeface(Typeface.DEFAULT_BOLD);
        expandedTitle.setSingleLine(true);
        expandedTitle.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(expandedTitle);

        expandedArtist = new TextView(appContext);
        expandedArtist.setTextColor(0xAAFFFFFF);
        expandedArtist.setTextSize(11f);
        expandedArtist.setSingleLine(true);
        expandedArtist.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(expandedArtist);

        topRow.addView(textCol, textLp);

        expandedWave = new WaveformView(appContext, Color.parseColor("#FA2D48"));
        topRow.addView(expandedWave, new LinearLayout.LayoutParams(dp(24), dp(18)));

        topRow.setOnClickListener(v -> openApp());
        expandedView.addView(topRow);

        // Controls row
        LinearLayout controlsRow = new LinearLayout(appContext);
        controlsRow.setOrientation(LinearLayout.HORIZONTAL);
        controlsRow.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams ctrlRowLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        ctrlRowLp.topMargin = dp(10);

        ControlIconView prevBtn = new ControlIconView(appContext, ControlIconView.Mode.PREV, Color.WHITE, Color.TRANSPARENT);
        prevBtn.setOnClickListener(v -> {
            resetAutoCollapse();
            dispatchMediaAction("prev");
        });
        LinearLayout.LayoutParams sideBtnLp = new LinearLayout.LayoutParams(dp(36), dp(34));
        sideBtnLp.setMarginEnd(dp(14));
        controlsRow.addView(prevBtn, sideBtnLp);

        playPauseIcon = new ControlIconView(appContext, ControlIconView.Mode.PAUSE, Color.BLACK, Color.WHITE);
        playPauseIcon.setOnClickListener(v -> {
            resetAutoCollapse();
            dispatchMediaAction(isPlaying ? "pause" : "play");
        });
        LinearLayout.LayoutParams playLp = new LinearLayout.LayoutParams(dp(40), dp(40));
        controlsRow.addView(playPauseIcon, playLp);

        ControlIconView nextBtn = new ControlIconView(appContext, ControlIconView.Mode.NEXT, Color.WHITE, Color.TRANSPARENT);
        nextBtn.setOnClickListener(v -> {
            resetAutoCollapse();
            dispatchMediaAction("next");
        });
        LinearLayout.LayoutParams nextLp = new LinearLayout.LayoutParams(dp(36), dp(34));
        nextLp.setMarginStart(dp(14));
        controlsRow.addView(nextBtn, nextLp);

        ControlIconView collapseBtn = new ControlIconView(appContext, ControlIconView.Mode.CLOSE, 0x99FFFFFF, 0x1AFFFFFF);
        collapseBtn.setOnClickListener(v -> setExpanded(false));
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(dp(28), dp(28));
        closeLp.setMarginStart(dp(18));
        controlsRow.addView(collapseBtn, closeLp);

        expandedView.addView(controlsRow, ctrlRowLp);

        rootContainer.addView(collapsedView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));
        rootContainer.addView(expandedView, new FrameLayout.LayoutParams(
            dp(316),
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));
    }

    private void setExpanded(boolean expand) {
        this.isExpanded = expand;
        if (expand) {
            this.lastExpandedAtMs = System.currentTimeMillis();
        }
        mainHandler.removeCallbacks(autoCollapseTask);
        if (collapsedView != null) collapsedView.setVisibility(expand ? View.GONE : View.VISIBLE);
        if (expandedView != null) expandedView.setVisibility(expand ? View.VISIBLE : View.GONE);
        if (expand) {
            mainHandler.postDelayed(autoCollapseTask, 6500);
        }
        repositionOverlay();
    }

    private void resetAutoCollapse() {
        mainHandler.removeCallbacks(autoCollapseTask);
        if (isExpanded) {
            mainHandler.postDelayed(autoCollapseTask, 6500);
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
        computeWindowCoordinates(layoutParams);

        try {
            windowManager.addView(rootContainer, layoutParams);
            isAttached = true;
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
                View.MeasureSpec.makeMeasureSpec(dp(260), View.MeasureSpec.AT_MOST)
            );
            int expandedH = Math.max(expandedView.getMeasuredHeight(), dp(106));
            lp.width = expandedW;
            lp.height = expandedH;
            lp.x = Math.max(dp(12), (screenW - expandedW) / 2);
            int topBase = cutout != null ? Math.max(cutout.bottom + dp(6), dp(40)) : dp(42);
            lp.y = topBase;
            return;
        }

        collapsedView.measure(
            View.MeasureSpec.makeMeasureSpec(screenW, View.MeasureSpec.AT_MOST),
            View.MeasureSpec.makeMeasureSpec(dp(80), View.MeasureSpec.AT_MOST)
        );
        int pillW = collapsedView.getMeasuredWidth();
        int pillH = collapsedView.getMeasuredHeight();
        lp.width = pillW;
        lp.height = pillH;

        if (cutout != null) {
            int cutoutCenter = cutout.centerX();
            int x = cutoutCenter - (pillW / 2);
            // Keep safely inside horizontal screen bounds (for corner punch-holes)
            x = Math.max(dp(6), Math.min(x, screenW - pillW - dp(6)));
            int y = Math.max(dp(4), cutout.centerY() - (pillH / 2));
            lp.x = x;
            lp.y = y;
        } else {
            lp.x = Math.max(dp(6), (screenW - pillW) / 2);
            lp.y = dp(10);
        }
    }

    private void updateTextAndIcons() {
        if (collapsedTitle != null) collapsedTitle.setText(currentTitle);
        if (collapsedArtist != null) collapsedArtist.setText(currentArtist);
        if (expandedTitle != null) expandedTitle.setText(currentTitle);
        if (expandedArtist != null) expandedArtist.setText(currentArtist);
        if (playPauseIcon != null) {
            playPauseIcon.setMode(isPlaying ? ControlIconView.Mode.PAUSE : ControlIconView.Mode.PLAY);
        }
        if (cachedArtwork != null && cachedArtUrl.equals(currentArtUrl)) {
            if (collapsedArt != null) collapsedArt.setImageBitmap(cachedArtwork);
            if (expandedArt != null) expandedArt.setImageBitmap(cachedArtwork);
        }
    }

    private void loadArtworkAsync(String url) {
        if (url == null || !url.startsWith("http")) {
            cachedArtwork = null;
            cachedArtUrl = "";
            if (collapsedArt != null) collapsedArt.setImageDrawable(null);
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
