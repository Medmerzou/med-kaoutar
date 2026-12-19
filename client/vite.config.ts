import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const target = 'http://localhost:3001';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // accessible depuis le téléphone sur le même Wi-Fi
    fs: { allow: ['..'] },
    proxy: {
      '/api': target,
      '/gallery': target,
      '/socket.io': { target, ws: true },
    },
  },
});
