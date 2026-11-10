import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

// 网页版构建：把 src/renderer 当作一个普通 Vite 应用打包成静态站点（PWA）。
// 与 electron-vite 的 renderer 构建互不影响；产物在 web-dist/。
export default defineConfig({
  root: 'src/renderer',
  base: './',
  publicDir: 'public',
  resolve: {
    alias: {
      '@': resolve('src/renderer/src')
    }
  },
  plugins: [vue()],
  build: {
    outDir: resolve('web-dist'),
    emptyOutDir: true
  }
})
