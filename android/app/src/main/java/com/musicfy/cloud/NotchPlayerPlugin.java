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
import java.lang.ref.WeakReference;

@CapacitorPlugin(name = "NotchPlayer")
public class NotchPlayerPlugin extends Plugin {

    private static WeakReference<NotchPlayerPlugin> pluginRef = new WeakReference<>(null);
    private static final Handler mainHandler = new Handler(Looper.getMainLooper());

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
}
