import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  preview: {
    allowedHosts: ['imposepdf.onrender.com', '.onrender.com'],
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
    rolldownOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        guidesIndex: resolve(__dirname, 'guides/index.html'),
        guide8Up: resolve(__dirname, 'guides/8-up-long-edge-duplex-imposition.html'),
        guide2x2And2x3: resolve(__dirname, 'guides/2x2-4up-and-2x3-6up-pdf-grid.html'),
        guide4x4: resolve(__dirname, 'guides/4x4-16up-cheat-sheet-printing.html'),
        guideManualDuplex: resolve(
          __dirname,
          'guides/manual-duplex-single-sided-printer-guide.html'
        ),
        guideAllGrids: resolve(__dirname, 'guides/all-n-up-grid-combinations.html'),
      },
    },
  },
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
});
