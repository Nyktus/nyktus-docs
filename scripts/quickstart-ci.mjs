// SPDX-FileCopyrightText: The Nyktus Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Runs the quickstart page as a test, so that a command or an answer that no longer matches
// the product breaks the build instead of the reader.
//
//   node scripts/quickstart-ci.mjs <page> --version V --workdir DIR
//        [--compose-src DIR] [--project NAME] [--check] [--wrong]
//
// Every ```sh block runs in order in one bash session (`cd` and `export` carry over), with
// `-e` and `pipefail`. HTML comments in the page, invisible to the reader, add checks:
//
//   <!-- ci-pre: ... -->  before a block
//     skip-local             replace this block (the clone of the tag) by a copy of --compose-src
//     stdin <json string>    type these lines into the block, one per second, like a person
//     interrupt <seconds>    then wait this long and press Ctrl+C
//   <!-- ci: ... -->      after a block
//     retry <n>              repeat the checks up to n times, two seconds apart
//     run <command>          run another command and check its output instead of the block's
//     json <path> <==|!=|has> <json value>
//                            path such as `a.b.0.c` or `incidents[resource_name=X].status`
//     expect                 the next output fence shows lines that the block printed, in order
//     expect-keys            the next output fence is JSON with the same fields as the real answer
//
// A placeholder such as `<the token>` in a block is filled from the output of earlier blocks.
// `--compose-src` is `deploy/` of a checkout: with it, the block marked `skip-local` copies
// that directory instead of cloning the tag, so images built from a commit can be tested.
// `--project` runs Compose under another project name than the page's `nyktus`; the network
// of the page is renamed to match. `--check` only reads the page and its markers. `--wrong`
// breaks one expectation on purpose, to prove that the test can fail.
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf(name)
  return i < 0 ? fallback : args[i + 1]
}
const page = args[0]
const version = option('--version')
const workdir = option('--workdir')
const composeSrc = option('--compose-src')
const project = option('--project', 'nyktus')
const checkOnly = args.includes('--check')
let wrong = args.includes('--wrong')

if (!page || !version || (!workdir && !checkOnly)) {
  console.error('usage: node scripts/quickstart-ci.mjs <page> --version V --workdir DIR [--compose-src DIR] [--project NAME] [--check] [--wrong]')
  process.exit(2)
}

const started = Date.now()
const log = (message) => console.log(`[${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s] ${message}`)
let session = null
const fail = (message) => {
  log(`FAIL ${message}`)
  session?.kill()
  process.exit(1)
}

// The page, in document order: markers and fences.
const text = readFileSync(page, 'utf8').replaceAll('%%NYKTUS_VERSION%%', version)
const items = []
const tokens = /<!--\s*(ci-pre|ci):([\s\S]*?)-->|^```(\S*)[^\n]*\n([\s\S]*?)^```/gm
for (let m; (m = tokens.exec(text)); ) {
  if (m[1]) items.push({ kind: m[1], lines: m[2].split('\n').map((s) => s.trim()).filter(Boolean) })
  else items.push({ kind: 'fence', lang: m[3], body: m[4] })
}

// What a placeholder of the page stands for: the first match in the newest output that has one.
const resolvers = {
  token: /#token=([^\s"']+)/,
  trigger_url: /"trigger_url"\s*:\s*"([^"]+)"/,
  id: /"id"\s*:\s*"([^"]+)"[^]*?"service"\s*:\s*"telnet"|"service"\s*:\s*"telnet"[^]*?"id"\s*:\s*"([^"]+)"/,
  secret: /"secret"\s*:\s*"([^"]+)"/,
}

