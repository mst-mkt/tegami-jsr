import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vite-plus/test'
import { findConfigFile } from '../src/config.ts'

describe('findConfigFile', () => {
  test.each([
    [['deno.json', 'deno.jsonc', 'jsr.json', 'jsr.jsonc'], 'deno.json'],
    [['deno.jsonc', 'jsr.json', 'jsr.jsonc'], 'deno.jsonc'],
    [['jsr.json', 'jsr.jsonc'], 'jsr.json'],
    [['jsr.jsonc'], 'jsr.jsonc'],
  ])('follows the JSR CLI order: %j uses %s', async (files, expected) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    for (const file of files) {
      await writeFile(join(dir.path, file), '{}')
    }

    const found = await findConfigFile(dir.path)

    expect(found?.path).toBe(join(dir.path, expected))
  })

  test('skips a config name that is not a readable file', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await mkdir(join(dir.path, 'deno.json'))
    await writeFile(join(dir.path, 'jsr.json'), '{}')

    const found = await findConfigFile(dir.path)

    expect(found?.path).toBe(join(dir.path, 'jsr.json'))
  })

  test('fails instead of falling back when the first config is broken', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'deno.json'), '{')
    await writeFile(join(dir.path, 'jsr.json'), '{}')

    const result = findConfigFile(dir.path)

    await expect(result).rejects.toThrow(/Failed to parse/)
  })

  test('accepts comments and trailing commas in .json files', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(
      join(dir.path, 'jsr.json'),
      '{ // test comment\n "name": "@test/pkg", "version": "1.0.0", }',
    )

    const found = await findConfigFile(dir.path)

    expect(found?.data.name).toBe('@test/pkg')
  })

  test.each(['name', 'version'])('rejects a non-string %s', async (key) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'jsr.json'), JSON.stringify({ [key]: 1 }))

    const result = findConfigFile(dir.path)

    await expect(result).rejects.toThrow(`Invalid "${key}"`)
  })
})
