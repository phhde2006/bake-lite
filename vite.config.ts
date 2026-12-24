import { createHash } from 'node:crypto';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => ({
  // 内测构建既不读取根目录的本机配置，也不携带进程中的服务密钥。
  envDir: mode === 'preview' ? '.preview-no-env' : undefined,
  define: mode === 'preview' ? Object.fromEntries([
    'ZHIPU_KEY', 'IMAGE_KEY', 'IMAGE_BASE_URL', 'IMAGE_MODEL'
  ].map(name => ['import.meta.env.VITE_BAKELITE_' + name, JSON.stringify('')])) : {},
  plugins: [react(), tailwindcss(), {
    name: 'bake-offline-manifest',
    apply: 'build',
    async writeBundle(options, bundle) {
      const dir = resolve(options.dir ?? 'dist');
      // Web 构建和 Capacitor 包均附上与仓库一致的完整许可。
      await copyFile('LICENSE', resolve(dir, 'LICENSE.txt'));
      const paths = Object.keys(bundle).filter(f => /\.(js|css|woff2?)$/.test(f)).sort().map(f => '/' + f);
      const html = await readFile(resolve(dir, 'index.html'));
      const sw = await readFile('public/sw.js', 'utf8');
      const version = createHash('sha256').update(html).update(sw).update(JSON.stringify(paths)).digest('hex').slice(0, 16);
      await writeFile(resolve(dir, 'sw.js'), sw.replace('__BUILD__', version)
        .replace('/* __ASSETS__ */', paths.map(p => JSON.stringify(p)).join(', ')));
    }
  }],
  build: {
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('recipes_500.json')) return 'recipes-library';
          if (id.includes('node_modules')) return 'vendor';
        }
      }
    }
  },
  server: {
    port: 5173,
    host: true
  }
}));
