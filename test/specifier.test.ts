import { describe, expect, test } from 'vite-plus/test'
import { jsrPackageName } from '../src/specifier.ts'

describe('jsrPackageName', () => {
  test.each([
    ['jsr:@test/pkg', '@test/pkg'],
    ['jsr:@test/pkg@^1.0.0', '@test/pkg'],
    ['jsr:/@test/pkg@1/mod.ts', '@test/pkg'],
    ['npm:@test/pkg@^1.0.0', undefined],
  ])('reads %s as %s', (specifier, expected) => {
    const name = jsrPackageName(specifier)

    expect(name).toBe(expected)
  })
})
