import { writeFile } from 'node:fs/promises'
import { WorkspacePackage } from 'tegami'
import { type JsrPackageFile, findConfigFile, isPackageFile, setConfigVersion } from './config.ts'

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

  /** Whether the package has a version and is not excluded with `"publish": false`. */
  get publishable() {
    return this.version !== undefined && this.#file.data.publish
  }

  /** Set the version, keeping its comments and formatting. Call `write()` to save it. */
  setVersion(version: string) {
    this.#file.text = setConfigVersion(this.#file.text, version)
    this.#file.data.version = version
  }

  async write() {
    await writeFile(this.#file.path, this.#file.text)
  }
}

export const readJsrPackage = async (dir: string) => {
  const file = await findConfigFile(dir)
  if (file === undefined || !isPackageFile(file)) return undefined

  return new JsrPackage(dir, file)
}
