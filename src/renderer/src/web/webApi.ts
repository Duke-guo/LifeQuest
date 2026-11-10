/**
 * 网页 / PWA 版的 window.api 实现。
 *
 * 桌面版由 preload 通过 contextBridge 注入 window.api（读写磁盘文件）；
 * 网页版没有 Node，这里用 IndexedDB 做一个「虚拟文件系统」，给 window.api
 * 提供同样的接口。于是 services/data.ts 与所有 store、视图都无需改动。
 *
 * 数据全部存浏览器本地（IndexedDB），不联网、不上传，与桌面版同理念。
 */

/* ---------- 极小的 IndexedDB 封装 ---------- */

const DB_NAME = 'lifequest-web'
const STORE = 'files'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function vfsGet(path: string): Promise<string | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(path)
    req.onsuccess = () => resolve((req.result as string | undefined) ?? null)
    req.onerror = () => reject(req.error)
  })
}

async function vfsPut(path: string, content: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(content, path)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function vfsDelete(path: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(path)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** 列出 prefix 目录下的所有 key（含子路径） */
async function vfsKeys(prefix: string): Promise<string[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAllKeys()
    req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(String).filter((k) => k.startsWith(prefix)))
    req.onerror = () => reject(req.error)
  })
}

async function vfsAll(): Promise<Array<[string, string]>> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    const kreq = tx.objectStore(STORE).getAllKeys()
    tx.oncomplete = () => {
      const keys = (kreq.result as IDBValidKey[]).map(String)
      const vals = req.result as string[]
      resolve(keys.map((k, i) => [k, vals[i]]))
    }
    tx.onerror = () => reject(tx.error)
  })
}

/* ---------- JSON key → 虚拟路径（与桌面版 ipc.ts 一致） ---------- */

const JSON_PATHS: Record<string, string> = {
  settings: 'config/settings.json',
  seasons: 'config/seasons.json',
  achievements: 'config/achievements.json',
  tags: 'config/tags.json',
  links: 'config/links.json',
  semester: 'config/semester.json',
  daynotes: 'config/daynotes.json',
  history: 'config/history.json',
  demo: 'config/demo.json',
  tasks: 'tasks/tasks.json',
  plans: 'plans/plans.json'
}

/* ---------- 首启种子：给 settings 与 semester 一份默认值 ---------- */

async function seedDefaults(): Promise<void> {
  if ((await vfsGet('config/settings.json')) !== null) return
  await vfsPut(
    'config/settings.json',
    JSON.stringify({
      schemaVersion: 1,
      dataRoot: 'indexeddb',
      theme: 'light',
      animations: { enabled: true },
      gamification: { enabled: true, level: 'light' },
      ai: { enabled: false, baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat' }
    })
  )
  if ((await vfsGet('config/semester.json')) === null) {
    await vfsPut(
      'config/semester.json',
      JSON.stringify({
        schemaVersion: 1,
        name: '2026 秋季学期',
        start: '2026-09-07',
        teachingEnd: '2026-12-27',
        examStart: '2026-12-28',
        examEnd: '2027-01-10',
        holidays: [
          { id: 'h-1', name: '中秋节', start: '2026-09-25', end: '2026-09-25', noClass: true },
          { id: 'h-2', name: '国庆节', start: '2026-10-01', end: '2026-10-07', noClass: true },
          { id: 'h-3', name: '元旦', start: '2027-01-01', end: '2027-01-01', noClass: true }
        ]
      })
    )
  }
}

/* ---------- 构造 window.api ---------- */

function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    let done = false
    const settle = (f: File | null): void => {
      if (done) return
      done = true
      window.removeEventListener('focus', onFocus)
      resolve(f)
    }
    // 用户取消文件框时，窗口重新获得焦点；借此把挂起的 Promise 收掉
    const onFocus = (): void => {
      setTimeout(() => settle(null), 300)
    }
    input.addEventListener('change', () => settle(input.files?.[0] ?? null))
    window.addEventListener('focus', onFocus)
    input.click()
  })
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

