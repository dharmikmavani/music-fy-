import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.musicfy.cloud',
  appName: 'Music-fy',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#000000',
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#000000',
  },
  server: {
    androidScheme: 'https',
  },
}

export default config
