import { mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type BumpType, tegami } from 'tegami'
import { createCli } from 'tegami/cli'
import { x } from 'tinyexec'
import { assert, beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import { jsr } from '../src/index.ts'

vi.mock('tinyexec', () => ({
  x: vi.fn(async () => ({ exitCode: 0, stdout: '', stderr: '' })),
}))

const exec = vi.mocked(x)

describe('versioning', () => {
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

  test('bumps the packages that import a bumped package', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const dependency = { name: '@test/dependency', version: '1.0.0', exports: './mod.ts' }
    const dependent = {
      name: '@test/dependent',
      version: '1.0.0',
      exports: './mod.ts',
      imports: { '@test/dependency': 'jsr:@test/dependency@^1.0.0' },
    }
    const dependentPath = join(dir.path, 'packages/dependent/jsr.json')
    await mkdir(join(dir.path, 'packages/dependency'), { recursive: true })
    await mkdir(join(dir.path, 'packages/dependent'), { recursive: true })
    await mkdir(join(dir.path, '.tegami'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writeFile(join(dir.path, 'packages/dependency/jsr.json'), JSON.stringify(dependency))
    await writeFile(dependentPath, JSON.stringify(dependent))
    await writeFile(
      join(dir.path, '.tegami/test.md'),
      '---\npackages:\n  "@test/dependency": minor\n---\n\n## Test change\n',
    )

    const draft = await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()
    await draft.apply()

    const written = await readFile(dependentPath, 'utf8')
    expect(written).toBe(JSON.stringify({ ...dependent, version: '1.0.1' }))
  })

  test.each<[string, BumpType | false]>([
    ['1.1.0', 'minor'],
    ['1.0.0', false],
  ])('sets the importing package to %s when bumpDep returns %s', async (expected, type) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const dependency = { name: '@test/dependency', version: '1.0.0', exports: './mod.ts' }
    const dependent = {
      name: '@test/dependent',
      version: '1.0.0',
      exports: './mod.ts',
      imports: { '@test/dependency': 'jsr:@test/dependency@^1.0.0' },
    }
    const dependentPath = join(dir.path, 'packages/dependent/jsr.json')
    await mkdir(join(dir.path, 'packages/dependency'), { recursive: true })
    await mkdir(join(dir.path, 'packages/dependent'), { recursive: true })
    await mkdir(join(dir.path, '.tegami'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writeFile(join(dir.path, 'packages/dependency/jsr.json'), JSON.stringify(dependency))
    await writeFile(dependentPath, JSON.stringify(dependent))
    await writeFile(
      join(dir.path, '.tegami/test.md'),
      '---\npackages:\n  "@test/dependency": minor\n---\n\n## Test change\n',
    )
    const draft = await tegami({ cwd: dir.path, plugins: [jsr({ bumpDep: () => type })] }).draft()
    await draft.apply()

    const written = await readFile(dependentPath, 'utf8')
    expect(written).toBe(JSON.stringify({ ...dependent, version: expected }))
  })

  test('does not bump a package because it imports itself', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const pkg = {
      name: '@test/pkg',
      version: '1.0.0',
      exports: './mod.ts',
      imports: { '@test/pkg': 'jsr:@test/pkg@^1.0.0' },
    }
    const pkgPath = join(dir.path, 'jsr.json')
    await mkdir(join(dir.path, '.tegami'))
    await writeFile(pkgPath, JSON.stringify(pkg))
    await writeFile(
      join(dir.path, '.tegami/test.md'),
      '---\npackages:\n  "@test/pkg": minor\n---\n\n## Test change\n',
    )
    const draft = await tegami({
      cwd: dir.path,
      plugins: [jsr({ bumpDep: () => 'major' })],
    }).draft()
    await draft.apply()

    const written = await readFile(pkgPath, 'utf8')
    expect(written).toBe(JSON.stringify({ ...pkg, version: '1.1.0' }))
  })

  test.each([
    ['^1.0.0', '^2.0.0'],
    ['~1.0.0', '~2.0.0'],
    ['1.0.0', '2.0.0'],
    ['>=1.0.0 <2.0.0', '^2.0.0'],
  ])('rewrites the import range %s to %s when it no longer matches', async (range, expected) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const dependency = { name: '@test/dependency', version: '1.0.0', exports: './mod.ts' }
    const dependent = {
      name: '@test/dependent',
      version: '1.0.0',
      exports: './mod.ts',
      imports: { '@test/dependency': `jsr:@test/dependency@${range}` },
    }
    const dependentPath = join(dir.path, 'packages/dependent/jsr.json')
    await mkdir(join(dir.path, 'packages/dependency'), { recursive: true })
    await mkdir(join(dir.path, 'packages/dependent'), { recursive: true })
    await mkdir(join(dir.path, '.tegami'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writeFile(join(dir.path, 'packages/dependency/jsr.json'), JSON.stringify(dependency))
    await writeFile(dependentPath, JSON.stringify(dependent))
    await writeFile(
      join(dir.path, '.tegami/test.md'),
      '---\npackages:\n  "@test/dependency": major\n---\n\n## Test change\n',
    )

    const draft = await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()
    await draft.apply()

    const written = await readFile(dependentPath, 'utf8')
    expect(written).toBe(
      JSON.stringify({
        ...dependent,
        version: '1.0.1',
        imports: { '@test/dependency': `jsr:@test/dependency@${expected}` },
      }),
    )
  })

  test('rewrites the import range when the dependency becomes a prerelease', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const dependency = { name: '@test/dependency', version: '1.0.0', exports: './mod.ts' }
    const dependent = {
      name: '@test/dependent',
      version: '1.0.0',
      exports: './mod.ts',
      imports: { '@test/dependency': 'jsr:@test/dependency@^1.0.0' },
    }
    const dependentPath = join(dir.path, 'packages/dependent/jsr.json')
    await mkdir(join(dir.path, 'packages/dependency'), { recursive: true })
    await mkdir(join(dir.path, 'packages/dependent'), { recursive: true })
    await mkdir(join(dir.path, '.tegami'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writeFile(join(dir.path, 'packages/dependency/jsr.json'), JSON.stringify(dependency))
    await writeFile(dependentPath, JSON.stringify(dependent))
    await writeFile(
      join(dir.path, '.tegami/test.md'),
      '---\npackages:\n  "@test/dependency": minor\n---\n\n## Test change\n',
    )
    const packages = { '@test/dependency': { prerelease: 'beta' } }

    const draft = await tegami({ cwd: dir.path, plugins: [jsr()], packages }).draft()
    await draft.apply()

    const written = await readFile(dependentPath, 'utf8')
    expect(written).toBe(
      JSON.stringify({
        ...dependent,
        version: '1.0.1',
        imports: { '@test/dependency': 'jsr:@test/dependency@^1.1.0-beta.0' },
      }),
    )
  })

  test('warns when the npm package in the same directory has a different version', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'package.json'), '{ "name": "@test/pkg", "version": "2.0.0" }')
    await writeFile(
      join(dir.path, 'jsr.json'),
      '{ "name": "@test/pkg", "version": "1.0.0", "exports": "./mod.ts" }',
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()

    expect(warn).toHaveBeenCalledWith(
      '[tegami-jsr] @test/pkg: npm version 2.0.0 and JSR version 1.0.0 differ.',
      expect.any(String),
    )
  })

  test('does not warn when the npm package in the same directory has the same version', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'package.json'), '{ "name": "@test/pkg", "version": "1.0.0" }')
    await writeFile(
      join(dir.path, 'jsr.json'),
      '{ "name": "@test/pkg", "version": "1.0.0", "exports": "./mod.ts" }',
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()

    expect(warn).not.toHaveBeenCalled()
  })

  test('does not warn when the JSR package has no version', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'package.json'), '{ "name": "@test/pkg", "version": "1.0.0" }')
    await writeFile(join(dir.path, 'jsr.json'), '{ "name": "@test/pkg", "exports": "./mod.ts" }')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()

    expect(warn).not.toHaveBeenCalled()
  })

  test('does not compare with an npm package in another directory', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n')
    await mkdir(join(dir.path, 'packages/npm'), { recursive: true })
    await mkdir(join(dir.path, 'packages/jsr'), { recursive: true })
    await writeFile(
      join(dir.path, 'packages/npm/package.json'),
      '{ "name": "@test/pkg", "version": "2.0.0" }',
    )
    await writeFile(
      join(dir.path, 'packages/jsr/jsr.json'),
      '{ "name": "@test/pkg", "version": "1.0.0", "exports": "./mod.ts" }',
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()

    expect(warn).not.toHaveBeenCalled()
  })
})

