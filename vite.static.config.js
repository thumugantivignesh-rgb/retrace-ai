import { cpSync } from 'node:fs';
import { defineConfig } from 'vite';

// The original classic scripts share globals and resolve archive photos by filename.
export default defineConfig({
  build: { outDir: 'dist/public' },
  plugins: [{
    name: 'preserve-archive-files',
    writeBundle() {
      for (const file of ['theme.js', 'photo.js', 'app.js', 'assets']) {
        cpSync(file, 'dist/public/' + file, { recursive: true });
      }
    }
  }]
});
