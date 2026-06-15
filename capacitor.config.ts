import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mike.asteroids',
  appName: 'Asteroids',
  webDir: 'dist',
  ios: {
    // Match the dark space background so there's no white flash on launch.
    backgroundColor: '#000000',
  },
};

export default config;
