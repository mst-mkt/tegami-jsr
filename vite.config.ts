import { defineConfig } from 'vite-plus'

export default defineConfig({
  run: {
    tasks: {
      build: 'vp pack',
      dev: { command: 'vp pack --watch', cache: false },
      test: 'vp test',
      check: 'vp check',
      tegami: { command: 'node tegami.ts', cache: false },
    },
  },
  pack: {
    dts: {
      generator: 'tsrs',
    },
    exports: true,
    publint: true,
    deps: {
      onlyBundle: ['jsonc-parser'],
    },
    inputOptions: {
      resolve: {
        mainFields: ['module', 'main'],
      },
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    env: {
      CI: '',
    },
    mockReset: true,
    restoreMocks: true,
    unstubGlobals: true,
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
