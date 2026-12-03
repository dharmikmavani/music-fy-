package com.musicfy.cloud;

import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import java.lang.ref.WeakReference;

@SuppressWarnings("UnsafeOptInUsageError")
public class NotchMediaService extends MediaSessionService {

    private static WeakReference<NotchMediaService> activeServiceRef = new WeakReference<>(null);

    @Nullable
    public static NotchMediaService getInstance() {
        return activeServiceRef.get();
    }

    private ExoPlayer player;
    private MediaSession mediaSession;
    private final Handler progressHandler = new Handler(Looper.getMainLooper());
    private volatile boolean handlingPlayback = false;
    private String currentSongId = "";
    private String currentTitle = "Music-fy";
    private String currentArtist = "Streaming";
    private String currentArtUrl = "";

    private final Runnable progressTick = new Runnable() {
        @Override
        public void run() {
            if (player != null && handlingPlayback && player.isPlaying()) {
                double pos = player.getCurrentPosition() / 1000.0;
                double dur = player.getDuration() > 0 ? player.getDuration() / 1000.0 : 0.0;
                NotchPlayerPlugin.emitPlaybackProgress(currentSongId, pos, dur);
                progressHandler.postDelayed(this, 900);
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        activeServiceRef = new WeakReference<>(this);

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        player = new ExoPlayer.Builder(this)
            .setAudioAttributes(attrs, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        player.addListener(new Player.Listener() {
            @Override
            public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
                if (!handlingPlayback) return;
                // Only emit play/pause intent when playWhenReady actually flips (never pause during seek buffering!)
                NotchOverlayManager.getInstance(getApplicationContext()).updatePlayingState(playWhenReady);
                NotchPlayerPlugin.emitMediaAction(playWhenReady ? "play" : "pause", playWhenReady);
                progressHandler.removeCallbacks(progressTick);
                if (playWhenReady) {
                    progressHandler.postDelayed(progressTick, 350);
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
                    double dur = player.getDuration() > 0 ? player.getDuration() / 1000.0 : 0.0;
                    NotchPlayerPlugin.emitPlaybackProgress(currentSongId, player.getCurrentPosition() / 1000.0, dur);
                    if (player.getPlayWhenReady()) {
                        progressHandler.removeCallbacks(progressTick);
                        progressHandler.postDelayed(progressTick, 450);
                    }
                } else if (playbackState == Player.STATE_ENDED) {
                    progressHandler.removeCallbacks(progressTick);
                    NotchPlayerPlugin.emitMediaAction("ended", false);
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                if (!handlingPlayback) return;
                handlingPlayback = false;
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
                NotchPlayerPlugin.emitMediaAction("next", null);
            }

            @Override
            public void seekToNextMediaItem() {
                NotchPlayerPlugin.emitMediaAction("next", null);
            }

            @Override
            public void seekToPrevious() {
                NotchPlayerPlugin.emitMediaAction("prev", null);
            }

            @Override
            public void seekToPreviousMediaItem() {
                NotchPlayerPlugin.emitMediaAction("prev", null);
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

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        super.onStartCommand(intent, flags, startId);
        return START_STICKY;
    }

    public boolean isHandlingPlayback() {
        return handlingPlayback;
    }

    public void loadAndPlay(String songId, String url, String title, String artist, String album, String artworkUrl) {
        this.currentSongId = songId != null ? songId : "";
        this.currentTitle = title != null && !title.isEmpty() ? title : "Music-fy";
        this.currentArtist = artist != null && !artist.isEmpty() ? artist : "Streaming";
        this.currentArtUrl = artworkUrl != null ? artworkUrl : "";
        this.handlingPlayback = true;

        MediaMetadata.Builder meta = new MediaMetadata.Builder()
            .setTitle(this.currentTitle)
            .setArtist(this.currentArtist)
            .setAlbumTitle(album != null && !album.isEmpty() ? album : "Music-fy Cloud");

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

        player.setMediaItem(item);
        player.prepare();
        player.setPlayWhenReady(true);
        player.play();

        NotchOverlayManager.getInstance(getApplicationContext())
            .showOrUpdate(this.currentTitle, this.currentArtist, this.currentArtUrl, true);
    }

    public void pausePlayback() {
        if (player != null) {
            player.pause();
        }
        NotchOverlayManager.getInstance(getApplicationContext()).updatePlayingState(false);
    }

    public void resumePlayback() {
        if (player != null) {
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
            double durSec = durMs > 0 ? durMs / 1000.0 : 0.0;
            NotchPlayerPlugin.emitPlaybackProgress(currentSongId, targetMs / 1000.0, durSec);
        }
    }

    public void stopPlayback() {
        handlingPlayback = false;
        progressHandler.removeCallbacks(progressTick);
        if (player != null) {
            try {
                player.stop();
                player.clearMediaItems();
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        if (player != null && player.getPlayWhenReady() && player.getPlaybackState() != Player.STATE_ENDED) {
            // Keep foreground media service alive while playing even if activity task is swiped away
            return;
        }
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        activeServiceRef = new WeakReference<>(null);
        progressHandler.removeCallbacksAndMessages(null);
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