const jsonCheck = /^json\s+(.+?)\s+(==|!=|has)\s+(.*)$/
function lintMarkers() {
  let block = false
  let expecting = false
  for (const item of items) {
    if (item.kind === 'fence' && item.lang === 'sh') {
      block = true
      for (const name of item.body.matchAll(/<the ([a-z_]+)>/g)) {
        if (!resolvers[name[1]]) fail(`no resolver for <the ${name[1]}>`)
      }
    } else if (item.kind === 'ci') {
      if (!block) fail('a ci comment comes before any block')
      for (const l of item.lines) {
        if (l === 'expect' || l === 'expect-keys') expecting = true
        else if (l.startsWith('json ')) {
          if (!jsonCheck.test(l)) fail(`cannot parse the check: ${l}`)
          try { JSON.parse(l.match(jsonCheck)[3]) } catch { fail(`the value is not JSON: ${l}`) }
        } else if (!/^(retry \d+|run .+)$/.test(l)) fail(`unknown ci directive: ${l}`)
      }
    } else if (item.kind === 'ci-pre') {
      for (const l of item.lines) {
        if (l === 'skip-local' || /^interrupt \d+$/.test(l)) continue
        if (l.startsWith('stdin ')) {
          try { JSON.parse(l.slice(6)) } catch { fail(`the stdin is not a JSON string: ${l}`) }
        } else fail(`unknown ci-pre directive: ${l}`)
      }
    } else if (item.kind === 'fence' && expecting) expecting = false
  }
  if (expecting) fail('expect without an output fence after it')
}
lintMarkers()
if (checkOnly) {
  log(`ok: ${items.filter((i) => i.kind === 'fence' && i.lang === 'sh').length} blocks, ${items.filter((i) => i.kind !== 'fence').length} markers`)
  process.exit(0)
}

// A fresh directory only: the script never deletes anything.
const work = resolve(workdir)
if (existsSync(work) && readdirSync(work).length > 0) fail(`${work} is not empty`)
mkdirSync(work, { recursive: true })

// One bash session for all blocks. A block runs through `source`, so what it sets stays; its
// status goes back over file descriptor 3, so that the output of the block stays untouched.
session = spawn('bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail'], {
  cwd: work,
  stdio: ['pipe', 'inherit', 'inherit', 'pipe'],
  env: { ...process.env, COMPOSE_PROJECT_NAME: project },
})
let pending = ''
let waiter = null
session.stdio[3].on('data', (d) => {
  pending += d
  settle()
})
session.on('exit', () => {
  session = null
  if (waiter) waiter(-1)
})
function settle() {
  const m = pending.match(/RC (\d+)\n/)
  if (m && waiter) {
    pending = ''
    const w = waiter
    waiter = null
    w(Number(m[1]))
  }
}
const status = () => new Promise((resolveStatus) => {
  waiter = resolveStatus
  settle()
})

const history = []
let seq = 0
function fill(command) {
  return command.replace(/<the ([a-z_]+)>/g, (all, name) => {
    for (const out of [...history].reverse()) {
      const m = out.match(resolvers[name])
      if (m) return m[1] ?? m[2]
    }
    fail(`no earlier output for ${all}`)
  })
}

// A block that waits for a person: type the lines, wait, press Ctrl+C. It runs outside the
// session because it ends by a signal, which the session must not see.
function typed(file, input, interrupt) {
  return new Promise((done) => {
    const child = spawn('bash', ['--noprofile', '--norc', file], { cwd: work, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { err += d })
    child.stdin.on('error', () => {})
    child.on('close', () => done({ rc: 0, out, err }))
    const lines = input.split('\n').filter(Boolean)
    lines.forEach((l, i) => setTimeout(() => child.stdin.write(l + '\n'), 1000 * (i + 1)))
    setTimeout(() => {
      try { process.kill(-child.pid, 'SIGINT') } catch {}
      setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL') } catch {} }, 3000)
    }, 1000 * (lines.length + interrupt))
  })
}

async function run(command, o = {}) {
  const base = join(work, `.ci-${++seq}`)
  command = fill(command)
  if (project !== 'nyktus') command = command.replaceAll('nyktus_backend', `${project}_backend`)
  writeFileSync(`${base}.sh`, command + '\n')
  let result
  if (o.stdin !== undefined) result = await typed(`${base}.sh`, o.stdin, o.interrupt ?? 2)
  else {
    session.stdin.write(`source ${base}.sh >${base}.out 2>${base}.err\necho "RC $?" >&3\n`)
    const rc = await status()
    const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
    result = { rc, out: read(`${base}.out`), err: read(`${base}.err`) }
  }
  if (result.rc !== 0 || result.err.trim()) {
    console.error(result.err.trim().split('\n').slice(-8).map((l) => `    ! ${l}`).join('\n'))
  }
  history.push(result.out)
  return result
}

// `a.b.0.c` and `incidents[resource_name=X].status`.
function at(value, path) {
  for (const seg of path.match(/[^.[\]]+|\[[^\]]+\]/g)) {
    if (value == null) return undefined
    if (seg.startsWith('[')) {
      const [key, want] = seg.slice(1, -1).split('=')
      value = value.find((x) => String(x[key]) === want)
    } else value = value[seg]
  }
  return value
}

