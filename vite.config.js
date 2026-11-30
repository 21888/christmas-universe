import { defineConfig } from 'vite'
// 部分静态托管（如 EdgeOne）把 .mjs 当作 application/octet-stream 返回，浏览器会拒绝执行，所以产物统一用 .js
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        assetFileNames: (a) =>
          (a.names?.[0] ?? '').endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
      },
    },
  },
})
