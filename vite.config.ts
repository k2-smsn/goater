import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// THE CONTENT POLICY
// The finished page only loads its own files, so no foreign script can run in it and it cannot send anything elsewhere. The
// small pictures in the page and its styles are written out as `data:` addresses. The dev server puts scripts and styles
// straight into the page, so only the build gets the policy.
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
};

export default defineConfig({
  base: './',
  plugins: [contentPolicy],
  // Sounds always stay files of their own, because the policy does not let the game load one from a `data:` address.
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  // Some tests play dozens of whole nights, which takes a while when the computer is busy.
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30_000 },
});
