import { tegami } from 'tegami'
import { runCli } from 'tegami/cli'
import { github } from 'tegami/plugins/github'
import { jsr } from './src/index.ts'

const paper = tegami({
  plugins: [github({ repo: 'mst-mkt/tegami-jsr' }), jsr()],
  groups: {
    'tegami-jsr': {
      syncBump: true,
      syncGitTag: true,
      syncChangelog: true,
    },
  },
  packages: {
    'tegami-jsr': { group: 'tegami-jsr' },
    '@mst-mkt/tegami-jsr': { group: 'tegami-jsr' },
  },
  npm: {
    trustedPublish: { provider: 'github', workflow: 'release.yaml' },
  },
})

await runCli(paper)
