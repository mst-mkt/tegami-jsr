import { writeFile } from 'node:fs/promises'
import { WorkspacePackage } from 'tegami'
import {
  type JsrPackageFile,
  findConfigFile,
  isDenoConfigFile,
  isPackageFile,
  setConfigImport,
  setConfigVersion,
} from './config.ts'
import { parseJsrSpecifier } from './specifier.ts'

export class JsrPackage extends WorkspacePackage {
  readonly manager = 'jsr'
  readonly path: string
  readonly #file: JsrPackageFile
  #savedText: string
  #importsUpdated = false

  constructor(path: string, file: JsrPackageFile) {
    super()
    this.path = path
    this.#file = file
    this.#savedText = file.text
  }

  get name(): string {
    return this.#file.data.name
  }

  get version(): string | undefined {
    return this.#file.data.version
  }

  /** Whether the package has a version and is not excluded with `"publish": false`. */
  get publishable(): boolean {
    return this.version !== undefined && this.#file.data.publish
  }

  /** Whether the config file is `deno.json` or `deno.jsonc`, which Deno reads. */
  get usesDenoConfig(): boolean {
    return isDenoConfigFile(this.#file.path)
  }

  /** Entries of `imports` in the config file. */
  get imports(): Readonly<Record<string, string>> {
    return this.#file.data.imports
  }

  /** JSR packages imported through `jsr:` specifiers in `imports`, except this package itself. */
  get dependencies(): string[] {
    const names = new Set(
      Object.values(this.imports)
        .map((specifier) => parseJsrSpecifier(specifier)?.name)
        .filter((name) => name !== undefined),
    )
    const self = new Set([this.name])
    const dependencies = [...names.difference(self)]

    return dependencies
  }

  /** Whether `setImport()` has changed `imports` since the package was read. */
  get importsUpdated(): boolean {
    return this.#importsUpdated
  }

  /** Whether the config file has changes that `write()` has not saved. */
  get modified(): boolean {
    return this.#file.text !== this.#savedText
  }

  /** Set the version, keeping its comments and formatting. Call `write()` to save it. */
  setVersion(version: string) {
    this.#file.text = setConfigVersion(this.#file.text, version)
    this.#file.data.version = version
  }

  /** Set an entry of `imports`, keeping its comments and formatting. Call `write()` to save it. */
  setImport(key: string, specifier: string) {
    this.#file.text = setConfigImport(this.#file.text, key, specifier)
    this.#file.data.imports = { ...this.#file.data.imports, [key]: specifier }
    this.#importsUpdated = true
  }

  async write() {
    await writeFile(this.#file.path, this.#file.text)
    this.#savedText = this.#file.text
  }
}

export const readJsrPackage = async (dir: string) => {
  const file = await findConfigFile(dir)
  if (file === undefined || !isPackageFile(file)) return undefined

  return new JsrPackage(dir, file)
}
