import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import cesium from 'vite-plugin-cesium';

// Minimal Vite configuration using React and vite-plugin-cesium.
// vite-plugin-cesium automatically handles Cesium's static assets,
// Web Workers, and CESIUM_BASE_URL configuration.
export default defineConfig({
  plugins: [react(), cesium()],
});
