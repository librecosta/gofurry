import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const browsers = ['chrome90', 'edge90', 'firefox90', 'safari15.4', 'ios15.4']

export default defineConfig({
  base: '/start/',
  plugins: [react()],
  build: { target: browsers, cssTarget: browsers },
  server: {
    host: '127.0.0.1', port: 17323, strictPort: true,
    // Keep files from sibling applications outside the dev server's public scope.
    fs: { allow: ['.'] },
  },
  preview: { host: '127.0.0.1', port: 17325, strictPort: true },
})
