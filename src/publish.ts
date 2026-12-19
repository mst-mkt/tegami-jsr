import { type PackagePublishTaskResult, PackagePublishTask } from 'tegami'
import { execFailure, fetchFailure } from 'tegami/utils'
import { x } from 'tinyexec'
import type { JsrPackage } from './package.ts'
import { assertJsrPackageMeta } from './schema.ts'

/**
 * The JSR CLI skips an already published version and exits successfully:
 * - https://github.com/jsr-io/cli/blob/cb2e8cfe06cde0ae87a42a1f25bb0dc38cf4b787/src/publish/mod.rs#L152-L170
 * - https://github.com/jsr-io/cli/blob/cb2e8cfe06cde0ae87a42a1f25bb0dc38cf4b787/src/publish/mod.rs#L1210-L1222
 */
const ALREADY_PUBLISHED = /already published/i

const isVersionPublished = async (name: string, version: string) => {
  const url = new URL(`${name}/meta.json`, 'https://jsr.io/')
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'tegami-jsr' },
  })

  if (response.status === 404) return false
  if (!response.ok) {
    throw await fetchFailure(`Unable to check ${name}@${version} on JSR.`, response)
  }

  const meta = assertJsrPackageMeta(await response.json(), url.href)
  return Object.hasOwn(meta.versions, version)
}

export class JsrPublishTask extends PackagePublishTask<JsrPackage> {
  readonly #args: readonly string[]

  constructor(
    pkg: JsrPackage,
    args: readonly string[] | ((pkg: JsrPackage) => readonly string[]) = [],
  ) {
    super(pkg)
    this.#args = typeof args === 'function' ? args(pkg) : args
  }

  async publish(): Promise<PackagePublishTaskResult> {
    const { pkg } = this
    const result = await x('jsr', ['publish', ...this.#args], { nodeOptions: { cwd: pkg.path } })

    if (result.exitCode !== 0) {
      throw execFailure(`Failed to publish ${pkg.name}@${pkg.version}.`, result)
    }
    const output = `${result.stdout}\n${result.stderr}`
    if (ALREADY_PUBLISHED.test(output)) return { type: 'skipped' }

    return { type: 'published' }
  }

  override async status() {
    const { pkg } = this
    if (pkg.version === undefined) return
    const published = await isVersionPublished(pkg.name, pkg.version)
    if (!published) return 'pending' as const
  }
}
