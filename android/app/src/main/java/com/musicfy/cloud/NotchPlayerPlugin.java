package com.musicfy.cloud;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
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

    @Override
    public void load() {
        pluginRef = new WeakReference<>(this);
        Context ctx = getContext();
        // Start persistent media session service eagerly while app is in foreground so lockscreen playback never hits foreground restriction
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
        String artworkUrl = call.getString("artworkUrl", "");
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));

        NotchOverlayManager.getInstance(getContext()).showOrUpdate(title, artist, artworkUrl, isPlaying);
        call.resolve();
    }

    @PluginMethod
    public void updatePlaybackState(PluginCall call) {
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        NotchOverlayManager.getInstance(getContext()).updatePlayingState(isPlaying);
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
        NotchOverlayManager mgr = NotchOverlayManager.getInstance(getContext());
        JSObject res = new JSObject();
        res.put("platform", "android");
        res.put("isNative", true);
        res.put("hasOverlayPermission", mgr.canDrawOverlay());
        res.put("overlayEnabled", mgr.isOverlayEnabled());
        res.put("hasCutout", mgr.hasHardwareCutout());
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
        String title = call.getString("title", "Music-fy");
        String artist = call.getString("artist", "Streaming");
        String album = call.getString("album", "Music-fy Cloud");
        String artworkUrl = call.getString("artworkUrl", "");

        if (url == null || !url.startsWith("http")) {
            JSObject res = new JSObject();
            res.put("started", false);
            call.resolve(res);
            return;
        }

        mainHandler.post(() -> {
            Context ctx = getContext();
            NotchMediaService svc = NotchMediaService.getInstance();
            if (svc != null) {
                svc.loadAndPlay(songId, url, title, artist, album, artworkUrl);
                JSObject res = new JSObject();
                res.put("started", true);
                call.resolve(res);
            } else {
                try {
                    ctx.startService(new Intent(ctx, NotchMediaService.class));
                } catch (Exception ignored) {}
                mainHandler.postDelayed(() -> {
                    NotchMediaService bound = NotchMediaService.getInstance();
                    JSObject res = new JSObject();
                    if (bound != null) {
                        bound.loadAndPlay(songId, url, title, artist, album, artworkUrl);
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

        CachedYtStream cached = ytDirectCache.get(videoId);
        if (cached != null && System.currentTimeMillis() < cached.expiresAt) {
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("url", cached.url);
            res.put("durationSeconds", cached.durationSeconds);
            call.resolve(res);
            return;
        }

        ytExecutor.execute(() -> {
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
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    call.resolve(res);
                    return;
                }

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }

                JSONObject data = new JSONObject(sb.toString());
                JSONObject status = data.optJSONObject("playabilityStatus");
                if (status == null || !"OK".equals(status.optString("status"))) {
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    call.resolve(res);
                    return;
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
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    call.resolve(res);
                    return;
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
                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("url", bestUrl);
                res.put("durationSeconds", dur);
                call.resolve(res);
            } catch (Exception e) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
