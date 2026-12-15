import { defineConfig } from 'vitest/config'

// Testes completos: exigem o banco de testes (marcado como lojax:testes-descartavel).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Os testes de integração compartilham o banco de testes: um arquivo por vez.
    fileParallelism: false,
    globalSetup: ['tests/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
