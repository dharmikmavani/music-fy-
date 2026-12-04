package com.musicfy.cloud;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.annotation.Nullable;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "NotchPlayer")
public class NotchPlayerPlugin extends Plugin {

    private static WeakReference<NotchPlayerPlugin> pluginRef = new WeakReference<>(null);
    private static final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final ExecutorService ytExecutor = Executors.newCachedThreadPool();
    private static final ConcurrentHashMap<String, CachedYtStream> ytDirectCache = new ConcurrentHashMap<>();

    // Pending/latest EQ config synced from JS so newly created NotchMediaService inherits it immediately
    private static volatile boolean eqEnabled = false;
    private static volatile String eqSoundEffect = "off";
    private static volatile double eqPreampDb = 0.0;
    private static volatile double[] eqBandsDb = new double[10];
    private static volatile int eqBassBoost = 0;
    private static volatile int eqClarityBoost = 0;
    private static volatile int eqSpatialWidth = 0;
    private static volatile int eqAmbience = 0;
    private static volatile boolean eqLoudnessHd = false;

    public static class CachedYtResult {
        public final String url;
        public final int durationSeconds;

        public CachedYtResult(String url, int durationSeconds) {
            this.url = url;
            this.durationSeconds = durationSeconds;
        }
    }

    private static class CachedYtStream {
        final String url;
        final int durationSeconds;
        final long expiresAt;

        CachedYtStream(String url, int durationSeconds, long expiresAt) {
            this.url = url;
            this.durationSeconds = durationSeconds;
            this.expiresAt = expiresAt;
        }
    }

    public static String resolveEffectLabel(boolean enabled, String mode) {
        if (!enabled || "off".equals(mode)) return "Lossless HD";
        if ("dolby_atmos".equals(mode)) return "Dolby Atmos 3D";
        if ("bass_cinema".equals(mode)) return "Cinema Bass";
        if ("concert_hall".equals(mode)) return "Concert Hall";
        if ("vocal_crystal".equals(mode)) return "Vocal HD";
        if ("clear_hd".equals(mode)) return "Clear HD";
        return "Studio EQ HD";
    }

    public static void applyPendingEqualizerTo(NotchMediaService svc) {
        if (svc == null) return;
        svc.syncEqualizer(
            eqEnabled,
            eqSoundEffect,
            eqPreampDb,
            eqBandsDb,
            eqBassBoost,
            eqClarityBoost,
            eqSpatialWidth,
            eqAmbience,
            eqLoudnessHd
        );
    }

    @Nullable
    public static CachedYtResult resolveYoutubeUrlSync(String videoId) {
        if (videoId == null || !videoId.matches("^[a-zA-Z0-9_-]{11}$")) {
            return null;
        }

        CachedYtStream cached = ytDirectCache.get(videoId);
        if (cached != null && System.currentTimeMillis() < cached.expiresAt) {
            return new CachedYtResult(cached.url, cached.durationSeconds);
        }

        HttpURLConnection conn = null;
        try {
            URL endpoint = new URL("https://www.youtube.com/youtubei/v1/player?prettyPrint=false");
            conn = (HttpURLConnection) endpoint.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(9000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("User-Agent", "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip");

            JSONObject client = new JSONObject();
            client.put("clientName", "ANDROID");
            client.put("clientVersion", "20.10.38");
            client.put("androidSdkVersion", 34);
            JSONObject context = new JSONObject();
            context.put("client", client);
            JSONObject payload = new JSONObject();
            payload.put("videoId", videoId);
            payload.put("contentCheckOk", true);
            payload.put("racyCheckOk", true);
            payload.put("context", context);

            byte[] bodyBytes = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bodyBytes);
            }

            if (conn.getResponseCode() != 200) {
                return null;
            }

            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }

            JSONObject data = new JSONObject(sb.toString());
            JSONObject status = data.optJSONObject("playabilityStatus");
            if (status == null || !"OK".equals(status.optString("status"))) {
                return null;
            }

            JSONObject sd = data.optJSONObject("streamingData");
            JSONArray formats = sd != null ? sd.optJSONArray("formats") : null;
            String bestUrl = null;
            if (formats != null) {
                for (int i = 0; i < formats.length(); i++) {
                    JSONObject f = formats.optJSONObject(i);
                    if (f == null) continue;
                    String u = f.optString("url", "");
                    if (f.optInt("itag") == 18 && u.startsWith("http")) {
                        bestUrl = u;
                        break;
                    }
                    if (bestUrl == null && f.optString("mimeType", "").contains("mp4") && u.startsWith("http")) {
                        bestUrl = u;
                    }
                }
            }

