import { defineConfig } from 'vite';

/** Bundle único en IIFE: se include con un solo <script> y sin ficheros CSS aparte. */
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    target: 'es2020',
    minify: 'esbuild',
    lib: {
      entry: 'src/index.ts',
      name: 'NexoInboxWidget',
      formats: ['iife'],
      fileName: () => 'widget.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
