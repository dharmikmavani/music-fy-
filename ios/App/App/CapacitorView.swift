import SwiftUI
import Capacitor
import AVFoundation
import MediaPlayer
#if canImport(ActivityKit)
import ActivityKit
#endif

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MusicfyBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

public final class MusicfyBridgeViewController: CAPBridgeViewController {
    public override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(NotchPlayerPlugin())
    }
}

#if canImport(ActivityKit)
@available(iOS 16.1, *)
public struct MusicfyLiveActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var title: String
        public var artist: String
        public var isPlaying: Bool
        public var progress: Double

        public init(title: String, artist: String, isPlaying: Bool, progress: Double) {
            self.title = title
            self.artist = artist
            self.isPlaying = isPlaying
            self.progress = progress
        }
    }

    public var songId: String
    public init(songId: String) {
        self.songId = songId
    }
}
#endif

@objc(NotchPlayerPlugin)
public final class NotchPlayerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NotchPlayerPlugin"
    public let jsName = "NotchPlayer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "syncTrack", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updatePlaybackState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestOverlayPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setOverlayEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playNativeAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pauseNativeAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resumeNativeAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seekNativeAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopNativeAudio", returnType: CAPPluginReturnPromise)
    ]

    private var lastArtworkUrl: String = ""
    private var cachedArtwork: MPMediaItemArtwork?
    private var currentTitle: String = "Music-fy"
    private var currentArtist: String = "Streaming"
    private var currentAlbum: String = "Music-fy Cloud"
    private var currentDuration: Double = 0
    private var remoteConfigured = false

    #if canImport(ActivityKit)
    private var activeLiveActivityStorage: Any?
    #endif

    @objc override public func load() {
        configureAudioSession()
        configureRemoteCommands()
    }

    private func configureAudioSession() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [])
            try session.setActive(true)
        } catch {}
    }

    private func configureRemoteCommands() {
        if remoteConfigured { return }
        remoteConfigured = true

        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.playCommand.addTarget { [weak self] _ in
            self?.notifyListeners("mediaAction", data: ["action": "play"])
            return .success
        }
        center.pauseCommand.isEnabled = true
        center.pauseCommand.addTarget { [weak self] _ in
            self?.notifyListeners("mediaAction", data: ["action": "pause"])
            return .success
        }
        center.nextTrackCommand.isEnabled = true
        center.nextTrackCommand.addTarget { [weak self] _ in
            self?.notifyListeners("mediaAction", data: ["action": "next"])
            return .success
        }
        center.previousTrackCommand.isEnabled = true
        center.previousTrackCommand.addTarget { [weak self] _ in
            self?.notifyListeners("mediaAction", data: ["action": "prev"])
            return .success
        }
        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            if let posEvent = event as? MPChangePlaybackPositionCommandEvent {
                self?.notifyListeners("mediaAction", data: [
                    "action": "seekTo",
                    "position": posEvent.positionTime
                ])
                return .success
            }
            return .commandFailed
        }
    }

    @objc func syncTrack(_ call: CAPPluginCall) {
        configureAudioSession()
        let songId = call.getString("songId") ?? "track"
        let title = call.getString("title") ?? "Music-fy"
        let artist = call.getString("artist") ?? "Streaming"
        let album = call.getString("album") ?? "Music-fy Cloud"
        let artworkUrl = call.getString("artworkUrl") ?? ""
        let isPlaying = call.getBool("isPlaying") ?? false
        let duration = call.getDouble("duration") ?? 0
        let currentTime = call.getDouble("currentTime") ?? 0

        currentTitle = title
        currentArtist = artist
        currentAlbum = album
        currentDuration = duration

        updateNowPlayingInfo(isPlaying: isPlaying, currentTime: currentTime, duration: duration)
        if artworkUrl != lastArtworkUrl {
            lastArtworkUrl = artworkUrl
            fetchArtwork(from: artworkUrl, isPlaying: isPlaying, currentTime: currentTime, duration: duration)
        }
        updateLiveActivity(songId: songId, title: title, artist: artist, isPlaying: isPlaying, currentTime: currentTime, duration: duration)
        call.resolve()
    }

    @objc func updatePlaybackState(_ call: CAPPluginCall) {
        let isPlaying = call.getBool("isPlaying") ?? false
        let currentTime = call.getDouble("currentTime") ?? 0
        let duration = call.getDouble("duration") ?? currentDuration
        currentDuration = duration

        updateNowPlayingInfo(isPlaying: isPlaying, currentTime: currentTime, duration: duration)
        updateLiveActivity(songId: "active", title: currentTitle, artist: currentArtist, isPlaying: isPlaying, currentTime: currentTime, duration: duration)
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        }
        endLiveActivity()
        call.resolve()
    }

    @objc func getCapabilities(_ call: CAPPluginCall) {
        var supportsLive = false
        var liveEnabled = false
        #if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            supportsLive = true
            liveEnabled = ActivityAuthorizationInfo().areActivitiesEnabled
        }
        #endif
        call.resolve([
            "platform": "ios",
            "isNative": true,
            "hasOverlayPermission": true,
            "overlayEnabled": liveEnabled,
            "hasCutout": true,
            "supportsLiveActivities": supportsLive,
            "liveActivitiesEnabled": liveEnabled
        ])
    }

    @objc func requestOverlayPermission(_ call: CAPPluginCall) {
        call.resolve(["granted": true])
    }

    @objc func setOverlayEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? true
        if !enabled {
            endLiveActivity()
        }
        call.resolve(["enabled": enabled, "needsPermission": false])
    }

    @objc func playNativeAudio(_ call: CAPPluginCall) {
        configureAudioSession()
        call.resolve(["started": false])
    }

    @objc func pauseNativeAudio(_ call: CAPPluginCall) { call.resolve() }
    @objc func resumeNativeAudio(_ call: CAPPluginCall) { call.resolve() }
    @objc func seekNativeAudio(_ call: CAPPluginCall) { call.resolve() }
    @objc func stopNativeAudio(_ call: CAPPluginCall) { call.resolve() }

    private func updateNowPlayingInfo(isPlaying: Bool, currentTime: Double, duration: Double) {
        DispatchQueue.main.async {
            var info: [String: Any] = [
                MPMediaItemPropertyTitle: self.currentTitle,
                MPMediaItemPropertyArtist: self.currentArtist,
                MPMediaItemPropertyAlbumTitle: self.currentAlbum,
                MPNowPlayingInfoPropertyElapsedPlaybackTime: max(0, currentTime),
                MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0
            ]
            if duration > 0 {
                info[MPMediaItemPropertyPlaybackDuration] = duration
            }
            if let art = self.cachedArtwork {
                info[MPMediaItemPropertyArtwork] = art
            }
            MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        }
    }

    private func fetchArtwork(from urlStr: String, isPlaying: Bool, currentTime: Double, duration: Double) {
        guard let url = URL(string: urlStr), urlStr.hasPrefix("http") else {
            cachedArtwork = nil
            return
        }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let self = self, let data = data, let image = UIImage(data: data) else { return }
            let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
            self.cachedArtwork = artwork
            if self.lastArtworkUrl == urlStr {
                self.updateNowPlayingInfo(isPlaying: isPlaying, currentTime: currentTime, duration: duration)
            }
        }.resume()
    }

    private func updateLiveActivity(songId: String, title: String, artist: String, isPlaying: Bool, currentTime: Double, duration: Double) {
        #if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
            let progress = duration > 0 ? min(1.0, max(0.0, currentTime / duration)) : 0.0
            let state = MusicfyLiveActivityAttributes.ContentState(
                title: title,
                artist: artist,
                isPlaying: isPlaying,
                progress: progress
            )
            Task {
                if let current = self.activeLiveActivityStorage as? Activity<MusicfyLiveActivityAttributes> {
                    if #available(iOS 16.2, *) {
                        await current.update(ActivityContent(state: state, staleDate: nil))
                    } else {
                        await current.update(using: state)
                    }
                } else {
                    let attrs = MusicfyLiveActivityAttributes(songId: songId)
                    do {
                        let activity: Activity<MusicfyLiveActivityAttributes>
                        if #available(iOS 16.2, *) {
                            activity = try Activity.request(
                                attributes: attrs,
                                content: ActivityContent(state: state, staleDate: nil),
                                pushType: nil
                            )
                        } else {
                            activity = try Activity.request(attributes: attrs, contentState: state, pushType: nil)
                        }
                        self.activeLiveActivityStorage = activity
                    } catch {}
                }
            }
        }
        #endif
    }

    private func endLiveActivity() {
        #if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            if let current = activeLiveActivityStorage as? Activity<MusicfyLiveActivityAttributes> {
                Task {
                    if #available(iOS 16.2, *) {
                        await current.end(nil, dismissalPolicy: .immediate)
                    } else {
                        await current.end(dismissalPolicy: .immediate)
                    }
                }
            }
            activeLiveActivityStorage = nil
        }
        #endif
    }
}
