import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // react-dom é usado direto (createPortal na etiqueta). Pré-empacotar na inicialização evita
  // o erro "504 Outdated Optimize Dep" quando o Vite descobre a dependência com o servidor já rodando.
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'react-router-dom', 'lucide-react'] },
})
