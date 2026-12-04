package com.musicfy.cloud;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@SuppressWarnings({"UnsafeOptInUsageError", "deprecation"})
public class NotchMediaService extends MediaSessionService {

    public static final String EXTRA_PROMOTE_FOREGROUND = "promote_foreground";
    private static final String CHANNEL_ID = "default_channel_id";
    private static final int NOTIFICATION_ID = 1001;
    private static final long WAKE_LOCK_TIMEOUT_MS = 6L * 60L * 60L * 1000L;

    public static class NativeQueueItem {
        public final String songId;
        public final String url;
        public final String youtubeId;
        public final String title;
        public final String artist;
        public final String album;
        public final String artworkUrl;

        public NativeQueueItem(
            String songId,
            String url,
            String youtubeId,
            String title,
            String artist,
            String album,
            String artworkUrl
        ) {
            this.songId = songId != null ? songId : "";
            this.url = url != null ? url : "";
            this.youtubeId = youtubeId != null ? youtubeId : "";
            this.title = title != null && !title.isEmpty() ? title : "Music-fy";
            this.artist = artist != null && !artist.isEmpty() ? artist : "Streaming";
            this.album = album != null && !album.isEmpty() ? album : "Music-fy Cloud";
            this.artworkUrl = artworkUrl != null ? artworkUrl : "";
        }
    }

    private static WeakReference<NotchMediaService> activeServiceRef = new WeakReference<>(null);

    @Nullable
    public static NotchMediaService getInstance() {
        return activeServiceRef.get();
    }

    private ExoPlayer player;
    private MediaSession mediaSession;
    private final Handler progressHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService resolverExecutor = Executors.newSingleThreadExecutor();
    private final NotchAudioEffects audioEffects = new NotchAudioEffects();
    private final Object queueLock = new Object();
    private final List<NativeQueueItem> nativeQueue = new ArrayList<>();
    private final Random random = new Random();

    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    private volatile boolean handlingPlayback = false;
    private volatile boolean foregroundPromoted = false;
    private volatile int loadGeneration = 0;
    private volatile Boolean lastEmittedPlayWhenReady = null;

    private int nativeQueueIndex = 0;
    private String repeatMode = "off";
    private boolean isShuffled = false;
    private float currentVolume = 1.0f;

    private String currentSongId = "";
    private String currentYoutubeId = "";
    private String currentTitle = "Music-fy";
    private String currentArtist = "Streaming";
    private String currentAlbum = "Music-fy Cloud";
    private String currentArtUrl = "";
    private int errorRetryCount = 0;