describe('publishing', () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 404 }))

  const prepareRelease = async (root: string, config: Record<string, unknown> = {}) => {
    const jsrJson = { name: '@test/pkg', version: '1.0.0', exports: './mod.ts', ...config }
    await mkdir(join(root, 'packages/pkg'), { recursive: true })
    await mkdir(join(root, '.tegami'))
    await writeFile(join(root, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writeFile(join(root, 'packages/pkg/jsr.json'), JSON.stringify(jsrJson))
    await writeFile(
      join(root, '.tegami/test.md'),
      '---\npackages:\n  "@test/pkg": patch\n---\n\n### Test change\n',
    )
    const draft = await tegami({ cwd: root, plugins: [jsr()] }).draft()
    await draft.apply()
  }

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  test('runs jsr publish in the package directory', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await prepareRelease(dir.path)

    await tegami({ cwd: dir.path, plugins: [jsr()] }).publish()

    expect(exec).toHaveBeenCalledWith('jsr', ['publish'], {
      nodeOptions: { cwd: join(dir.path, 'packages/pkg') },
    })
  })

  test.each([
    ['an array', ['--allow-slow-types']],
    ['a function', () => ['--allow-slow-types']],
  ])('adds publishArgs given as %s to jsr publish', async (_, publishArgs) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await prepareRelease(dir.path)

    await tegami({ cwd: dir.path, plugins: [jsr({ publishArgs })] }).publish()

    expect(exec).toHaveBeenCalledWith('jsr', ['publish', '--allow-slow-types'], {
      nodeOptions: { cwd: join(dir.path, 'packages/pkg') },
    })
  })

  test('does not publish a package with "publish": false', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await prepareRelease(dir.path, { publish: false })

    await tegami({ cwd: dir.path, plugins: [jsr()] }).publish()

    expect(exec).not.toHaveBeenCalled()
  })

  test('does not publish a version that is already on JSR', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await prepareRelease(dir.path)
    const meta = { versions: { '1.0.1': {} } }
    fetchMock.mockResolvedValue(Response.json(meta))

    const result = await tegami({ cwd: dir.path, plugins: [jsr()] }).publish()

    expect(result).toBe('skipped')
    expect(exec).not.toHaveBeenCalled()
  })

  test('treats a version skipped by the JSR CLI as not published', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await prepareRelease(dir.path)
    exec.mockResolvedValue({
      exitCode: 0,
      stdout: 'Warning: Skipping, already published @test/pkg@1.0.1',
      stderr: '',
    })

    const result = await tegami({ cwd: dir.path, plugins: [jsr()] }).publish()

    expect(result).toBe('skipped')
  })

  test('fails when jsr publish fails', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await prepareRelease(dir.path)
    exec.mockResolvedValue({ exitCode: 1, stdout: '', stderr: 'test error' })

    const result = tegami({ cwd: dir.path, plugins: [jsr()] }).publish()

    await expect(result).rejects.toThrow('Failed to publish @test/pkg@1.0.1')
  })

  test('waits for the dependencies listed in imports', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const dependency = { name: '@test/dependency', version: '1.0.0', exports: './mod.ts' }
    const dependent = {
      name: '@test/dependent',
      version: '1.0.0',
      exports: './mod.ts',
      imports: { '@test/dependency': 'jsr:@test/dependency@^1.0.0' },
    }
    await mkdir(join(dir.path, 'packages/dependency'), { recursive: true })
    await mkdir(join(dir.path, 'packages/dependent'), { recursive: true })
    await mkdir(join(dir.path, '.tegami'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writeFile(join(dir.path, 'packages/dependency/jsr.json'), JSON.stringify(dependency))
    await writeFile(join(dir.path, 'packages/dependent/jsr.json'), JSON.stringify(dependent))
    await writeFile(
      join(dir.path, '.tegami/test.md'),
      '---\npackages:\n  "@test/dependency": patch\n---\n\n### Test change\n',
    )
    const draft = await tegami({ cwd: dir.path, plugins: [jsr()] }).draft()
    await draft.apply()

    const plan = await tegami({ cwd: dir.path, plugins: [jsr()] }).publish()

    assert(plan !== 'skipped')
    const preflight = plan.packages.get('jsr:@test/dependent')?.preflight
    expect(preflight?.wait).toEqual(['jsr:@test/dependency'])
  })
})

