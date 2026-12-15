import { defineConfig } from 'vitest/config'

// Testes que não usam banco.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
})