    private final Runnable progressTick = new Runnable() {
        @Override
        public void run() {
            if (player != null && handlingPlayback && player.isPlaying()) {
                double pos = player.getCurrentPosition() / 1000.0;
                double dur = player.getDuration() > 0 ? player.getDuration() / 1000.0 : 0.0;
                NotchPlayerPlugin.emitPlaybackProgress(currentSongId, pos, dur);
                NotchOverlayManager.getInstance(getApplicationContext()).updateProgress(pos, dur);
                progressHandler.postDelayed(this, 900);
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        activeServiceRef = new WeakReference<>(this);
        createNotificationChannel();
        initPowerLocks();
        NotchPlayerPlugin.applyPendingEqualizerTo(this);

        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(12000)
            .setReadTimeoutMs(15000)
            .setUserAgent("com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip");

        DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpFactory);

        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(20000, 90000, 600, 2000)
            .setBackBuffer(30000, true)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build();

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        player = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(this).setDataSourceFactory(dataSourceFactory))
            .setLoadControl(loadControl)
            .setAudioAttributes(attrs, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        player.setVolume(currentVolume);
        int initialSessionId = player.getAudioSessionId();
        if (initialSessionId > 0) {
            audioEffects.attachToSession(initialSessionId);
        }

        player.addListener(new Player.Listener() {
            @Override
            public void onAudioSessionIdChanged(int audioSessionId) {
                audioEffects.attachToSession(audioSessionId);
            }

            @Override
            public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
                if (!handlingPlayback) return;
                NotchOverlayManager.getInstance(getApplicationContext()).updatePlayingState(playWhenReady);
                if (lastEmittedPlayWhenReady == null || lastEmittedPlayWhenReady != playWhenReady) {
                    lastEmittedPlayWhenReady = playWhenReady;
                    NotchPlayerPlugin.emitMediaAction(playWhenReady ? "play" : "pause", playWhenReady);
                }
                progressHandler.removeCallbacks(progressTick);
                if (playWhenReady) {
                    acquireLocks();
                    ensureForegroundNotification();
                    progressHandler.postDelayed(progressTick, 350);
                } else {
                    releaseLocks();
                }
            }

            @Override
            public void onIsPlayingChanged(boolean playing) {
                if (!handlingPlayback) return;
                progressHandler.removeCallbacks(progressTick);
                if (playing || player.getPlayWhenReady()) {
                    progressHandler.postDelayed(progressTick, 450);
                }
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (!handlingPlayback) return;
                if (playbackState == Player.STATE_READY) {
                    errorRetryCount = 0;
                    if (player != null && player.getAudioSessionId() > 0) {
                        audioEffects.attachToSession(player.getAudioSessionId());
                    }
                    double pos = player.getCurrentPosition() / 1000.0;
                    double dur = player.getDuration() > 0 ? player.getDuration() / 1000.0 : 0.0;
                    NotchPlayerPlugin.emitPlaybackProgress(currentSongId, pos, dur);
                    NotchOverlayManager.getInstance(getApplicationContext()).updateProgress(pos, dur);
                    if (player.getPlayWhenReady()) {
                        progressHandler.removeCallbacks(progressTick);
                        progressHandler.postDelayed(progressTick, 450);
                    }
                } else if (playbackState == Player.STATE_ENDED) {
                    progressHandler.removeCallbacks(progressTick);
                    handleNativeTrackEnded();
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                if (!handlingPlayback) return;
                if (errorRetryCount < 1 && currentYoutubeId != null && !currentYoutubeId.isEmpty()) {
                    errorRetryCount++;
                    final int gen = loadGeneration;
                    final String vid = currentYoutubeId;
                    final String songId = currentSongId;
                    final String title = currentTitle;
                    final String artist = currentArtist;
                    final String album = currentAlbum;
                    final String artUrl = currentArtUrl;
                    resolverExecutor.execute(() -> {
                        NotchPlayerPlugin.CachedYtResult fresh = NotchPlayerPlugin.resolveYoutubeUrlSync(vid);
                        if (fresh != null && fresh.url != null && gen == loadGeneration && handlingPlayback) {
                            progressHandler.post(() -> {
                                if (gen == loadGeneration && handlingPlayback) {
                                    startResolvedMediaItem(songId, fresh.url, title, artist, album, artUrl, vid);
                                }
                            });
                        } else {
                            progressHandler.post(() -> {
                                if (gen == loadGeneration) {
                                    handlingPlayback = false;
                                    releaseLocks();
                                    NotchPlayerPlugin.emitError(songId, error.getMessage());
                                }
                            });
                        }
                    });
                    return;
                }
                handlingPlayback = false;
                releaseLocks();
                progressHandler.removeCallbacks(progressTick);
                NotchPlayerPlugin.emitError(currentSongId, error.getMessage());
            }
        });

        ForwardingPlayer sessionPlayer = new ForwardingPlayer(player) {
            @Override
            public Player.Commands getAvailableCommands() {
                return super.getAvailableCommands()
                    .buildUpon()
                    .add(Player.COMMAND_SEEK_TO_NEXT)
                    .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                    .add(Player.COMMAND_PLAY_PAUSE)
                    .add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                    .build();
            }

            @Override
            public boolean isCommandAvailable(int command) {
                if (command == Player.COMMAND_SEEK_TO_NEXT
                    || command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM
                    || command == Player.COMMAND_SEEK_TO_PREVIOUS
                    || command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM) {
                    return true;
                }
                return super.isCommandAvailable(command);
            }

            @Override
            public void seekToNext() {
                handleNativeSkipNext();
            }

            @Override
            public void seekToNextMediaItem() {
                handleNativeSkipNext();
            }

            @Override
            public void seekToPrevious() {
                handleNativeSkipPrev();
            }

            @Override
            public void seekToPreviousMediaItem() {
                handleNativeSkipPrev();
            }
        };

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent sessionActivity = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        mediaSession = new MediaSession.Builder(this, sessionPlayer)
            .setSessionActivity(sessionActivity)
            .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                    NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "Music-fy Playback",
                        NotificationManager.IMPORTANCE_LOW
                    );
                    ch.setDescription("Background and lockscreen music playback");
                    ch.setShowBadge(false);
                    ch.setSound(null, null);
                    nm.createNotificationChannel(ch);
                }
            } catch (Throwable ignored) {}
        }
    }

    private void initPowerLocks() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MusicFy:MediaWakeLock");
                wakeLock.setReferenceCounted(false);
            }
        } catch (Throwable ignored) {}

        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "MusicFy:MediaWifiLock");
                wifiLock.setReferenceCounted(false);
            }
        } catch (Throwable ignored) {}
    }

    private void acquireLocks() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
            }
        } catch (Throwable ignored) {}
        try {
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Throwable ignored) {}
    }

    private void releaseLocks() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Throwable ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Throwable ignored) {}
    }

    private void ensureForegroundNotification() {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                0,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            int iconRes = getApplicationInfo().icon != 0
                ? getApplicationInfo().icon
                : android.R.drawable.ic_media_play;

            Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle(currentTitle != null && !currentTitle.isEmpty() ? currentTitle : "Music-fy")
                .setContentText(currentArtist != null && !currentArtist.isEmpty() ? currentArtist : "Streaming")
                .setSmallIcon(iconRes)
                .setContentIntent(contentIntent)
                .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(true)
                .setSilent(true)
                .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            foregroundPromoted = true;
        } catch (Throwable ignored) {}
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if ((intent != null && intent.getBooleanExtra(EXTRA_PROMOTE_FOREGROUND, false))
            || (handlingPlayback && player != null && player.getPlayWhenReady())) {
            ensureForegroundNotification();
        }
        super.onStartCommand(intent, flags, startId);
        return START_STICKY;
    }

    public boolean isHandlingPlayback() {
        return handlingPlayback;
    }

    public boolean isForegroundPromoted() {
        return foregroundPromoted;
    }

    public void syncEqualizer(
        boolean enabled,
        String soundEffect,
        double preampDb,
        double[] bands,
        int bassBoostPct,
        int clarityBoostPct,
        int spatialWidthPct,
        int ambiencePct,
        boolean loudnessHd
    ) {
        audioEffects.updateConfig(
            enabled,
            soundEffect,
            preampDb,
            bands,
            bassBoostPct,
            clarityBoostPct,
            spatialWidthPct,
            ambiencePct,
            loudnessHd
        );
        NotchOverlayManager.getInstance(getApplicationContext())
            .setQualityLabel(NotchPlayerPlugin.resolveEffectLabel(enabled, soundEffect));
    }

    public void setVolume(float volume) {
        this.currentVolume = Math.max(0f, Math.min(1f, volume));
        if (player != null) {
            player.setVolume(this.currentVolume);
        }
    }

    public void setNativeQueue(List<NativeQueueItem> items, int currentIndex, String repeatMode, boolean isShuffled) {
        synchronized (queueLock) {
            nativeQueue.clear();
            if (items != null) {
                nativeQueue.addAll(items);
            }
            if (nativeQueue.isEmpty()) {
                this.nativeQueueIndex = 0;
            } else {
                this.nativeQueueIndex = Math.max(0, Math.min(currentIndex, nativeQueue.size() - 1));
            }
            this.repeatMode = repeatMode != null ? repeatMode : "off";
            this.isShuffled = isShuffled;
        }
    }

    private void syncIndexForSongId(String songId) {
        if (songId == null || songId.isEmpty()) return;
        synchronized (queueLock) {
            for (int i = 0; i < nativeQueue.size(); i++) {
                if (songId.equals(nativeQueue.get(i).songId)) {
                    nativeQueueIndex = i;
                    return;
                }
            }
        }
    }

    public void loadAndPlay(
        String songId,
        String url,
        String title,
        String artist,
        String album,
        String artworkUrl,
        String youtubeId
    ) {
        loadGeneration++;
        errorRetryCount = 0;
        syncIndexForSongId(songId);
        startResolvedMediaItem(songId, url, title, artist, album, artworkUrl, youtubeId);
    }

    private void startResolvedMediaItem(
        String songId,
        String url,
        String title,
        String artist,
        String album,
        String artworkUrl,
        String youtubeId
    ) {
        progressHandler.removeCallbacks(progressTick);
        this.currentSongId = songId != null ? songId : "";
        this.currentYoutubeId = youtubeId != null ? youtubeId : "";
        this.currentTitle = title != null && !title.isEmpty() ? title : "Music-fy";
        this.currentArtist = artist != null && !artist.isEmpty() ? artist : "Streaming";
        this.currentAlbum = album != null && !album.isEmpty() ? album : "Music-fy Cloud";
        this.currentArtUrl = artworkUrl != null ? artworkUrl : "";
        this.handlingPlayback = true;
        this.lastEmittedPlayWhenReady = null;
        NotchPlayerPlugin.emitPlaybackProgress(this.currentSongId, 0.0, 0.0);

        ensureForegroundNotification();
        acquireLocks();

        MediaMetadata.Builder meta = new MediaMetadata.Builder()
            .setTitle(this.currentTitle)
            .setArtist(this.currentArtist)
            .setAlbumTitle(this.currentAlbum);

        if (this.currentArtUrl.startsWith("http")) {
            try {
                meta.setArtworkUri(Uri.parse(this.currentArtUrl));
            } catch (Exception ignored) {}
        }

        MediaItem item = new MediaItem.Builder()
            .setMediaId(this.currentSongId.isEmpty() ? url : this.currentSongId)
            .setUri(url)
            .setMediaMetadata(meta.build())
            .build();

        player.setVolume(currentVolume);
        player.setMediaItem(item);
        player.prepare();
        player.setPlayWhenReady(true);
        player.play();

        if (player.getAudioSessionId() > 0) {
            audioEffects.attachToSession(player.getAudioSessionId());
        }

        NotchOverlayManager.getInstance(getApplicationContext())
            .showOrUpdate(this.currentTitle, this.currentArtist, this.currentAlbum, this.currentArtUrl, true);
    }

    private void handleNativeTrackEnded() {
        if ("one".equals(repeatMode) && player != null && handlingPlayback) {
            player.seekTo(0);
            player.setPlayWhenReady(true);
            player.play();
            NotchOverlayManager.getInstance(getApplicationContext()).updatePlayingState(true);
            return;
        }
        if (!tryAdvanceQueue(1, false)) {
            releaseLocks();
            NotchOverlayManager.getInstance(getApplicationContext()).updatePlayingState(false);
            NotchPlayerPlugin.emitMediaAction("ended", false);
        }
    }

    private void handleNativeSkipNext() {
        if (!tryAdvanceQueue(1, true)) {
            NotchPlayerPlugin.emitMediaAction("next", null);
        }
    }

    private void handleNativeSkipPrev() {
        if (player != null && handlingPlayback && player.getCurrentPosition() > 3000L) {
            seekSeconds(0.0);
            return;
        }
        if (!tryAdvanceQueue(-1, true)) {
            NotchPlayerPlugin.emitMediaAction("prev", null);
        }
    }

    private boolean tryAdvanceQueue(int step, boolean userInitiated) {
        NativeQueueItem targetItem = null;
        int targetIdx = -1;

        synchronized (queueLock) {
            if (nativeQueue.isEmpty()) {
                return false;
            }
            if (nativeQueue.size() == 1) {
                if (userInitiated || "all".equals(repeatMode)) {
                    targetIdx = 0;
                    targetItem = nativeQueue.get(0);
                } else {
                    return false;
                }
            } else if (step > 0) {
                int nextIdx;
                if (isShuffled) {
                    nextIdx = random.nextInt(nativeQueue.size() - 1);
                    if (nextIdx >= nativeQueueIndex) nextIdx += 1;
                } else {
                    nextIdx = nativeQueueIndex + 1;
                    if (nextIdx >= nativeQueue.size()) {
                        if (userInitiated || "all".equals(repeatMode)) {
                            nextIdx = 0;
                        } else {
                            return false;
                        }
                    }
                }
                targetIdx = nextIdx;
                targetItem = nativeQueue.get(nextIdx);
            } else {
                int prevIdx = nativeQueueIndex - 1;
                if (prevIdx < 0) {
                    prevIdx = "all".equals(repeatMode) && nativeQueue.size() > 1 ? nativeQueue.size() - 1 : 0;
                }
                targetIdx = prevIdx;
                targetItem = nativeQueue.get(prevIdx);
            }

            if (targetItem != null) {
                nativeQueueIndex = targetIdx;
            }
        }

        if (targetItem == null) {
            return false;
        }

        final NativeQueueItem itemToPlay = targetItem;
        final int finalIdx = targetIdx;
        final int gen = ++loadGeneration;
        errorRetryCount = 0;

        boolean needsYtDirect = itemToPlay.youtubeId != null && !itemToPlay.youtubeId.isEmpty()
            && (itemToPlay.url.isEmpty() || itemToPlay.url.contains("/api/yt-audio"));

        if (needsYtDirect) {
            this.currentSongId = itemToPlay.songId;
            this.currentYoutubeId = itemToPlay.youtubeId;
            this.currentTitle = itemToPlay.title;
            this.currentArtist = itemToPlay.artist;
            this.currentAlbum = itemToPlay.album;
            this.currentArtUrl = itemToPlay.artworkUrl;
            this.handlingPlayback = true;
            ensureForegroundNotification();
            acquireLocks();
            NotchOverlayManager.getInstance(getApplicationContext())
                .showOrUpdate(itemToPlay.title, itemToPlay.artist, itemToPlay.artworkUrl, true);
            NotchPlayerPlugin.emitTrackChanged(itemToPlay.songId, finalIdx);

            resolverExecutor.execute(() -> {
                NotchPlayerPlugin.CachedYtResult resolved = NotchPlayerPlugin.resolveYoutubeUrlSync(itemToPlay.youtubeId);
                String playUrl = (resolved != null && resolved.url != null && resolved.url.startsWith("http"))
                    ? resolved.url
                    : itemToPlay.url;
                progressHandler.post(() -> {
                    if (gen != loadGeneration) return;
                    if (playUrl != null && playUrl.startsWith("http")) {
                        startResolvedMediaItem(
                            itemToPlay.songId,
                            playUrl,
                            itemToPlay.title,
                            itemToPlay.artist,
                            itemToPlay.album,
                            itemToPlay.artworkUrl,
                            itemToPlay.youtubeId
                        );
                    } else {
                        NotchPlayerPlugin.emitMediaAction(step >= 0 ? "next" : "prev", null);
                    }
                });
            });
            return true;
        }

        if (itemToPlay.url != null && itemToPlay.url.startsWith("http")) {
            startResolvedMediaItem(
                itemToPlay.songId,
                itemToPlay.url,
                itemToPlay.title,
                itemToPlay.artist,
                itemToPlay.album,
                itemToPlay.artworkUrl,
                itemToPlay.youtubeId
            );
            NotchPlayerPlugin.emitTrackChanged(itemToPlay.songId, finalIdx);
            return true;
        }

        return false;
    }

    public void pausePlayback() {
        if (player != null) {
            player.pause();
        }
        releaseLocks();
        NotchOverlayManager.getInstance(getApplicationContext()).updatePlayingState(false);
    }

    public void resumePlayback() {
        if (player != null) {
            acquireLocks();
            ensureForegroundNotification();
            player.play();
        }
        NotchOverlayManager.getInstance(getApplicationContext()).updatePlayingState(true);
    }

    public void seekSeconds(double seconds) {
        if (player != null && handlingPlayback) {
            long durMs = player.getDuration();
            long targetMs = Math.max(0L, Math.round(seconds * 1000.0));
            if (durMs > 500L) {
                targetMs = Math.min(targetMs, durMs - 300L);
            }
            player.seekTo(targetMs);
            double sec = targetMs / 1000.0;
            double durSec = durMs > 0 ? durMs / 1000.0 : 0.0;
            NotchPlayerPlugin.emitPlaybackProgress(currentSongId, sec, durSec);
            NotchOverlayManager.getInstance(getApplicationContext()).updateProgress(sec, durSec);
        }
    }

    public void stopPlayback() {
        loadGeneration++;
        handlingPlayback = false;
        lastEmittedPlayWhenReady = null;
        progressHandler.removeCallbacks(progressTick);
        releaseLocks();
        if (player != null) {
            try {
                player.stop();
                player.clearMediaItems();
            } catch (Exception ignored) {}
        }
        if (foregroundPromoted) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_REMOVE);
                } else {
                    stopForeground(true);
                }
            } catch (Throwable ignored) {}
            foregroundPromoted = false;
        }
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        if (player != null && player.getPlayWhenReady() && player.getPlaybackState() != Player.STATE_ENDED) {
            return;
        }
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        activeServiceRef = new WeakReference<>(null);
        progressHandler.removeCallbacksAndMessages(null);
        resolverExecutor.shutdownNow();
        releaseLocks();
        audioEffects.release();
        if (mediaSession != null) {
            try { mediaSession.release(); } catch (Exception ignored) {}
            mediaSession = null;
        }
        if (player != null) {
            try { player.release(); } catch (Exception ignored) {}
            player = null;
        }
        NotchOverlayManager.getInstance(getApplicationContext()).hide();
        super.onDestroy();
    }
}
