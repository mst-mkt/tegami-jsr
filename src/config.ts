import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { type ParseError, applyEdits, modify, parse, printParseErrorCode } from 'jsonc-parser'
import { type JsrConfig, assertJsrConfig } from './schema.ts'
import { errorCode } from './utils.ts'

interface JsrConfigFile {
  path: string
  text: string
  data: JsrConfig
}

export interface JsrPackageFile extends JsrConfigFile {
  data: JsrConfig & { name: string }
}

const DENO_CONFIG_FILE_NAMES = ['deno.json', 'deno.jsonc']
const JSR_CONFIG_FILE_NAMES = ['jsr.json', 'jsr.jsonc']

/**
 * Config file names in the order the JSR CLI looks for them in a folder.
 * Only the first file found is used.
 *
 * - The JSR CLI adds `jsr.json` and `jsr.jsonc` as additional config file names:
 *   https://github.com/jsr-io/cli/blob/cb2e8cfe06cde0ae87a42a1f25bb0dc38cf4b787/src/factory.rs#L72
 * - `deno_config` appends them after `deno.json` and `deno.jsonc`:
 *   https://github.com/denoland/deno/blob/fe7ed012d92c642fd8e5607ac5a45d517538b5c5/libs/config/deno_json/mod.rs#L1737-L1752
 */
const CONFIG_FILE_NAMES = [...DENO_CONFIG_FILE_NAMES, ...JSR_CONFIG_FILE_NAMES]

/**
 * Node.js error codes for the I/O errors that make the JSR CLI skip a config file:
 * https://github.com/denoland/deno/blob/fe7ed012d92c642fd8e5607ac5a45d517538b5c5/libs/config/util.rs#L9-L24
 */
const SKIPPABLE_ERROR_CODES: ReadonlySet<string> = new Set([
  'EINVAL',
  'ENAMETOOLONG',
  'EACCES',
  'EPERM',
  'ENOENT',
  'ENOTDIR',
  'EISDIR',
])

const readConfigText = async (path: string) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    const code = errorCode(error)
    if (code !== undefined && SKIPPABLE_ERROR_CODES.has(code)) return undefined
    throw error
  }
}

export const parseJsonc = (path: string, text: string): unknown => {
  const errors: ParseError[] = []
  const value = parse(text, errors, { allowTrailingComma: true })

  const error = errors.at(0)
  if (error !== undefined) {
    throw new Error(
      `Failed to parse ${path}: ${printParseErrorCode(error.error)} at offset ${error.offset}`,
    )
  }

  return value
}

export const findConfigFile = async (dir: string) => {
  for (const fileName of CONFIG_FILE_NAMES) {
    const path = join(dir, fileName)
    const text = await readConfigText(path)
    if (text === undefined) continue

    const data = assertJsrConfig(parseJsonc(path, text), path)
    return { path, text, data }
  }

  return undefined
}

export const isDenoConfigFile = (path: string) => {
  return DENO_CONFIG_FILE_NAMES.includes(basename(path))
}

/**
 * A config file describes a JSR package only when it has both `name` and `exports`:
 * https://github.com/denoland/deno/blob/fe7ed012d92c642fd8e5607ac5a45d517538b5c5/libs/config/deno_json/mod.rs#L1981-L1983
 */
export const isPackageFile = (file: JsrConfigFile): file is JsrPackageFile => {
  return file.data.name !== undefined && file.data.hasExports
}

const detectFormatting = (text: string) => {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const indent = /^([ \t]+)\S/m.exec(text)?.at(1)

  if (indent?.startsWith('\t')) return { insertSpaces: false, tabSize: 1, eol }

  return { insertSpaces: true, tabSize: indent?.length ?? 2, eol }
}

export const setConfigVersion = (text: string, version: string) => {
  const edits = modify(text, ['version'], version, {
    formattingOptions: detectFormatting(text),
    getInsertionIndex: (properties) => properties.indexOf('name') + 1,
  })

  return applyEdits(text, edits)
}

export const setConfigImport = (text: string, key: string, specifier: string) => {
  const edits = modify(text, ['imports', key], specifier, {
    formattingOptions: detectFormatting(text),
  })

  return applyEdits(text, edits)
}
