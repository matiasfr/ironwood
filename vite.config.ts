import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  base: './',
  server: { watch: { ignored: ['**/.local/**', '**/test-results/**', '**/playwright-report/**'] } },
  test: { include: ['tests/**/*.test.ts'] },
  build: {
    rolldownOptions: {
      input: mode === 'verification' ? ['index.html', 'tests/visual/fixture.html'] : 'index.html',
      output: {
        codeSplitting: { groups: [
          { name: 'three-core', test: /three\.core\.js/ },
          { name: 'three-webgl', test: /three\.module\.js/ },
          { name: 'validation', test: /node_modules[\\/]zod[\\/]/ },
        ] },
      },
    },
  },
}))
