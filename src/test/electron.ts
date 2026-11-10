import { vi } from 'vitest'

// A test must never fall back to the application's real data directory.
const forbidden = (): never => { throw new Error('Test attempted to use the default data root') }
export const app = { isPackaged: false, getPath: forbidden, getAppPath: forbidden, getVersion: () => '0.1.3' }
export const handlers = new Map<string, (...args: any[]) => any>()
export const ipcMain = { handle: (name: string, fn: (...args: any[]) => any) => handlers.set(name, fn) }
export const dialog = { showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] as string[] })) }
export const shell = { openPath: vi.fn(async (_path: string) => ''), openExternal: vi.fn(async () => {}) }
export const BrowserWindow = { getAllWindows: () => [] }
