import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the dashboard runs on http://localhost:5173 and forwards API calls
// to the Spring Boot backend, so the browser sees one origin and no CORS setup is needed.
// In Docker, nginx does the same forwarding (see nginx.conf).
const backend = process.env.API_TARGET ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': backend,
      '/actuator': backend,
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Libraries change rarely, so they go in their own files and stay cached between releases.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
        },
      },
    },
  },
});
