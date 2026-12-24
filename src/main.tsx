import { Capacitor } from '@capacitor/core';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { logger } from './utils/logger';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    if (Capacitor.isNativePlatform()) {
      void navigator.serviceWorker.getRegistration('/').then(reg => {
        if (reg?.active?.scriptURL === location.origin + '/sw.js') return reg.unregister();
      }).catch(() => {});
      return;
    }
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then(() => logger.info('PWA', 'Service Worker 离线缓存注册成功'))
      .catch((err) => logger.warn('PWA', 'Service Worker 注册失败', String(err)));
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
