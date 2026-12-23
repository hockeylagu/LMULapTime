import { Agent } from 'node:http';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss(), react()],
  // Workers build on their own: their timing share is the same advisory as the app build's (below).
  worker: { format: 'es', rolldownOptions: { checks: { bundlerTimings: false } } },
  build: {
    chunkSizeWarningLimit: 1200,
    // Skips gzipping the 21 MB ONNX WASM and worker bundles just to print a terminal column.
    reportCompressedSize: false,
    rolldownOptions: {
      // Tailwind's transform dominates a short build; its timing share is
      // an informational advisory, not a correctness failure. Profile build time separately.
      checks: { bundlerTimings: false },
      output: {
        // Groups rather than manualChunks: manualChunks let react and react-dom's entry files land in the lucide and
        // recharts chunks, which made every page preload recharts.
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /node_modules[/](react|react-dom|scheduler)[/]/, priority: 30 },
            { name: 'recharts', test: /node_modules[/]recharts[/]/, priority: 20 },
            { name: 'lucide', test: /node_modules[/]lucide-react[/]/, priority: 10 },
            { name: 'three', test: /node_modules[/]three[/]/, priority: 10 },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    entries: ['index.html'],
  },
  // LMU_UI_PORT / LMU_API_PORT let a second checkout (a worktree) run beside the main one.
  server: {
    port: Number(process.env.LMU_UI_PORT) || 5173,
    // launch.bat: the browser opens once the page can load.
    open: process.env.LMU_OPEN_BROWSER === '1',
    warmup: {
      clientFiles: ['./src/main.tsx', './src/components/dashboard/Dashboard.tsx'],
    },
    watch: {
      // DuckDB recordings, temporary databases, test artifacts, docs, tools, and backend directories
      ignored: [
        '**/.tmp/**',
        '**/.cache/**',
        '**/assets/**',
        '**/backups/**',
        '**/coverage/**',
        '**/dist/**',
        '**/docs/**',
        '**/public/voice/**',
        '**/server/**',
        '**/test/**',
        '**/tools/**',
        '**/.impeccable/**',
        '**/*.db*',
        '**/*.duckdb*',
      ],
    },
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.LMU_API_PORT || 3001}`,
        changeOrigin: true,
        // A 3D replay's first view makes ~750 package requests: reuse connections to the API (which listens on 127.0.0.1 only)
        // instead of opening one per request.
        agent: new Agent({keepAlive: true}),
      },
    },
  },
});
