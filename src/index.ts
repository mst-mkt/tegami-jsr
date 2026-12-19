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
