import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ isSsrBuild }) => ({
  root: 'assets',
  plugins: [react()],
  build: {
    emptyOutDir: true
  },
  // Bundle React into the server build using its production version
  // Otherwise the version used would depend on NODE_ENV being set when starting Minetrack
  ssr: {
    noExternal: true
  },
  define: isSsrBuild ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {}
}))