function checkJson(out, lines) {
  if (!lines.length) return null
  let doc
  try { doc = JSON.parse(out) } catch { return `the output is not JSON: ${out.slice(0, 80)}` }
  for (const l of lines) {
    const [, path, op, raw] = l.match(jsonCheck)
    let want = JSON.parse(raw)
    if (wrong) { wrong = false; want = `WRONG-${want}` }
    const got = at(doc, path)
    const ok = op === '==' ? got === want : op === '!=' ? got !== want : got !== undefined
    if (!ok) return `${path} ${op} ${raw} (got ${JSON.stringify(got)})`
  }
  return null
}

const lines = (s) => s.replace(/\r/g, '').split('\n').map((l) => l.trimEnd())
const fields = (o) => Object.keys(o).sort().join(',')

let prep = {}
let last = null
let expecting = null
let ran = 0
for (const item of items) {
  if (item.kind === 'ci-pre') {
    for (const l of item.lines) {
      if (l === 'skip-local') prep.skipLocal = true
      else if (l.startsWith('stdin ')) prep.stdin = JSON.parse(l.slice(6))
      else if (l.startsWith('interrupt ')) prep.interrupt = Number(l.slice(10))
    }
  } else if (item.kind === 'fence' && item.lang === 'sh') {
    const o = prep
    prep = {}
    if (o.skipLocal && composeSrc) {
      mkdirSync(join(work, 'nyktus'), { recursive: true })
      cpSync(composeSrc, join(work, 'nyktus', 'deploy'), { recursive: true })
      await run('cd nyktus/deploy/compose')
      log(`skipped the block, copied ${composeSrc}`)
      last = null
      continue
    }
    log(`run: ${item.body.trim().split('\n')[0].slice(0, 90)}`)
    last = await run(item.body, o)
    if (last.rc !== 0) fail(`the block exited with ${last.rc}: ${item.body.trim().split('\n')[0]}`)
    last.block = item.body
    last.lines = []
    ran++
  } else if (item.kind === 'ci') {
    if (!last) fail('a ci comment follows a skipped block')
    let retry = 1
    const jobs = [{ lines: last.lines, reuse: true }]
    for (const l of item.lines) {
      if (l.startsWith('retry ')) retry = Number(l.slice(6))
      else if (l.startsWith('run ')) jobs.push({ command: l.slice(4), lines: [] })
      else if (l === 'expect' || l === 'expect-keys') expecting = l
      else if (l.startsWith('json ')) jobs[jobs.length - 1].lines.push(l)
    }
    for (const job of jobs.filter((j) => j.lines.length || j.command)) {
      let problem = 'not run'
      for (let t = 0; t < retry && problem; t++) {
        if (t) await new Promise((r) => setTimeout(r, 2000))
        const res = job.reuse ? (t ? await run(last.block) : last) : await run(job.command)
        problem = res.rc !== 0 ? `command exited with ${res.rc}` : checkJson(res.out, job.lines)
      }
      if (problem) fail(`${job.command ?? 'block'}: ${problem}`)
      log(`ok: ${job.lines.length} check(s)${job.command ? ` of ${job.command.slice(0, 50)}` : ''}`)
    }
    last.lines = []
  } else if (item.kind === 'fence' && expecting) {
    const mode = expecting
    expecting = null
    if (mode === 'expect') {
      const want = lines(item.body).filter(Boolean).map((s) => (wrong ? ((wrong = false), `${s} (WRONG)`) : s))
      const have = lines(last.out)
      let pos = 0
      for (const w of want) {
        const j = have.findIndex((h, k) => k >= pos && h.trim() === w.trim())
        if (j < 0) fail(`a shown output line is missing: "${w}"\n--- got ---\n${last.out}`)
        pos = j + 1
      }
      log(`ok: ${want.length} shown line(s) match`)
    } else {
      const shown = JSON.parse(item.body)
      const real = JSON.parse(last.out.split('\n').filter((l) => l.startsWith('{')).pop() ?? 'null')
      if (wrong) { wrong = false; shown.extra_field = 1 }
      if (!real || fields(shown) !== fields(real)) fail(`the fields differ\n shown: ${fields(shown)}\n real:  ${real ? fields(real) : 'none'}`)
      log(`ok: ${Object.keys(shown).length} shown field(s) match`)
    }
  }
}
log(`GREEN: ${ran} blocks ran`)
session.stdin.end()
