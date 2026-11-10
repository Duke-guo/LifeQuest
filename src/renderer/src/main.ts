import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './assets/main.css'
import { installWebApi } from './web/webApi'

// 浏览器 / PWA 下没有 preload 注入的 window.api，这里装一个 IndexedDB 版；
// Electron 里 window.api 已存在，这一步会自动跳过。
installWebApi()

const app = createApp(App)
app.use(createPinia())
app.mount('#app')
