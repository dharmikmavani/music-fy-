import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.1, *)
struct MusicfyDynamicIslandWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MusicfyLiveActivityAttributes.self) { context in
            // Lock Screen Live Activity Banner
            HStack(spacing: 12) {
                ZStack {
                    RoundedRectangle(cornerRadius: 10)
                        .fill(Color(red: 0.98, green: 0.18, blue: 0.28))
                    Image(systemName: "music.note")
                        .foregroundColor(.white)
                        .font(.system(size: 18, weight: .bold))
                }
                .frame(width: 44, height: 44)

                VStack(alignment: .leading, spacing: 2) {
                    Text(context.state.title)
                        .font(.subheadline.bold())
                        .foregroundColor(.white)
                        .lineLimit(1)
                    Text(context.state.artist)
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.65))
                        .lineLimit(1)
                }

                Spacer()

                Image(systemName: context.state.isPlaying ? "waveform" : "pause.fill")
                    .foregroundColor(Color(red: 0.98, green: 0.18, blue: 0.28))
                    .font(.system(size: 18, weight: .semibold))
            }
            .padding(14)
            .activityBackgroundTint(Color.black.opacity(0.92))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    RoundedRectangle(cornerRadius: 10)
                        .fill(Color(red: 0.98, green: 0.18, blue: 0.28))
                        .frame(width: 44, height: 44)
                        .overlay(Image(systemName: "music.note").foregroundColor(.white))
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.state.title)
                            .font(.headline)
                            .lineLimit(1)
                        Text(context.state.artist)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Image(systemName: context.state.isPlaying ? "waveform" : "pause.fill")
                        .foregroundColor(Color(red: 0.98, green: 0.18, blue: 0.28))
                }
                DynamicIslandExpandedRegion(.bottom) {
                    ProgressView(value: context.state.progress)
                        .tint(Color(red: 0.98, green: 0.18, blue: 0.28))
                }
            } compactLeading: {
                Image(systemName: "music.note")
                    .foregroundColor(Color(red: 0.98, green: 0.18, blue: 0.28))
            } compactTrailing: {
                Image(systemName: context.state.isPlaying ? "waveform" : "pause.fill")
                    .foregroundColor(Color(red: 0.98, green: 0.18, blue: 0.28))
            } minimal: {
                Image(systemName: "waveform")
                    .foregroundColor(Color(red: 0.98, green: 0.18, blue: 0.28))
            }
        }
    }
}
#endif
