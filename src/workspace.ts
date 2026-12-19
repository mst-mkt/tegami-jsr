import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { glob } from 'tinyglobby'
import { parseDocument } from 'yaml'
import { findConfigFile, parseJsonc } from './config.ts'
import { readJsrPackage } from './package.ts'
import { assertPackageJson, assertPnpmWorkspace } from './schema.ts'
import { errorCode } from './utils.ts'

const MISSING_FILE_ERROR_CODES: ReadonlySet<string> = new Set(['ENOENT', 'ENOTDIR'])

const readOptionalFile = async (path: string) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    const code = errorCode(error)
    if (code !== undefined && MISSING_FILE_ERROR_CODES.has(code)) return undefined
    throw error
  }
}

const parseYaml = (path: string, text: string): unknown => {
  const document = parseDocument(text)

  const error = document.errors.at(0)
  if (error !== undefined) throw new Error(`Failed to parse ${path}: ${error.message}`)

  return document.toJS()
}

const readConfigWorkspace = async (root: string) => {
  const file = await findConfigFile(root)
  return file?.data.workspace ?? []
}

const readPackageJsonWorkspaces = async (root: string) => {
  const path = join(root, 'package.json')
  const text = await readOptionalFile(path)
  if (text === undefined) return []

  const value = parseJsonc(path, text)
  return assertPackageJson(value, path).workspaces
}

const readPnpmWorkspacePackages = async (root: string) => {
  const path = join(root, 'pnpm-workspace.yaml')
  const text = await readOptionalFile(path)
  if (text === undefined) return []

  const value = parseYaml(path, text) ?? {}
  return assertPnpmWorkspace(value, path).packages
}

const readWorkspacePatterns = async (root: string) => {
  const patterns = await Promise.all([
    readConfigWorkspace(root),
    readPackageJsonWorkspaces(root),
    readPnpmWorkspacePackages(root),
  ])

  return patterns.flat()
}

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
