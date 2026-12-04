package com.musicfy.cloud;

import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.audiofx.Virtualizer;

/**
 * Native hardware AudioEffect DSP processor attached directly to ExoPlayer's
 * audio session ID so all sound modes (Dolby Atmos 3D, Cinema Bass, Concert Hall,
 * Vocal HD, Clear HD, and Custom 10-Band EQ) continue running in background and
 * screen-off playback independently of WebView.
 */
@SuppressWarnings("deprecation")
public class NotchAudioEffects {

    private static final double[] TEN_BAND_HZ = {
        31.0, 62.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0
    };

    private int currentSessionId = 0;
    private Equalizer equalizer;
    private BassBoost bassBoostFx;
    private Virtualizer virtualizerFx;
    private LoudnessEnhancer loudnessFx;

    private boolean enabled = false;
    private String soundEffect = "off";
    private float preampDb = 0f;
    private final float[] bandsDb = new float[10];
    private int bassBoostPct = 0;
    private int clarityBoostPct = 0;
    private int spatialWidthPct = 0;
    private int ambiencePct = 0;
    private boolean loudnessHd = false;

    public synchronized void attachToSession(int audioSessionId) {
        if (audioSessionId <= 0) return;
        if (audioSessionId == currentSessionId && equalizer != null) {
            applyCurrentSettings();
            return;
        }
        releaseEffects();
        currentSessionId = audioSessionId;

        try {
            equalizer = new Equalizer(0, audioSessionId);
        } catch (Throwable ignored) {
            equalizer = null;
        }
        try {
            bassBoostFx = new BassBoost(0, audioSessionId);
        } catch (Throwable ignored) {
            bassBoostFx = null;
        }
        try {
            virtualizerFx = new Virtualizer(0, audioSessionId);
        } catch (Throwable ignored) {
            virtualizerFx = null;
        }
        try {
            loudnessFx = new LoudnessEnhancer(audioSessionId);
        } catch (Throwable ignored) {
            loudnessFx = null;
        }

        applyCurrentSettings();
    }

    public synchronized void updateConfig(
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
        this.enabled = enabled;
        this.soundEffect = soundEffect != null ? soundEffect : "off";
        this.preampDb = (float) Math.max(-12.0, Math.min(12.0, preampDb));
        for (int i = 0; i < 10; i++) {
            double v = (bands != null && i < bands.length) ? bands[i] : 0.0;
            this.bandsDb[i] = (float) Math.max(-12.0, Math.min(12.0, v));
        }
        this.bassBoostPct = Math.max(0, Math.min(100, bassBoostPct));
        this.clarityBoostPct = Math.max(0, Math.min(100, clarityBoostPct));
        this.spatialWidthPct = Math.max(0, Math.min(100, spatialWidthPct));
        this.ambiencePct = Math.max(0, Math.min(100, ambiencePct));
        this.loudnessHd = loudnessHd;

        applyCurrentSettings();
    }

    private boolean isAnyEffectNonZero() {
        if (Math.abs(preampDb) > 0.1f || bassBoostPct > 0 || clarityBoostPct > 0 || spatialWidthPct > 0 || loudnessHd) {
            return true;
        }
        for (float b : bandsDb) {
            if (Math.abs(b) > 0.1f) return true;
        }
        return false;
    }

    private double interpolateBandDb(double centerHz) {
        if (centerHz <= TEN_BAND_HZ[0]) return bandsDb[0];
        int last = TEN_BAND_HZ.length - 1;
        if (centerHz >= TEN_BAND_HZ[last]) return bandsDb[last];

        double logHz = Math.log10(centerHz);
        for (int i = 0; i < last; i++) {
            double f0 = TEN_BAND_HZ[i];
            double f1 = TEN_BAND_HZ[i + 1];
            if (centerHz >= f0 && centerHz <= f1) {
                double t = (logHz - Math.log10(f0)) / (Math.log10(f1) - Math.log10(f0));
                return bandsDb[i] + (bandsDb[i + 1] - bandsDb[i]) * t;
            }
        }
        return 0.0;
    }