function download(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

function createWebApi(): typeof window.api {
  const api: typeof window.api = {
    ping: () => Promise.resolve('pong'),
    version: () => Promise.resolve('0.1.3-web'),
    checkUpdate: () =>
      Promise.resolve({ ok: true, current: 'web', latest: 'web', hasUpdate: false, url: '', notes: '' }),
    updateState: () => Promise.resolve(null),
    onUpdateChanged: () => undefined,
    openExternal: (url) => {
      window.open(url, '_blank', 'noopener')
      return Promise.resolve(true)
    },
    platform: 'web',

    dataRoot: () => Promise.resolve('indexeddb'),

    readJson: async (key) => {
      const path = JSON_PATHS[key]
      if (!path) return null
      const raw = await vfsGet(path)
      if (raw === null) return null
      try {
        return JSON.parse(raw)
      } catch {
        return null
      }
    },
    writeJson: async (key, data) => {
      const path = JSON_PATHS[key]
      if (!path) return false
      await vfsPut(path, JSON.stringify(data))
      return true
    },

    readMarkdown: async (rel) => (await vfsGet(rel)) ?? '',
    writeMarkdown: async (rel, content) => {
      await vfsPut(rel, content)
      return true
    },
    listFiles: async (dir, ext) => {
      const prefix = `${dir}/`
      const keys = await vfsKeys(prefix)
      return keys
        .map((k) => k.slice(prefix.length))
        .filter((name) => !name.includes('/') && (!ext || name.endsWith(ext)))
    },
    deleteFile: async (rel) => {
      await vfsDelete(rel)
      return true
    },

    saveImage: async (dataUrl) => {
      const m = /^data:image\/(\w+);base64,/.exec(dataUrl)
      const ext = m ? (m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase()) : 'png'
      const filename = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      await vfsPut(`assets/${filename}`, dataUrl)
      return filename
    },
    readImage: async (filename) => (await vfsGet(`assets/${filename}`)) ?? '',
    deleteImage: async (filename) => {
      await vfsDelete(`assets/${filename}`)
      return true
    },

    attachFile: async () => {
      const file = await pickFile()
      if (!file) return { canceled: true }
      const dataUrl = await fileToDataUrl(file)
      const stored = `attach-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      await vfsPut(`assets/${stored}`, dataUrl)
      return { canceled: false, name: file.name, file: stored }
    },
    openAttachment: async (filename) => {
      const dataUrl = await vfsGet(`assets/${filename}`)
      if (!dataUrl) return false
      // 数据 URL 直接在新标签打开/触发下载
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = filename
      a.click()
      return true
    },
    deleteAttachment: async (filename) => {
      await vfsDelete(`assets/${filename}`)
      return true
    },

    aiImageToTasks: () =>
      Promise.resolve({ ok: false, error: '网页版暂不支持 AI 识图（浏览器跨域限制），请在桌面版使用。' }),

    exportData: async () => {
      const all = await vfsAll()
      const files: Record<string, string> = {}
      for (const [k, v] of all) files[k] = v
      const blob = new Blob([JSON.stringify({ schemaVersion: 1, files }, null, 2)], {
        type: 'application/json'
      })
      const stamp = new Date().toISOString().slice(0, 10)
      download(`lifequest-web-backup-${stamp}.json`, blob)
      return { canceled: false, dest: '浏览器下载' }
    },

    win: {
      minimize: () => Promise.resolve(),
      toggleMaximize: () => Promise.resolve(false),
      close: () => Promise.resolve(),
      isMaximized: () => Promise.resolve(false),
      onMaximizedChange: () => undefined
    }
  }
  return api
}

/** 桌面环境已由 preload 注入 window.api，这里只在浏览器/PWA 下安装 */
export function installWebApi(): void {
  const w = window as unknown as { api?: unknown }
  if (w.api) return
  w.api = createWebApi()

  // PWA：注入 manifest + 注册 service worker（离线缓存）
  const link = document.createElement('link')
  link.rel = 'manifest'
  link.href = './manifest.webmanifest'
  document.head.appendChild(link)

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined)
  }

  // 首次打开：补一份默认 settings / semester
  void seedDefaults()
}
