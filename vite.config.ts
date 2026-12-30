import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const matchIdProxy = {
  '/api/matchid': {
    target: 'https://deces.matchid.io',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/matchid/, '/deces/api/v1'),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: matchIdProxy,
  },
  preview: {
    proxy: matchIdProxy,
  },
});
