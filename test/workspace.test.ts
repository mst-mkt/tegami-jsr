import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vite-plus/test'
import { discoverJsrPackages } from '../src/workspace.ts'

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

    const ids = packages.map((pkg) => pkg.id)
    expect(ids).toEqual(['jsr:@test/member'])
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

    const ids = packages.map((pkg) => pkg.id)
    expect(ids.toSorted()).toEqual(['jsr:@test/member', 'jsr:@test/root'])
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

    const ids = packages.map((pkg) => pkg.id)
    expect(ids).toEqual(['jsr:@test/member'])
  })

  test('skips dependencies in node_modules even with a recursive pattern', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'package.json'), '{ "workspaces": ["packages/**"] }')
    const dependencyDir = join(dir.path, 'packages/member/node_modules/@test/dependency')
    await mkdir(dependencyDir, { recursive: true })
    await writeFile(join(dir.path, 'packages/member/jsr.json'), member)
    await writeFile(
      join(dependencyDir, 'jsr.json'),
      '{ "name": "@test/dependency", "exports": "./mod.ts" }',
    )

    const packages = await discoverJsrPackages(dir.path)

    const ids = packages.map((pkg) => pkg.id)
    expect(ids).toEqual(['jsr:@test/member'])
  })
})
