import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ isSsrBuild, mode }) => {
  // Vite builds always use the production version of React unless NODE_ENV is set
  // The development version is needed for StrictMode and detailed hydration warnings
  if (mode === 'development') {
    process.env.NODE_ENV = mode
  }

  return {
    root: 'assets',
    plugins: [react()],
    build: {
      outDir: isSsrBuild ? '../dist/server' : '../dist/client',
      emptyOutDir: true
    },
    // Bundle React into the server build using its production version
    // Otherwise the version used would depend on NODE_ENV being set when starting Minetrack
    ssr: {
      noExternal: true
    },
    define: isSsrBuild ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {}
  }
})
