import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        allowedHosts: true as const,
        hmr: false,
        watch: {
          ignored: ['**/docs/**', '**/supabase/**', '**/browser-tests/**', '**/scripts/**', '**/.github/**', '**/*.test.*'],
        },
      },
      optimizeDeps: {
        entries: ['index.html'],
        esbuildOptions: {
          target: 'es2022',
        },
      },
      build: {
        target: 'es2022',
      },
      plugins: [react()],
      resolve: {
        dedupe: ['react', 'react-dom', 'react-router', 'react-router-dom'],
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
