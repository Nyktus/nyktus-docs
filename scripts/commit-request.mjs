// SPDX-FileCopyrightText: The Nyktus Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Prints the GraphQL request that commits files to a branch through the API of GitHub.
//
// The branch protection of main requires signed commits. A commit that a workflow makes with git
// carries no signature, so its pull request can never be merged. GitHub signs a commit that
// createCommitOnBranch makes for a GitHub App, and names the app as its author.
//
//   node scripts/commit-request.mjs <owner/repo> <branch> <expected head> <headline> <body> <file>...
//
// A file that exists is added with its content, a file that is gone is deleted. The request fails
// if the branch no longer points at the expected head, so nothing is committed on top of another
// change.
import { existsSync, readFileSync } from 'node:fs'

const [repository, branch, head, headline, body, ...files] = process.argv.slice(2)
if (!repository || !branch || !/^[0-9a-f]{40}$/.test(head ?? '') || !headline || body === undefined || files.length === 0) {
  console.error('usage: commit-request.mjs <owner/repo> <branch> <expected head> <headline> <body> <file>...')
  process.exit(2)
}

const additions = []
const deletions = []
for (const path of files) {
  if (existsSync(path)) additions.push({ path, contents: readFileSync(path).toString('base64') })
  else deletions.push({ path })
}

const query = `mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid url } }
}`
const input = {
  branch: { repositoryNameWithOwner: repository, branchName: branch },
  expectedHeadOid: head,
  message: { headline, body },
  fileChanges: { additions, deletions },
}
process.stdout.write(JSON.stringify({ query, variables: { input } }))
