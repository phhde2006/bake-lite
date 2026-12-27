import { createHash } from 'node:crypto';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode, command }) => {
  // 所有客户端均不加载本机环境变量。正式打包时额外拦截旧版配置，防止继续依赖已公开的密钥。
  const productionBuild = command === 'build' && mode !== 'preview';
  if (productionBuild) {
    const env = loadEnv(mode, process.cwd(), 'VITE_BAKELITE_');
    if (['VITE_BAKELITE_ZHIPU_KEY', 'VITE_BAKELITE_IMAGE_KEY'].some(key => env[key]?.trim())) {
      throw new Error('已阻止正式构建：检测到旧版默认密钥，请在无密钥的工作副本中构建。');
    }
  }
  return {
    envDir: false,
    envPrefix: 'BAKELITE_PUBLIC_',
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
        // Android 正式打包要核对同步后的脚本，旧版 dist 或混合资源不得复用。
        if (productionBuild) {
          const hashes: Record<string, string> = {};
          for (const file of [...Object.keys(bundle).filter(f => /\.(m?js|html)$/.test(f)), 'sw.js']) {
            hashes[file] = createHash('sha256').update(await readFile(resolve(dir, file))).digest('hex');
          }
          await writeFile(resolve(dir, 'public-build.json'), JSON.stringify({ policy: 1, hashes }));
        }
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
  };
});