            if (bestUrl == null) {
                return null;
            }

            JSONObject vd = data.optJSONObject("videoDetails");
            int dur = 210;
            if (vd != null) {
                try {
                    int parsed = Integer.parseInt(vd.optString("lengthSeconds", "210"));
                    if (parsed > 0) dur = parsed;
                } catch (Exception ignored) {}
            }

            ytDirectCache.put(videoId, new CachedYtStream(bestUrl, dur, System.currentTimeMillis() + 90L * 60L * 1000L));
            return new CachedYtResult(bestUrl, dur);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    @Override
    public void load() {
        pluginRef = new WeakReference<>(this);
        Context ctx = getContext();
        try {
            Intent svc = new Intent(ctx, NotchMediaService.class);
            ctx.startService(svc);
        } catch (Exception ignored) {}

        if (Build.VERSION.SDK_INT >= 33 && getActivity() != null) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 2048);
            }
        }
    }

    private boolean isBatteryOptimizationIgnored(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            return pm == null || pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        } catch (Exception e) {
            return false;
        }
    }

    public static void emitMediaAction(String action, Boolean isPlaying) {
        NotchPlayerPlugin plugin = pluginRef.get();
        if (plugin == null) return;
        mainHandler.post(() -> {
            JSObject obj = new JSObject();
            obj.put("action", action);
            if (isPlaying != null) obj.put("isPlaying", isPlaying);
            plugin.notifyListeners("mediaAction", obj);
        });
    }

    public static void emitTrackChanged(String songId, int index) {
        NotchPlayerPlugin plugin = pluginRef.get();
        if (plugin == null) return;
        mainHandler.post(() -> {
            JSObject obj = new JSObject();
            obj.put("action", "trackChanged");
            obj.put("songId", songId != null ? songId : "");
            obj.put("index", index);
            plugin.notifyListeners("mediaAction", obj);
        });
    }

    public static void emitPlaybackProgress(String songId, double position, double duration) {
        NotchPlayerPlugin plugin = pluginRef.get();
        if (plugin == null) return;
        mainHandler.post(() -> {
            JSObject obj = new JSObject();
            obj.put("action", "timeUpdate");
            obj.put("songId", songId != null ? songId : "");
            obj.put("position", position);
            obj.put("duration", duration);
            plugin.notifyListeners("mediaAction", obj);
        });
    }

    public static void emitError(String songId, String message) {
        NotchPlayerPlugin plugin = pluginRef.get();
        if (plugin == null) return;
        mainHandler.post(() -> {
            JSObject obj = new JSObject();
            obj.put("action", "error");
            obj.put("songId", songId != null ? songId : "");
            obj.put("message", message != null ? message : "Native playback error");
            plugin.notifyListeners("mediaAction", obj);
        });
    }

    @PluginMethod
    public void syncTrack(PluginCall call) {
        String title = call.getString("title", "Music-fy");
        String artist = call.getString("artist", "Streaming");
        String album = call.getString("album", "Music-fy Cloud");
        String artworkUrl = call.getString("artworkUrl", "");
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        Double cur = call.getDouble("currentTime", 0.0);
        Double dur = call.getDouble("duration", 0.0);

        NotchOverlayManager mgr = NotchOverlayManager.getInstance(getContext());
        mgr.showOrUpdate(title, artist, album, artworkUrl, isPlaying);
        mgr.updateProgress(cur != null ? cur : 0.0, dur != null ? dur : 0.0);
        call.resolve();
    }

    @PluginMethod
    public void updatePlaybackState(PluginCall call) {
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        Double cur = call.getDouble("currentTime", 0.0);
        Double dur = call.getDouble("duration", 0.0);
        NotchOverlayManager mgr = NotchOverlayManager.getInstance(getContext());
        mgr.updatePlayingState(isPlaying);
        mgr.updateProgress(cur != null ? cur : 0.0, dur != null ? dur : 0.0);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        NotchMediaService svc = NotchMediaService.getInstance();
        if (svc != null) {
            mainHandler.post(svc::stopPlayback);
        }
        NotchOverlayManager.getInstance(getContext()).hide();
        call.resolve();
    }

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        Context ctx = getContext();
        NotchOverlayManager mgr = NotchOverlayManager.getInstance(ctx);
        JSObject res = new JSObject();
        res.put("platform", "android");
        res.put("isNative", true);
        res.put("hasOverlayPermission", mgr.canDrawOverlay());
        res.put("overlayEnabled", mgr.isOverlayEnabled());
        res.put("hasCutout", mgr.hasHardwareCutout());
        res.put("isBatteryOptimizationIgnored", isBatteryOptimizationIgnored(ctx));
        res.put("supportsLiveActivities", false);
        res.put("liveActivitiesEnabled", false);
        call.resolve(res);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        NotchOverlayManager mgr = NotchOverlayManager.getInstance(getContext());
        if (mgr.canDrawOverlay()) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && getActivity() != null) {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
            } catch (Exception ignored) {}
        }
        JSObject res = new JSObject();
        res.put("granted", mgr.canDrawOverlay());
        call.resolve(res);
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context ctx = getContext();
        if (isBatteryOptimizationIgnored(ctx)) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && getActivity() != null) {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getActivity().startActivity(fallback);
                } catch (Exception ignored) {}
            }
        }
        JSObject res = new JSObject();
        res.put("granted", isBatteryOptimizationIgnored(ctx));
        call.resolve(res);
    }

    @PluginMethod
    public void setOverlayEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        NotchOverlayManager mgr = NotchOverlayManager.getInstance(getContext());
        if (enabled && !mgr.canDrawOverlay()) {
            JSObject res = new JSObject();
            res.put("enabled", false);
            res.put("needsPermission", true);
            call.resolve(res);
            return;
        }
        mgr.setOverlayEnabled(enabled);
        JSObject res = new JSObject();
        res.put("enabled", enabled);
        res.put("needsPermission", false);
        call.resolve(res);
    }

    @PluginMethod
    public void playNativeAudio(PluginCall call) {
        String songId = call.getString("songId", "");
        String url = call.getString("url", "");
        String youtubeId = call.getString("youtubeId", "");
        String title = call.getString("title", "Music-fy");
        String artist = call.getString("artist", "Streaming");
        String album = call.getString("album", "Music-fy Cloud");
        String artworkUrl = call.getString("artworkUrl", "");
        Double volume = call.getDouble("volume");

        if (url == null || !url.startsWith("http")) {
            JSObject res = new JSObject();
            res.put("started", false);
            call.resolve(res);
            return;
        }

        mainHandler.post(() -> {
            Context ctx = getContext();
            NotchMediaService svc = NotchMediaService.getInstance();
            Intent promoteIntent = new Intent(ctx, NotchMediaService.class);
            promoteIntent.putExtra(NotchMediaService.EXTRA_PROMOTE_FOREGROUND, true);

            if (svc == null || !svc.isForegroundPromoted()) {
                try {
                    ContextCompat.startForegroundService(ctx, promoteIntent);
                } catch (Throwable e) {
                    try {
                        ctx.startService(new Intent(ctx, NotchMediaService.class));
                    } catch (Throwable ignored) {}
                }
            }

            if (svc != null) {
                if (volume != null) svc.setVolume(volume.floatValue());
                applyPendingEqualizerTo(svc);
                svc.loadAndPlay(songId, url, title, artist, album, artworkUrl, youtubeId);
                JSObject res = new JSObject();
                res.put("started", true);
                call.resolve(res);
            } else {
                mainHandler.postDelayed(() -> {
                    NotchMediaService bound = NotchMediaService.getInstance();
                    JSObject res = new JSObject();
                    if (bound != null) {
                        if (volume != null) bound.setVolume(volume.floatValue());
                        applyPendingEqualizerTo(bound);
                        bound.loadAndPlay(songId, url, title, artist, album, artworkUrl, youtubeId);
                        res.put("started", true);
                    } else {
                        res.put("started", false);
                    }
                    call.resolve(res);
                }, 180);
            }
        });
    }

    @PluginMethod
    public void syncEqualizer(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("isEnabled", false));
        String soundEffect = call.getString("soundEffect", "off");
        Double preamp = call.getDouble("preamp", 0.0);
        JSArray arr = call.getArray("bands");
        double[] bands = new double[10];
        if (arr != null) {
            for (int i = 0; i < Math.min(10, arr.length()); i++) {
                try {
                    bands[i] = arr.getDouble(i);
                } catch (Exception ignored) {}
            }
        }
        Integer bassBoostObj = call.getInt("bassBoost", 0);
        Integer clarityBoostObj = call.getInt("clarityBoost", 0);
        Integer spatialWidthObj = call.getInt("spatialWidth", 0);
        Integer ambienceObj = call.getInt("ambience", 0);
        int bassBoost = bassBoostObj != null ? bassBoostObj : 0;
        int clarityBoost = clarityBoostObj != null ? clarityBoostObj : 0;
        int spatialWidth = spatialWidthObj != null ? spatialWidthObj : 0;
        int ambience = ambienceObj != null ? ambienceObj : 0;
        boolean loudnessHd = Boolean.TRUE.equals(call.getBoolean("isLoudnessHD", false));

        eqEnabled = enabled;
        eqSoundEffect = soundEffect != null ? soundEffect : "off";
        eqPreampDb = preamp != null ? preamp : 0.0;
        eqBandsDb = bands;
        eqBassBoost = bassBoost;
        eqClarityBoost = clarityBoost;
        eqSpatialWidth = spatialWidth;
        eqAmbience = ambience;
        eqLoudnessHd = loudnessHd;

        NotchOverlayManager.getInstance(getContext())
            .setQualityLabel(resolveEffectLabel(enabled, eqSoundEffect));

        mainHandler.post(() -> {
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null) {
                applyPendingEqualizerTo(svc);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setNativeQueue(PluginCall call) {
        JSArray arr = call.getArray("items");
        Integer currentIndexObj = call.getInt("currentIndex", 0);
        int currentIndex = currentIndexObj != null ? currentIndexObj : 0;
        String repeatMode = call.getString("repeatMode", "off");
        boolean isShuffled = Boolean.TRUE.equals(call.getBoolean("isShuffled", false));

        List<NotchMediaService.NativeQueueItem> list = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                try {
                    JSONObject obj = arr.getJSONObject(i);
                    if (obj == null) continue;
                    list.add(new NotchMediaService.NativeQueueItem(
                        obj.optString("songId", ""),
                        obj.optString("url", ""),
                        obj.optString("youtubeId", ""),
                        obj.optString("title", "Music-fy"),
                        obj.optString("artist", "Streaming"),
                        obj.optString("album", "Music-fy Cloud"),
                        obj.optString("artworkUrl", "")
                    ));
                } catch (Exception ignored) {}
            }
        }

        mainHandler.post(() -> {
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null) {
                svc.setNativeQueue(list, currentIndex, repeatMode, isShuffled);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setNativeVolume(PluginCall call) {
        Double vol = call.getDouble("volume", 1.0);
        mainHandler.post(() -> {
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null && vol != null) svc.setVolume(vol.floatValue());
            call.resolve();
        });
    }

    @PluginMethod
    public void pauseNativeAudio(PluginCall call) {
        mainHandler.post(() -> {
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null) svc.pausePlayback();
            call.resolve();
        });
    }

    @PluginMethod
    public void resumeNativeAudio(PluginCall call) {
        mainHandler.post(() -> {
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null) svc.resumePlayback();
            call.resolve();
        });
    }

    @PluginMethod
    public void seekNativeAudio(PluginCall call) {
        Double time = call.getDouble("time", 0.0);
        mainHandler.post(() -> {
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null && time != null) svc.seekSeconds(time);
            call.resolve();
        });
    }

    @PluginMethod
    public void stopNativeAudio(PluginCall call) {
        mainHandler.post(() -> {
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null) svc.stopPlayback();
            call.resolve();
        });
    }

    @PluginMethod
    public void resolveYoutubeDirect(PluginCall call) {
        String videoId = call.getString("videoId", "");
        if (videoId == null || !videoId.matches("^[a-zA-Z0-9_-]{11}$")) {
            JSObject res = new JSObject();
            res.put("ok", false);
            call.resolve(res);
            return;
        }

        ytExecutor.execute(() -> {
            CachedYtResult result = resolveYoutubeUrlSync(videoId);
            JSObject res = new JSObject();
            if (result != null && result.url != null) {
                res.put("ok", true);
                res.put("url", result.url);
                res.put("durationSeconds", result.durationSeconds);
            } else {
                res.put("ok", false);
            }
            call.resolve(res);
        });
    }
}
