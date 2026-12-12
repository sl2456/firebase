import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        student: resolve(import.meta.dirname, 'student.html'),
        teacherMonitor: resolve(import.meta.dirname, 'teacherMonitor.html'),
        demo: resolve(import.meta.dirname, 'demo.html'),
      },
    },
  },
})
