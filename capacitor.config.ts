import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'mil.tni.au.diskomlek.arruler',
  appName: 'DISKOMLEK-AR RULER',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#00000000',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
