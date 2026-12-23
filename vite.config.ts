import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import pkg from './package.json';

/** Что странице разрешено загружать. Только в сборке: режиму разработки нужны встроенные скрипты Vite. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https: http://localhost:*",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'munin-csp',
      apply: 'build',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
      ],
    },
  ],
  server: { port: 3000 },
  // Приложение читается с диска, а не по сети: один файл на 600 КБ открывается мгновенно
  build: { chunkSizeWarningLimit: 800 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
