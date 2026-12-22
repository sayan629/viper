import { env } from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: env.VIPER_PAGES === 'true' ? '/viper/' : '/',
  plugins: [react()],
});