    private synchronized void applyCurrentSettings() {
        boolean active = enabled && (!"off".equals(soundEffect) || isAnyEffectNonZero());

        if (equalizer != null) {
            try {
                if (!active) {
                    equalizer.setEnabled(false);
                } else {
                    short numBands = equalizer.getNumberOfBands();
                    short[] range = equalizer.getBandLevelRange();
                    short minMb = (range != null && range.length >= 2) ? range[0] : (short) -1500;
                    short maxMb = (range != null && range.length >= 2) ? range[1] : (short) 1500;
                    double negPreamp = preampDb < 0f ? preampDb * 0.75 : 0.0;

                    for (short b = 0; b < numBands; b++) {
                        double centerHz = Math.max(20.0, equalizer.getCenterFreq(b) / 1000.0);
                        double db = interpolateBandDb(centerHz) + negPreamp;

                        if (centerHz <= 150.0) {
                            db += (bassBoostPct / 100.0) * 3.5;
                        } else if (centerHz <= 280.0) {
                            db += (bassBoostPct / 100.0) * 1.4;
                        }
                        if (centerHz >= 900.0 && centerHz <= 4200.0) {
                            db += (clarityBoostPct / 100.0) * 2.8;
                        } else if (centerHz > 4200.0) {
                            db += (clarityBoostPct / 100.0) * 3.6;
                        }
                        if ("concert_hall".equals(soundEffect) && centerHz >= 220.0 && centerHz <= 1200.0) {
                            db += (ambiencePct / 100.0) * 1.6;
                        }

                        short levelMb = (short) Math.max(minMb, Math.min(maxMb, Math.round(db * 100.0)));
                        equalizer.setBandLevel(b, levelMb);
                    }
                    equalizer.setEnabled(true);
                }
            } catch (Throwable ignored) {}
        }

        if (bassBoostFx != null) {
            try {
                boolean useBass = active && bassBoostPct > 0;
                if (useBass) {
                    short strength = (short) Math.max(0, Math.min(1000, Math.round((bassBoostPct / 100.0) * 780.0)));
                    bassBoostFx.setStrength(strength);
                }
                bassBoostFx.setEnabled(useBass);
            } catch (Throwable ignored) {}
        }

        if (virtualizerFx != null) {
            try {
                double effSpatial = spatialWidthPct;
                if ("concert_hall".equals(soundEffect)) {
                    effSpatial = Math.min(100.0, effSpatial + ambiencePct * 0.25);
                }
                boolean useSpatial = active && effSpatial > 0.5;
                if (useSpatial) {
                    short strength = (short) Math.max(0, Math.min(1000, Math.round((effSpatial / 100.0) * 850.0)));
                    virtualizerFx.setStrength(strength);
                }
                virtualizerFx.setEnabled(useSpatial);
            } catch (Throwable ignored) {}
        }

        if (loudnessFx != null) {
            try {
                int gainMb = 0;
                if (loudnessHd) gainMb += 260;
                if (preampDb > 0f) gainMb += Math.round(preampDb * 55f);
                if ("dolby_atmos".equals(soundEffect)) gainMb += 140;
                else if ("clear_hd".equals(soundEffect)) gainMb += 120;
                gainMb = Math.max(0, Math.min(550, gainMb));

                boolean useLoudness = active && gainMb > 0;
                if (useLoudness) {
                    loudnessFx.setTargetGain(gainMb);
                }
                loudnessFx.setEnabled(useLoudness);
            } catch (Throwable ignored) {}
        }
    }

    private void releaseEffects() {
        if (equalizer != null) {
            try { equalizer.setEnabled(false); equalizer.release(); } catch (Throwable ignored) {}
            equalizer = null;
        }
        if (bassBoostFx != null) {
            try { bassBoostFx.setEnabled(false); bassBoostFx.release(); } catch (Throwable ignored) {}
            bassBoostFx = null;
        }
        if (virtualizerFx != null) {
            try { virtualizerFx.setEnabled(false); virtualizerFx.release(); } catch (Throwable ignored) {}
            virtualizerFx = null;
        }
        if (loudnessFx != null) {
            try { loudnessFx.setEnabled(false); loudnessFx.release(); } catch (Throwable ignored) {}
            loudnessFx = null;
        }
    }

    public synchronized void release() {
        releaseEffects();
        currentSessionId = 0;
    }
}
