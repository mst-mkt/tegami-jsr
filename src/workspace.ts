import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDocument } from 'yaml'
import { findConfigFile, parseJsonc } from './config.ts'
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

export const readWorkspacePatterns = async (root: string) => {
  const patterns = await Promise.all([
    readConfigWorkspace(root),
    readPackageJsonWorkspaces(root),
    readPnpmWorkspacePackages(root),
  ])

  return patterns.flat()
}
