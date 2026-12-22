import { createHash, randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import { fetchFailure } from 'tegami/utils'
import {
  assertJsrAuthorization,
  assertJsrPackage,
  assertJsrToken,
  readJsrErrorCode,
} from './schema.ts'

const API_URL = 'https://api.jsr.io/'

export interface GitHubRepository {
  owner: string
  name: string
}

interface JsrAuthorization {
  url: string
  exchangeToken: string
  verifier: string
  pollInterval: number
}

interface ApiRequest {
  method?: 'GET' | 'POST' | 'PATCH'
  token?: string
  body?: unknown
}

const requestApi = (path: string, { method = 'GET', token, body }: ApiRequest = {}) => {
  const authorization = token === undefined ? {} : { Authorization: `Bearer ${token}` }

  return fetch(new URL(path, API_URL), {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'tegami-jsr',
      ...authorization,
    },
    body: body === undefined ? null : JSON.stringify(body),
  })
}

const parsePackageName = (name: string) => {
  const match = /^@([^/]+)\/([^/]+)$/.exec(name)
  const scope = match?.at(1)
  const packageName = match?.at(2)
  if (scope === undefined || packageName === undefined) {
    throw new Error(`Invalid JSR package name: ${name}`)
  }

  return { scope, packageName }
}

/**
 * Start the interactive authorization that the JSR CLI uses:
 * https://github.com/jsr-io/cli/blob/cb2e8cfe06cde0ae87a42a1f25bb0dc38cf4b787/src/publish/mod.rs#L736-L818
 *
 * Linking a repository needs a token without `permissions`:
 * https://github.com/jsr-io/jsr/blob/4d2553c2cb13ec230553b2f3cf6df53cc3a8a7b1/api/src/iam.rs#L61-L69
 */
export const createAuthorization = async () => {
  const verifier = randomUUID()
  const challenge = createHash('sha256').update(verifier).digest('base64')
  const response = await requestApi('authorizations', { method: 'POST', body: { challenge } })
  if (!response.ok) throw await fetchFailure('Unable to start authorization on JSR.', response)

  const authorization = assertJsrAuthorization(await response.json(), 'authorizations')
  return {
    url: `${authorization.verificationUrl}?code=${authorization.code}`,
    exchangeToken: authorization.exchangeToken,
    verifier,
    pollInterval: authorization.pollInterval,
  }
}

/**
 * Wait until the authorization is approved, as JSR answers `authorizationPending` until then:
 * https://github.com/jsr-io/jsr/blob/4d2553c2cb13ec230553b2f3cf6df53cc3a8a7b1/api/src/api/authorization.rs#L115-L170
 */
export const exchangeAuthorization = async (authorization: JsrAuthorization): Promise<string> => {
  const { exchangeToken, verifier, pollInterval } = authorization
  await setTimeout(pollInterval * 1000)

  const response = await requestApi('authorizations/exchange', {
    method: 'POST',
    body: { exchangeToken, verifier },
  })
  if (response.ok) return assertJsrToken(await response.json(), 'authorizations/exchange').token

  const body: unknown = await response
    .clone()
    .json()
    .catch(() => undefined)
  const code = readJsrErrorCode(body)
  if (code === 'authorizationPending') return exchangeAuthorization(authorization)

  throw await fetchFailure('Unable to finish authorization on JSR.', response)
}

export const getJsrPackage = async (name: string) => {
  const { scope, packageName } = parsePackageName(name)
  const response = await requestApi(`scopes/${scope}/packages/${packageName}`)
  if (response.status === 404) return undefined
  if (!response.ok) throw await fetchFailure(`Unable to check ${name} on JSR.`, response)

  return assertJsrPackage(await response.json(), `JSR package ${name}`)
}

export const createJsrPackage = async (name: string, token: string) => {
  const { scope, packageName } = parsePackageName(name)
  const response = await requestApi(`scopes/${scope}/packages`, {
    method: 'POST',
    token,
    body: { package: packageName },
  })

  if (!response.ok) throw await fetchFailure(`Unable to create ${name} on JSR.`, response)
}

export const linkGitHubRepository = async (
  name: string,
  repository: GitHubRepository,
  token: string,
) => {
  const { scope, packageName } = parsePackageName(name)
  const response = await requestApi(`scopes/${scope}/packages/${packageName}`, {
    method: 'PATCH',
    token,
    body: { githubRepository: repository },
  })

  if (!response.ok) {
    throw await fetchFailure(`Unable to link ${name} to a GitHub repository on JSR.`, response)
  }
}
