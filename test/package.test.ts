import { mkdtempDisposable, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, describe, expect, test } from 'vite-plus/test'
import { readJsrPackage } from '../src/package.ts'

describe('readJsrPackage', () => {
  test('reads the id and version of the package', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(
      join(dir.path, 'jsr.json'),
      '{ "name": "@test/pkg", "version": "1.0.0", "exports": "./mod.ts" }',
    )

    const pkg = await readJsrPackage(dir.path)

    assert(pkg !== undefined)
    expect(pkg.id).toBe('jsr:@test/pkg')
    expect(pkg.version).toBe('1.0.0')
  })

  test.each([
    ['no config', undefined],
    ['a config without exports', '{ "name": "@test/pkg" }'],
    ['a config without name', '{ "exports": "./mod.ts" }'],
  ])('ignores a directory with %s', async (_, config) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    if (config !== undefined) await writeFile(join(dir.path, 'deno.json'), config)

    const pkg = await readJsrPackage(dir.path)

    expect(pkg).toBeUndefined()
  })
})

describe('JsrPackage#setVersion', () => {
  test('updates only the version, keeping comments and formatting', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const text = `{
      // test comment
      "name": "@test/pkg",
      "version": "1.0.0", // test comment
      "exports": "./mod.ts",
    }
    `
    const configPath = join(dir.path, 'deno.jsonc')
    await writeFile(configPath, text)
    const pkg = await readJsrPackage(dir.path)
    assert(pkg !== undefined)

    pkg.setVersion('2.0.0')
    await pkg.write()

    const written = await readFile(configPath, 'utf8')
    expect(written).toBe(text.replace('1.0.0', '2.0.0'))
  })

  test('adds a missing version right after name with the same indentation', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const configPath = join(dir.path, 'jsr.json')
    await writeFile(configPath, '{\n\t"name": "@test/pkg",\n\t"exports": "./mod.ts"\n}\n')
    const pkg = await readJsrPackage(dir.path)
    assert(pkg !== undefined)

    pkg.setVersion('1.0.0')
    await pkg.write()

    const written = await readFile(configPath, 'utf8')
    expect(written).toBe(
      '{\n\t"name": "@test/pkg",\n\t"version": "1.0.0",\n\t"exports": "./mod.ts"\n}\n',
    )
  })
})

describe('JsrPackage#dependencies', () => {
  test('excludes the package itself', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const config = {
      name: '@test/pkg',
      version: '1.0.0',
      exports: './mod.ts',
      imports: {
        '@test/pkg': 'jsr:@test/pkg@^1.0.0',
        '@test/dependency': 'jsr:@test/dependency@^1.0.0',
      },
    }
    await writeFile(join(dir.path, 'jsr.json'), JSON.stringify(config))
    const pkg = await readJsrPackage(dir.path)
    assert(pkg !== undefined)

    const dependencies = pkg.dependencies

    expect(dependencies).toEqual(['@test/dependency'])
  })
})
