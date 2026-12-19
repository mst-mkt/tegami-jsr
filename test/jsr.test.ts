import { mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tegami } from 'tegami'
import { describe, expect, test } from 'vite-plus/test'
import { findConfigFile } from '../src/config.ts'
import { jsr } from '../src/index.ts'
import { readJsrPackage } from '../src/package.ts'
import { discoverJsrPackages } from '../src/workspace.ts'

const readTestPackage = async (dir: string) => {
  const pkg = await readJsrPackage(dir)
  if (pkg === undefined) throw new Error('test package not found')
  return pkg
}

describe('findConfigFile', () => {
  test.each([
    [['deno.json', 'deno.jsonc', 'jsr.json', 'jsr.jsonc'], 'deno.json'],
    [['deno.jsonc', 'jsr.json', 'jsr.jsonc'], 'deno.jsonc'],
    [['jsr.json', 'jsr.jsonc'], 'jsr.json'],
    [['jsr.jsonc'], 'jsr.jsonc'],
  ])('follows the JSR CLI order: %j uses %s', async (files, expected) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await Promise.all(files.map((file) => writeFile(join(dir.path, file), '{}')))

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

describe('readJsrPackage', () => {
  test('identifies the package as jsr:<name>', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(
      join(dir.path, 'jsr.json'),
      '{ "name": "@test/pkg", "version": "1.0.0", "exports": "./mod.ts" }',
    )

    const pkg = await readTestPackage(dir.path)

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
    const text = `{
      // test comment
      "name": "@test/pkg",
      "version": "1.0.0", // test comment
      "exports": "./mod.ts",
    }
    `
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'deno.jsonc'), text)
    const pkg = await readTestPackage(dir.path)

    pkg.setVersion('2.0.0')
    await pkg.write()

    expect(await readFile(join(dir.path, 'deno.jsonc'), 'utf8')).toBe(
      text.replace('1.0.0', '2.0.0'),
    )
  })

  test('adds a missing version right after name with the same indentation', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(
      join(dir.path, 'jsr.json'),
      '{\n\t"name": "@test/pkg",\n\t"exports": "./mod.ts"\n}\n',
    )
    const pkg = await readTestPackage(dir.path)

    pkg.setVersion('1.0.0')
    await pkg.write()

    expect(await readFile(join(dir.path, 'jsr.json'), 'utf8')).toBe(
      '{\n\t"name": "@test/pkg",\n\t"version": "1.0.0",\n\t"exports": "./mod.ts"\n}\n',
    )
  })
})

describe('discoverJsrPackages', () => {
  const member = '{ "name": "@test/member", "exports": "./mod.ts" }'

  test.each([
    ['deno.json "workspace"', 'deno.json', '{ "workspace": ["packages/*"] }'],
    [
      'deno.json "workspace.members"',
      'deno.json',
      '{ "workspace": { "members": ["packages/*"] } }',
    ],
    ['package.json "workspaces"', 'package.json', '{ "workspaces": ["packages/*"] }'],
    [
      'package.json "workspaces.packages"',
      'package.json',
      '{ "workspaces": { "packages": ["packages/*"] } }',
    ],
    ['pnpm-workspace.yaml "packages"', 'pnpm-workspace.yaml', 'packages:\n  - packages/*\n'],
  ])('finds members listed in %s', async (_, fileName, content) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, fileName), content)
    await mkdir(join(dir.path, 'packages/member'), { recursive: true })
    await writeFile(join(dir.path, 'packages/member/jsr.json'), member)

    const packages = await discoverJsrPackages(dir.path)

    expect(packages.map((pkg) => pkg.id)).toEqual(['jsr:@test/member'])
  })

  test('includes the root when it is a package itself', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(
      join(dir.path, 'deno.json'),
      '{ "name": "@test/root", "exports": "./mod.ts", "workspace": ["packages/*"] }',
    )
    await mkdir(join(dir.path, 'packages/member'), { recursive: true })
    await writeFile(join(dir.path, 'packages/member/jsr.json'), member)

    const packages = await discoverJsrPackages(dir.path)

    expect(packages.map((pkg) => pkg.id).toSorted()).toEqual(['jsr:@test/member', 'jsr:@test/root'])
  })

  test('treats a listed directory as one member, not its subdirectories', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/member"] }')
    await mkdir(join(dir.path, 'packages/member/examples'), { recursive: true })
    await writeFile(join(dir.path, 'packages/member/jsr.json'), member)
    await writeFile(
      join(dir.path, 'packages/member/examples/deno.json'),
      '{ "name": "@test/example", "exports": "./mod.ts" }',
    )

    const packages = await discoverJsrPackages(dir.path)

    expect(packages.map((pkg) => pkg.id)).toEqual(['jsr:@test/member'])
  })

  test('skips dependencies in node_modules even with a recursive pattern', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'package.json'), '{ "workspaces": ["packages/**"] }')
    await mkdir(join(dir.path, 'packages/member/node_modules/@test/dependency'), {
      recursive: true,
    })
    await writeFile(join(dir.path, 'packages/member/jsr.json'), member)
    await writeFile(
      join(dir.path, 'packages/member/node_modules/@test/dependency/jsr.json'),
      '{ "name": "@test/dependency", "exports": "./mod.ts" }',
    )

    const packages = await discoverJsrPackages(dir.path)

    expect(packages.map((pkg) => pkg.id)).toEqual(['jsr:@test/member'])
  })
})

describe('jsr', () => {
  test('bumps only the packages listed in a changelog', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const changed = '{ "name": "@test/changed", "version": "1.0.0", "exports": "./mod.ts" }'
    const unchanged = '{ "name": "@test/unchanged", "version": "1.0.0", "exports": "./mod.ts" }'
    const changedPath = join(dir.path, 'packages/changed/jsr.json')
    const unchangedPath = join(dir.path, 'packages/unchanged/jsr.json')
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await mkdir(join(dir.path, 'packages/changed'), { recursive: true })
    await mkdir(join(dir.path, 'packages/unchanged'), { recursive: true })
    await mkdir(join(dir.path, '.tegami'))
    await writeFile(changedPath, changed)
    await writeFile(unchangedPath, unchanged)
    await writeFile(
      join(dir.path, '.tegami/test.md'),
      '---\npackages:\n  "@test/changed": minor\n---\n\n## Test change\n',
    )

    const draft = await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()
    await draft.apply()

    const changedWritten = await readFile(changedPath, 'utf8')
    const unchangedWritten = await readFile(unchangedPath, 'utf8')
    expect(changedWritten).toBe(changed.replace('1.0.0', '1.1.0'))
    expect(unchangedWritten).toBe(unchanged)
  })
})
