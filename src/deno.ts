import { execFailure } from 'tegami/utils'
import { x } from 'tinyexec'
import { findConfigFile, isDenoConfigFile } from './config.ts'
import type { JsrPackage } from './package.ts'

const installLockfile = async (dir: string) => {
  const result = await x('deno', ['install', '--lockfile-only'], { nodeOptions: { cwd: dir } })
  if (result.exitCode !== 0) {
    throw execFailure('Failed to update deno.lock.', result)
  }
}

export const updateDenoLock = async (root: string, packages: readonly JsrPackage[]) => {
  const updated = packages.filter((pkg) => pkg.usesDenoConfig && pkg.importsUpdated)
  if (updated.length === 0) return

  const rootConfig = await findConfigFile(root)
  const inDenoWorkspace =
    rootConfig !== undefined &&
    isDenoConfigFile(rootConfig.path) &&
    rootConfig.data.workspace.length > 0
  const dirs = inDenoWorkspace ? [root] : updated.map((pkg) => pkg.path)

  await Promise.all(dirs.map((dir) => installLockfile(dir)))
}
