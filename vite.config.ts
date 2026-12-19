import { defineConfig } from 'vite-plus'

export default defineConfig({
  run: {
    tasks: {
      build: 'vp pack',
      dev: { command: 'vp pack --watch', cache: false },
      test: 'vp test',
      check: 'vp check',
    },
  },
  pack: {
    dts: {
      generator: 'tsrs',
    },
    exports: true,
    publint: true,
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    semi: false,
    singleQuote: true,
    trailingComma: 'all',
  },
})
