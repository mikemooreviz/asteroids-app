import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works under a Capacitor WebView root as well
  // as a local preview / static host.
  base: './',
  preview: {
    port: 4173,
    allowedHosts: true,
  },
});
