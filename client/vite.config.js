import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: { environment: 'jsdom', include: ['tests/**/*.test.jsx'], setupFiles: ['tests/setup.js'] },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://localhost:5050' },
  },
});
