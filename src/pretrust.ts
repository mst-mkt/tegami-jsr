import { intro, note, outro, spinner } from '@clack/prompts'
import type { TegamiContext } from 'tegami'
import {
  type GitHubRepository,
  createAuthorization,
  createJsrPackage,
  exchangeAuthorization,
  getJsrPackage,
  linkGitHubRepository,
} from './api.ts'
import { JsrPackage } from './package.ts'

const parseRepository = (repo: string | undefined) => {
  const match = /^([^/]+)\/([^/]+)$/.exec(repo ?? '')
  const owner = match?.at(1)
  const name = match?.at(2)
  if (owner === undefined || name === undefined) {
    throw new Error('The GitHub plugin must be configured with `repo` as "owner/name".')
  }

  return { owner, name }
}

const formatRepository = ({ owner, name }: GitHubRepository) => `${owner}/${name}`

export const pretrust = async (context: TegamiContext, dryRun: boolean) => {
  intro('jsr pretrust')

  const repository = parseRepository(context.github?.repo)
  const repo = formatRepository(repository)
  const packages = context.graph
    .getPackages()
    .filter((pkg) => pkg instanceof JsrPackage)
    .filter((pkg) => pkg.publishable)
  if (packages.length === 0) throw new Error('No JSR packages to publish found in the workspace.')

  const states = await Promise.all(
    packages.map(async (pkg) => ({ pkg, remote: await getJsrPackage(pkg.name) })),
  )
  const targets = states.filter(({ remote }) => remote?.githubRepository === undefined)
  const linkedElsewhere = states.flatMap(({ pkg, remote }) => {
    const linked = remote?.githubRepository
    if (linked === undefined) return []

    const sameRepository = formatRepository(linked).toLowerCase() === repo.toLowerCase()
    if (sameRepository) return []

    return [`${pkg.name}: linked to ${formatRepository(linked)}`]
  })
  if (linkedElsewhere.length > 0) {
    note(
      `${linkedElsewhere.join('\n')}\n\nA JSR package can be linked to one repository only. Change it in the package settings on jsr.io.`,
      'Skipped',
    )
  }

  if (targets.length === 0) {
    outro('Every package is already linked to a GitHub repository.')
    return
  }

  const plans = targets.map(({ pkg, remote }) => {
    const action = remote === undefined ? 'create, then link' : 'link'
    return `${pkg.name}: ${action} to ${repo}`
  })
  note(plans.join('\n'), dryRun ? 'Dry run' : 'Configure JSR packages')

  if (dryRun) {
    outro('Dry run complete. Re-run without --dry-run to configure the packages.')
    return
  }

  const authorization = await createAuthorization()
  note(authorization.url, 'Approve on JSR')
  const waiting = spinner()
  waiting.start('Waiting for approval')
  const token = await exchangeAuthorization(authorization)
  waiting.stop('Approved')

  for (const { pkg, remote } of targets) {
    if (remote === undefined) await createJsrPackage(pkg.name, token)
    await linkGitHubRepository(pkg.name, repository, token)
  }

  outro('Packages configured. GitHub Actions can now publish them with OIDC.')
}
