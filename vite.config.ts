import { defineConfig } from 'vite';

export default defineConfig({
  base: '/shooter-game/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    // Bundles go to dist/static so dist/assets stays purely the game asset library.
    assetsDir: 'static',
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
