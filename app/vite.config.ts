import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const localA = path.resolve(__dirname, 'src/generated/deploy.local.json')
const localB = path.resolve(__dirname, 'src/generated/deploy.json')
const prod = path.resolve(__dirname, 'src/prod/deploy.json')
const demo = path.resolve(__dirname, 'src/demo/deploy.json')
const generated = fs.existsSync(localA) ? localA : fs.existsSync(localB) ? localB : ''
const useDemo = process.env.VITE_DEMO !== '0'
// Production builds must use the committed mainnet file, not a leftover local/fork deploy.json.
const deployFile = useDemo ? demo : fs.existsSync(prod) ? prod : generated || demo

export default defineConfig({
  base: './',
  plugins: [react()],
  define: { 'import.meta.env.VITE_DEMO': JSON.stringify(useDemo ? '1' : '0') },
  resolve: {
    alias: [
      { find: '@/demo/deploy.json', replacement: deployFile },
      { find: '@', replacement: path.resolve(__dirname, './src') },
    ],
  },
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
})
