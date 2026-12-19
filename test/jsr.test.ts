import { mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tegami } from 'tegami'
import { describe, expect, test } from 'vite-plus/test'
import { jsr } from '../src/index.ts'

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
