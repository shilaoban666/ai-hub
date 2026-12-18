/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv, type PluginOption } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { AntDesignVueResolver } from 'unplugin-vue-components/resolvers'
import { compression } from 'vite-plugin-compression2'
import { visualizer } from 'rollup-plugin-visualizer'

export default defineConfig(({ mode }) => {
  // preview 模式：纯静态演示包（Mock + hash 路由 + 相对路径），可直接双击或任意静态服务器托管
  if (mode === 'preview') {
    process.env.VITE_USE_MOCK ??= 'true'
    process.env.VITE_ROUTER_HISTORY ??= 'hash'
    process.env.VITE_PUBLIC_BASE ??= './'
  }
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env } as Record<string, string>
  const plugins: PluginOption[] = [
    vue(),
    // AntDV 组件按需自动引入（样式为 CSS-in-JS，无需额外引入）
    Components({
      dts: 'src/types/components.d.ts',
      dirs: [],
      resolvers: [AntDesignVueResolver({ importStyle: false, resolveIcons: false })],
    }),
  ]
  if (mode === 'production') {
    plugins.push(
      compression({ algorithm: 'gzip', exclude: [/\.(br|gz)$/] }),
      compression({ algorithm: 'brotliCompress', exclude: [/\.(br|gz)$/] }),
    )
  }
  if (mode === 'analyze') {
    plugins.push(visualizer({ filename: 'dist/stats.html', gzipSize: true, brotliSize: true }) as PluginOption)
  }

  return {
    // preview 模式产物用相对路径，便于静态托管
    base: env.VITE_PUBLIC_BASE || '/',
    plugins,
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    css: {
      preprocessorOptions: { less: { javascriptEnabled: true } },
    },
    server: {
      port: Number(env.VITE_PORT) || 5174,
      host: true,
      // 开发时默认把 /api 代理到 ai-hub 统一后端 (127.0.0.1:15174)
      proxy: env.VITE_API_PROXY === 'off'
        ? undefined
        : { '/api': { target: env.VITE_API_PROXY || 'http://127.0.0.1:15174', changeOrigin: true } },
    },
    build: {
      outDir: mode === 'preview' ? 'dist-preview' : 'dist',
      target: 'es2020',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          // 只把稳定的大库单独成块；AntDV 交给 Rollup 按页面实际用到的组件自动拆分，避免登录页加载整个组件库
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined
            if (/[\\/]node_modules[\\/](echarts|zrender|vue-echarts)[\\/]/.test(id)) return 'echarts'
            if (/[\\/]node_modules[\\/](@vue|vue|vue-router|pinia|vue-i18n|@intlify)[\\/]/.test(id)) return 'vue'
            return undefined
          },
        },
      },
    },
    test: {
      environment: 'happy-dom',
      include: ['tests/unit/**/*.spec.ts'],
    },
  }
})
