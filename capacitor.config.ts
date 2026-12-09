import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.bakelite.kitchen',
  appName: '甜圈圈',
  webDir: 'dist',
  android: {
    backgroundColor: '#FBF6EE',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false
  }
};

export default config;
