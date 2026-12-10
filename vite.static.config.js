import { copyFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'static',
  publicDir: '../public',
  build: { outDir: '../dist/public', emptyOutDir: true },
  plugins: [{
    name: 'preserve-archive-scripts',
    writeBundle() {
      for (const script of ['theme.js', 'photo.js', 'app.js']) {
        copyFileSync('static/' + script, 'dist/public/' + script);
      }
    }
  }]
});
