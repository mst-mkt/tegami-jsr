import { mkdtempDisposable, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tegami } from 'tegami'
import { createCli } from 'tegami/cli'
import { github } from 'tegami/plugins/github'
import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import { jsr } from '../src/index.ts'

describe('jsr pretrust', () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 404 }))
  const authorization = Response.json({
    verificationUrl: 'https://jsr.io/auth',
    code: 'TEST-CODE',
    exchangeToken: 'test-exchange-token',
    pollInterval: 0,
  })
  const token = Response.json({ token: 'test-token' })

  const createTestCli = async (root: string) => {
    await writeFile(
      join(root, 'jsr.json'),
      '{ "name": "@test/pkg", "version": "1.0.0", "exports": "./mod.ts" }',
    )
    const plugins = [github({ repo: 'test-owner/test-repo', release: false }), jsr()]
    return createCli(tegami({ cwd: root, plugins }))
  }

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  test('creates a missing package and links it to the GitHub repository', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const cli = await createTestCli(dir.path)
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(authorization.clone())
      .mockResolvedValueOnce(token.clone())
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({}))

    await cli.parseAsync(['jsr', 'pretrust'])

    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://api.jsr.io/scopes/test/packages'),
      expect.objectContaining({ method: 'POST', body: '{"package":"pkg"}' }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://api.jsr.io/scopes/test/packages/pkg'),
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
        body: '{"githubRepository":{"owner":"test-owner","name":"test-repo"}}',
      }),
    )
  })

  test('links an existing package without creating it', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const cli = await createTestCli(dir.path)
    fetchMock
      .mockResolvedValueOnce(Response.json({ githubRepository: null }))
      .mockResolvedValueOnce(authorization.clone())
      .mockResolvedValueOnce(token.clone())
      .mockResolvedValueOnce(Response.json({}))

    await cli.parseAsync(['jsr', 'pretrust'])

    expect(fetchMock).not.toHaveBeenCalledWith(
      new URL('https://api.jsr.io/scopes/test/packages'),
      expect.anything(),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://api.jsr.io/scopes/test/packages/pkg'),
      expect.objectContaining({ method: 'PATCH' }),
    )
  })

  test('waits until the authorization is approved', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const cli = await createTestCli(dir.path)
    const pending = Response.json({ code: 'authorizationPending', message: '' }, { status: 400 })
    fetchMock
      .mockResolvedValueOnce(Response.json({ githubRepository: null }))
      .mockResolvedValueOnce(authorization.clone())
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(token.clone())
      .mockResolvedValueOnce(Response.json({}))

    await cli.parseAsync(['jsr', 'pretrust'])

    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      new URL('https://api.jsr.io/authorizations/exchange'),
      expect.anything(),
    )
  })

  test('does not change a package already linked to a GitHub repository', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const cli = await createTestCli(dir.path)
    const linked = { githubRepository: { owner: 'test-owner', name: 'test-repo' } }
    fetchMock.mockResolvedValueOnce(Response.json(linked))

    await cli.parseAsync(['jsr', 'pretrust'])

    expect(fetchMock).toHaveBeenCalledOnce()
  })

  test('does not change JSR with --dry-run', async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), 'tegami-jsr-test-'))
    const cli = await createTestCli(dir.path)

    await cli.parseAsync(['jsr', 'pretrust', '--dry-run'])

    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
