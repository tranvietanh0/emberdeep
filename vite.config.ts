import { defineConfig } from 'vite';

// Relative base: the build can be hosted from any folder or sub-path.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