describe('lockfile', () => {
  const writePackages = async (root: string, configName: string, bump: string) => {
    const dependency = { name: '@test/dependency', version: '1.0.0', exports: './mod.ts' }
    const dependent = {
      name: '@test/dependent',
      version: '1.0.0',
      exports: './mod.ts',
      imports: { '@test/dependency': 'jsr:@test/dependency@^1.0.0' },
    }
    await mkdir(join(root, 'packages/dependency'), { recursive: true })
    await mkdir(join(root, 'packages/dependent'), { recursive: true })
    await mkdir(join(root, '.tegami'))
    await writeFile(join(root, 'packages/dependency', configName), JSON.stringify(dependency))
    await writeFile(join(root, 'packages/dependent', configName), JSON.stringify(dependent))
    await writeFile(
      join(root, '.tegami/test.md'),
      `---\npackages:\n  "@test/dependency": ${bump}\n---\n\n## Test change\n`,
    )
  }

  test('updates deno.lock in the Deno workspace root', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writePackages(dir.path, 'deno.json', 'major')
    const cli = createCli(tegami({ cwd: dir.path, plugins: [jsr()] }))

    await cli.parseAsync(['version'])

    expect(exec).toHaveBeenCalledWith('deno', ['install', '--lockfile-only'], {
      nodeOptions: { cwd: dir.path },
    })
  })

  test.each([
    ['has no Deno config', undefined],
    ['has a Deno config without workspace', '{ "tasks": {} }'],
  ])('updates deno.lock in the package directory when the root %s', async (_, rootConfig) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n')
    if (rootConfig !== undefined) await writeFile(join(dir.path, 'deno.json'), rootConfig)
    await writePackages(dir.path, 'deno.json', 'major')
    const cli = createCli(tegami({ cwd: dir.path, plugins: [jsr()] }))

    await cli.parseAsync(['version'])

    expect(exec).toHaveBeenCalledWith('deno', ['install', '--lockfile-only'], {
      nodeOptions: { cwd: join(dir.path, 'packages/dependent') },
    })
  })

  test.each([
    ['the imports are in jsr.json', 'jsr.json', 'major', {}],
    ['no import range changes', 'deno.json', 'minor', {}],
    ['updateLockFile is false', 'deno.json', 'major', { updateLockFile: false }],
  ])('does not run deno when %s', async (_, configName, bump, options) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    await writeFile(join(dir.path, 'deno.json'), '{ "workspace": ["packages/*"] }')
    await writePackages(dir.path, configName, bump)
    const cli = createCli(tegami({ cwd: dir.path, plugins: [jsr(options)] }))

    await cli.parseAsync(['version'])

    expect(exec).not.toHaveBeenCalledWith('deno', expect.anything(), expect.anything())
  })
})
