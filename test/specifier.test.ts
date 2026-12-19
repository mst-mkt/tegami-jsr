import { assert, describe, expect, test } from 'vite-plus/test'
import { formatJsrSpecifier, parseJsrSpecifier } from '../src/specifier.ts'

describe('parseJsrSpecifier', () => {
  test.each([
    ['jsr:@test/pkg', { prefix: 'jsr:', name: '@test/pkg', range: undefined, subpath: '' }],
    ['jsr:@test/pkg@^1.0.0', { prefix: 'jsr:', name: '@test/pkg', range: '^1.0.0', subpath: '' }],
    [
      'jsr:/@test/pkg@1/mod.ts',
      { prefix: 'jsr:/', name: '@test/pkg', range: '1', subpath: '/mod.ts' },
    ],
    ['npm:@test/pkg@^1.0.0', undefined],
  ])('reads %s', (specifier, expected) => {
    const parsed = parseJsrSpecifier(specifier)

    expect(parsed).toEqual(expected)
  })
})

describe('formatJsrSpecifier', () => {
  test.each([
    'jsr:@test/pkg',
    'jsr:@test/pkg@^1.0.0',
    'jsr:/@test/pkg@1/mod.ts',
    'jsr:/@test/pkg@^1/',
  ])('writes %s back unchanged', (specifier) => {
    const parsed = parseJsrSpecifier(specifier)
    assert(parsed !== undefined)

    const formatted = formatJsrSpecifier(parsed)

    expect(formatted).toBe(specifier)
  })
})
