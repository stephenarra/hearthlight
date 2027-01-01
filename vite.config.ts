import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { saveRulesCopy } from './scripts/rules-copy.mjs';

export default defineConfig({
  base: './',
  plugins: [react(), {
    // Names the rules this page runs, and keeps a copy of them for `npm run replay`.
    name: 'build-name',
    async transformIndexHtml() {
      const { build } = await saveRulesCopy();
      return [{ tag: 'meta', attrs: { name: 'build', content: build }, injectTo: 'head' as const }];
    },
  }],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three',
              test: /node_modules[\\/]three[\\/]/,
              priority: 20,
            },
            {
              name: 'react-vendor',
              test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'worker/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
