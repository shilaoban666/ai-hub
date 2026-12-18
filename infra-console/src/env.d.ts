/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string
  readonly VITE_API_BASE: string
  /** 强制数据模式：demo / live（不设则由后端「系统设置」决定；旧的 hybrid 按 live 处理） */
  readonly VITE_DATA_MODE: string
  /** 旧开关：true 等同 VITE_DATA_MODE=demo */
  readonly VITE_USE_MOCK: string
  readonly VITE_ROUTER_HISTORY: 'history' | 'hash'
  readonly VITE_DD_REDIRECT_URI: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, any>
  export default component
}

interface Window {
  DTFrameLogin?: (...args: any[]) => void
  dd?: any
}
