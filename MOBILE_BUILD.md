# Music-fy Mobile Native Build (Android APK & iOS Dynamic Island)

## What is Included
- **Android (`android/`):**
  - `NotchMediaService.java`: True AndroidX `Media3 ExoPlayer` + `MediaSessionService` foreground playback engine with WakeLock and hardware Lock Screen / Notification controls.
  - `NotchOverlayManager.java`: Reads the phone's real hardware camera `DisplayCutout` coordinates and renders the artwork + 5-bar equalizer wave capsule right around the physical punch-hole / notch across all apps (with tap-to-expand mini controls).
- **iOS (`ios/`):**
  - `CapacitorView.swift` + `Info.plist`: Configures `AVAudioSession(.playback)` background audio, `MPNowPlayingInfoCenter` / `MPRemoteCommandCenter` for Lock Screen & System Dynamic Island, and `ActivityKit` Live Activity hooks.
  - `ios/MusicfyWidgetExtension/MusicfyDynamicIslandWidget.swift`: Ready WidgetKit extension template for custom Dynamic Island compact/expanded Live Activities when compiled with an Apple Developer Team ID in Xcode.

## 1. Set Your Netlify Backend URL (Important for Native APK / IPA)
Standalone mobile apps load local bundled files, so `/api/*` proxies (`yt-audio`, `saavn-search`, `spotify-search`, `catalog`) need your deployed Netlify URL:
- Either set `VITE_API_BASE_URL=https://your-site.netlify.app` in `.env` / GitHub Actions Variables before building, **OR**
- Inside the installed mobile app open **Settings -> Phone Hardware Notch & Background Audio -> Netlify Streaming Backend URL** and save your Netlify URL once.

## 2. Automatic Cloud Build (GitHub Actions - No Local Android SDK / Xcode Required)
1. Push this project to GitHub (`main` branch).
2. In your GitHub repo **Settings -> Secrets and variables -> Actions -> Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_API_BASE_URL` (your deployed `https://...netlify.app` URL)
3. Open **Actions -> Build Android APK & iOS IPA** and run/download:
   - **`Music-fy-Android-Debug-APK`** (`app-debug.apk` -> install directly on Android)
   - **`Music-fy-iOS-Unsigned-IPA`** (install via AltStore / Sideloadly or sign with Xcode)

## 3. Enable Hardware Camera Notch Overlay on Android
1. Install and open **Music-fy** on your Android phone.
2. Go to **Settings -> Phone Hardware Notch & Background Audio -> Grant Notch Permission**.
3. Allow **Display over other apps** for Music-fy.
4. Play any song — your phone's physical camera cutout will show album artwork on the left and live red equalizer wave bars on the right across all apps and home screen.
