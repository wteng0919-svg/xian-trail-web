import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      // 前端请求 /api/** → Vite 转发到 8000，浏览器认为同源，压根不触发 CORS
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true
      }
    },
    watch: {
      // 本地调试浏览器时可能把临时 profile 放进项目目录，避免 Vite 去监听这些锁文件。
      // 后两项用于忽略某些编辑器/工具写入时产生的临时目录。
      ignored: ['**/.chrome-*/**', '**/.*.tmpdir/**', '**/*.tmp']
    }
  }
})
