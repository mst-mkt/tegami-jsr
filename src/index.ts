import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { type TegamiPlugin, WorkspacePackage } from 'tegami'
import { glob } from 'tinyglobby'
import { type JsrPackageFile, findConfigFile, isPackageFile, setConfigVersion } from './config.ts'
import { readWorkspacePatterns } from './workspace.ts'

export class JsrPackage extends WorkspacePackage {
  readonly manager = 'jsr'
  readonly path: string
  readonly #file: JsrPackageFile

  constructor(path: string, file: JsrPackageFile) {
    super()
    this.path = path
    this.#file = file
  }

  get name() {
    return this.#file.data.name
  }

  get version() {
    return this.#file.data.version
  }

  /** Set the version in the config file, keeping its comments and formatting. Call `write()` to save it. */
  setVersion(version: string) {
    this.#file.text = setConfigVersion(this.#file.text, version)
    this.#file.data.version = version
  }

  async write() {
    await writeFile(this.#file.path, this.#file.text)
  }
}

/** Read the JSR package in `dir`, or `undefined` when its config does not describe a package. */
export const readJsrPackage = async (dir: string) => {
  const file = await findConfigFile(dir)
  if (file === undefined || !isPackageFile(file)) return undefined

  return new JsrPackage(dir, file)
}

/** Read the JSR packages in `root` and in the workspace members declared there. */
export const discoverJsrPackages = async (root: string) => {
  const patterns = await readWorkspacePatterns(root)
  const members = await glob(patterns, {
    absolute: true,
    cwd: root,
    onlyDirectories: true,
    onlyFiles: false,
    expandDirectories: false,
    ignore: ['**/node_modules/**'],
  })

  const dirs = new Set([root, ...members].map((dir) => resolve(dir)))
  const packages = await Promise.all(dirs.values().map((dir) => readJsrPackage(dir)))

  return packages.filter((pkg) => pkg !== undefined)
}

/** Version JSR packages found in the workspace with Tegami. */
export const jsr = (): TegamiPlugin => ({
  name: 'jsr',
  async resolve() {
    const packages = await discoverJsrPackages(this.cwd)
    for (const pkg of packages) {
      this.graph.add(pkg)
    }
  },
  async applyDraft(draft) {
    const writes = this.graph.getPackages().map(async (pkg) => {
      if (!(pkg instanceof JsrPackage)) return

      const version = draft.getPackageDraft(pkg.id)?.bumpVersion(pkg)
      if (version === undefined || version === pkg.version) return

      pkg.setVersion(version)
      await pkg.write()
    })

    await Promise.all(writes)
  },
})
