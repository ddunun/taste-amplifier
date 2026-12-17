import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, parse } from 'node:path'
import { test } from 'node:test'
import { repository, source, verifySkill } from './verify-agent-skill.mjs'
import { recoverTransaction, syncSkill } from './sync-agent-skill.mjs'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const deadPid = (() => {
  const child = spawnSync(process.execPath, ['-e', ''], { encoding: 'utf8' })
  return child.pid
})()

const script = join(repository, 'scripts', 'sync-agent-skill.mjs')
const cli = (args, path = script) => spawnSync(process.execPath, [path, ...args], { encoding: 'utf8' })

function fixture(t) {
  const root = fs.mkdtempSync(join(fs.realpathSync.native(tmpdir()), 'taste-sync-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const target = join(root, 'independent-copy')
  const sentinel = join(root, 'taste-research', 'keep.txt')
  fs.mkdirSync(dirname(sentinel))
  fs.writeFileSync(sentinel, 'neighbor')
  return { root, target, sentinel }
}

function snapshot(root) {
  const entries = []
  function visit(path) {
    const info = fs.lstatSync(path, { bigint: true })
    const value = info.isFile() ? fs.readFileSync(path).toString('hex') : undefined
    entries.push([path, info.ino, info.mtimeNs, value])
    if (info.isDirectory()) for (const child of fs.readdirSync(path).sort()) visit(join(path, child))
  }
  visit(root)
  return entries
}

test('CLI mirrors new files, updates drift, prunes obsolete subtrees and verifies exact bytes', t => {
  const { target, sentinel } = fixture(t)
  const before = snapshot(dirname(sentinel))
  const result = cli(['--target', target])
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Verified mirror/)
  assert.deepEqual(verifySkill(target), verifySkill())
  const old = join(target, 'references', 'vault-and-privacy.md')
  fs.writeFileSync(old, 'retired reference')
  fs.mkdirSync(join(target, 'stale', 'deeper'), { recursive: true })
  fs.writeFileSync(join(target, 'stale', 'deeper', 'old.txt'), 'retired')
  fs.appendFileSync(join(target, 'SKILL.md'), '\nold version\n')
  fs.unlinkSync(join(target, 'references', 'taste-loop.md'))
  const plan = syncSkill({ target, dryRun: true }).changes
  assert.ok(plan.includes('delete references/vault-and-privacy.md'))
  assert.ok(plan.includes('add references/taste-loop.md'))
  assert.ok(plan.includes('update SKILL.md'))
  assert.deepEqual(syncSkill({ target }).changes, plan)
  assert.deepEqual(verifySkill(target), verifySkill())
  const current = snapshot(target)
  assert.deepEqual(syncSkill({ target }).changes, [])
  assert.deepEqual(snapshot(target), current)
  assert.deepEqual(snapshot(dirname(sentinel)), before)
})

test('dry run leaves both missing parents and an existing drifted target untouched', t => {
  const { root, target } = fixture(t)
  const before = snapshot(root)
  const result = cli(['--dry-run', '--target', join(target, 'new', 'skill')])
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Dry run/)
  assert.deepEqual(snapshot(root), before)
  fs.cpSync(source, target, { recursive: true })
  fs.writeFileSync(join(target, 'stale.md'), 'keep this during preview')
  const drift = snapshot(root)
  assert.ok(syncSkill({ target, dryRun: true }).changes.includes('delete stale.md'))
  assert.deepEqual(snapshot(root), drift)
})

test('invalid source fails before creating or altering the destination', t => {
  const { root, target } = fixture(t)
  const isolated = join(root, 'repo')
  fs.mkdirSync(join(isolated, 'scripts'), { recursive: true })
  for (const file of ['package.json', 'LICENSE', 'scripts/verify-agent-skill.mjs', 'scripts/sync-agent-skill.mjs']) {
    fs.copyFileSync(join(repository, file), join(isolated, file))
  }
  const invalid = join(isolated, 'skills', 'taste-amplifier')
  fs.cpSync(source, invalid, { recursive: true })
  fs.appendFileSync(join(invalid, 'references', 'taste-loop.md'), '\n~~~\ntaste_get_project\n~~~\n')
  for (const args of [['--target', target], ['--dry-run', '--target', target]]) {
    const result = cli(args, join(isolated, 'scripts', 'sync-agent-skill.mjs'))
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Prohibited text/)
    assert.ok(!fs.existsSync(target))
  }
  fs.cpSync(source, target, { recursive: true })
  const before = snapshot(target)
  assert.equal(cli(['--target', target], join(isolated, 'scripts', 'sync-agent-skill.mjs')).status, 1)
  assert.deepEqual(snapshot(target), before)
})

test('rejects protected roots, global siblings, overlapping sources, ambiguous CLI and filesystem aliases', t => {
  const { root, target } = fixture(t)
  const globalSkills = join(homedir(), '.agents', 'skills')
  const protectedPaths = ['', '  ', '.', parse(root).root, homedir(), tmpdir(), source, repository,
    dirname(source), join(source, 'nested'), join(root, 'skills'), globalSkills,
    join(globalSkills, 'other-skill'), join(globalSkills, 'taste-amplifier', 'nested'),
    join(root, 'taste-research'), join(root, 'taste-research', 'nested'), join(root, '.git', 'nested'),
    root + '/something/../taste-research', join(homedir(), 'Documents')]
  if (process.platform === 'win32') {
    protectedPaths.push(target + '.', target + ' ', target + ':stream', join(root, 'CON'), '\\\\?\\' + target, 'C:relative')
  }
  for (const path of protectedPaths) assert.throws(() => syncSkill({ target: path, dryRun: true }), undefined, path)
  for (const args of [['--target'], ['--target', '--dry-run'], ['--other'], ['--target', target, '--target', target]]) {
    assert.equal(cli(args).status, 1)
  }
  assert.ok(!fs.existsSync(target))
})

test('an arbitrary nonempty directory or another skill cannot be claimed by its basename', t => {
  const { root } = fixture(t)
  const target = join(root, 'taste-amplifier')
  fs.mkdirSync(target)
  fs.writeFileSync(join(target, 'mine.txt'), 'keep')
  for (const marker of ['', '# name: taste-amplifier', '---\nname: other\n---\nname: taste-amplifier',
    '---\nname: other\nname: taste-amplifier\n---\n']) {
    if (marker) fs.writeFileSync(join(target, 'SKILL.md'), marker)
    const before = snapshot(target)
    assert.throws(() => syncSkill({ target }), /must identify/)
    assert.deepEqual(snapshot(target), before)
  }
})

test('rejects linked target, ancestor, source alias, nested junction and hard-linked member', t => {
  const { root, target, sentinel } = fixture(t)
  const outside = dirname(sentinel)
  const before = snapshot(outside)
  const linkDir = (from, to) => fs.symlinkSync(from, to, process.platform === 'win32' ? 'junction' : 'dir')
  linkDir(outside, target)
  for (const path of [target, join(target, 'new')]) assert.throws(() => syncSkill({ target: path }), /[Ll]inked|[Aa]lias/)
  fs.unlinkSync(target)
  linkDir(source, target)
  assert.throws(() => syncSkill({ target: join(target, 'child') }), /[Ll]inked|[Aa]lias/)
  fs.unlinkSync(target)
  fs.cpSync(source, target, { recursive: true })
  const nested = join(target, 'references', 'old')
  linkDir(outside, nested)
  assert.throws(() => syncSkill({ target }), /[Ll]inked|[Aa]lias/)
  fs.unlinkSync(nested)
  fs.linkSync(sentinel, nested)
  assert.throws(() => syncSkill({ target }), /Hard-linked/)
  fs.unlinkSync(nested)
  assert.deepEqual(snapshot(outside), before)
})

test('incomplete transaction and a nested repository preserve all files', t => {
  const { target } = fixture(t)
  fs.cpSync(source, target, { recursive: true })
  for (const child of ['.taste-amplifier-sync', '.git']) {
    const nested = join(target, child)
    fs.mkdirSync(nested)
    fs.writeFileSync(join(nested, 'original.txt'), 'keep')
    const before = snapshot(target)
    assert.throws(() => syncSkill({ target }), /Unfinished sync|Protected/)
    assert.deepEqual(snapshot(target), before)
    fs.rmSync(nested, { recursive: true })
  }
})

test('failure part-way through installation restores the old files and permits a retry', t => {
  const { target, sentinel } = fixture(t)
  fs.cpSync(source, target, { recursive: true })
  fs.writeFileSync(join(target, 'old.txt'), 'original')
  fs.appendFileSync(join(target, 'SKILL.md'), '\nolder entry\n')
  const previous = fs.readFileSync(join(target, 'SKILL.md'))
  const rename = fs.renameSync
  const fault = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === join(target, 'references') && dirname(from).endsWith('new')) throw new Error('injected installation failure')
    return rename(from, to)
  })
  assert.throws(() => syncSkill({ target }), /injected installation failure/)
  fault.mock.restore()
  assert.deepEqual(fs.readFileSync(join(target, 'SKILL.md')), previous)
  assert.equal(fs.readFileSync(join(target, 'old.txt'), 'utf8'), 'original')
  assert.ok(!fs.existsSync(join(target, '.taste-amplifier-sync')))
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'neighbor')
  syncSkill({ target })
  assert.deepEqual(verifySkill(target), verifySkill())
})

test('rechecks target ownership under lock if the skill changed after identification', t => {
  const { target } = fixture(t)
  fs.cpSync(source, target, { recursive: true })
  const marker = join(target, 'SKILL.md')
  const foreign = '---\nname: other-skill\n---\n'
  const read = fs.readFileSync
  let swapped = false
  t.mock.method(fs, 'readFileSync', (path, options) => {
    const result = read(path, options)
    if (!swapped && path === marker && options === 'utf8') {
      swapped = true
      fs.writeFileSync(marker, foreign)
    }
    return result
  })
  assert.throws(() => syncSkill({ target }), /must identify/)
  assert.equal(read(marker, 'utf8'), foreign)
  assert.ok(!fs.existsSync(join(target, '.taste-amplifier-sync')))
})

test('failed staging cleans only files created by the attempted installation', t => {
  const { root, target } = fixture(t)
  const write = fs.writeFileSync
  t.mock.method(fs, 'writeFileSync', (fd, bytes, options) => {
    if (typeof fd === 'number') throw new Error('injected disk error')
    return write(fd, bytes, options)
  })
  assert.throws(() => syncSkill({ target: join(target, 'new', 'skill') }), /injected disk error/)
  assert.deepEqual(fs.readdirSync(root), ['taste-research'])
})

function buildCrashedState(originalDir, sourceFiles, phase, pid = deadPid, targetDir = originalDir) {
  const originalTopLevel = fs.readdirSync(originalDir).sort()
  const originalDirs = []
  const originalFiles = {}
  function walk(dir, prefix) {
    for (const child of fs.readdirSync(dir).sort()) {
      const full = join(dir, child)
      const rel = prefix + child
      const info = fs.lstatSync(full)
      if (info.isDirectory()) {
        originalDirs.push(rel)
        walk(full, rel + '/')
      } else {
        originalFiles[rel] = sha256(fs.readFileSync(full))
      }
    }
  }
  walk(originalDir, '')
  const newFiles = {}
  for (const [name, bytes] of sourceFiles) newFiles[name] = sha256(bytes)
  return {
    version: 1,
    format: 'taste-amplifier-sync-transaction',
    targetDir: fs.realpathSync.native(targetDir),
    pid,
    phase,
    targetWasEmpty: originalTopLevel.length === 0,
    originalTopLevel,
    originalDirs,
    originalFiles,
    newTopLevel: ['SKILL.md', 'references'],
    newDirs: ['references'],
    newFiles,
  }
}

function assertNoTransactionArtifacts(target) {
  const artifacts = fs.readdirSync(target).filter(name => name.toLowerCase().startsWith('.taste-amplifier-sync'))
  assert.deepEqual(artifacts, [], 'Unexpected transaction artifacts remaining: ' + artifacts.join(', '))
}

function assertExactSourceDigests(target, sourceFiles) {
  const verified = verifySkill(target)
  assert.equal(verified.size, 6)
  assert.equal(verified.size, sourceFiles.size)
  for (const [name, expected] of sourceFiles) {
    assert.equal(sha256(verified.get(name)), sha256(expected), 'SHA-256 mismatch for ' + name)
  }
  assertNoTransactionArtifacts(target)
}

async function spawnPausedAt(args, pausePoint, { resumable = false } = {}) {
  const child = spawn(process.execPath, [script, ...args], {
    env: {
      ...process.env,
      TASTE_SYNC_TEST_PAUSE_AT: pausePoint,
      ...(resumable ? { TASTE_SYNC_TEST_RESUME_ON_STDIN: '1' } : {}),
    },
    stdio: [resumable ? 'pipe' : 'ignore', 'pipe', 'pipe', 'ipc'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })

  const exitPromise = new Promise(resolve => {
    child.once('close', (status, signal) => resolve({ status, signal, stdout, stderr }))
  })

  const messageQueue = []
  let messageWaiter = null
  child.on('message', msg => {
    if (messageWaiter) {
      const resolve = messageWaiter
      messageWaiter = null
      resolve(msg)
    } else {
      messageQueue.push(msg)
    }
  })

  const nextPause = async expectedPoint => {
    const msg = await new Promise((resolve, reject) => {
      if (messageQueue.length) {
        resolve(messageQueue.shift())
        return
      }
      const onClose = (code, signal) => {
        clearTimeout(timer)
        if (messageWaiter === onMessage) messageWaiter = null
        reject(new Error(`Child exited before ${expectedPoint} (code=${code}, signal=${signal}): stdout=${stdout} stderr=${stderr}`))
      }
      const onMessage = m => {
        clearTimeout(timer)
        child.off('close', onClose)
        resolve(m)
      }
      const timer = setTimeout(() => {
        child.off('close', onClose)
        if (messageWaiter === onMessage) messageWaiter = null
        reject(new Error(`Timed out waiting for IPC pause at ${expectedPoint}: stderr=${stderr}`))
      }, 15_000)
      messageWaiter = onMessage
      child.once('close', onClose)
    })
    assert.equal(msg?.pausedAt, expectedPoint)
    return msg
  }

  const firstExpected = pausePoint.split(',')[0]
  const firstMsg = await nextPause(firstExpected)
  return {
    child,
    pid: firstMsg.pid,
    nextPause,
    resume: () => {
      assert.ok(resumable, 'Child was not spawned with resumable stdin')
      child.stdin.write('G')
    },
    waitForExit: () => exitPromise,
    kill: async () => {
      child.kill('SIGKILL')
      return await exitPromise
    },
  }
}

async function spawnAndKillAt(args, pausePoint) {
  const paused = await spawnPausedAt(args, pausePoint)
  await paused.kill()
  return { pid: paused.pid }
}

function spawnCliAsync(args) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('close', (status, signal) => resolve({ status, signal, stdout, stderr }))
  })
}

test('isolated hard-crash between backup and install recovers complete old version via --recover and completes mirror on retry', t => {
  const { root, target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Build an isolated "old" version with custom content and extra local files.
  const oldFixture = join(root, 'old-version')
  fs.cpSync(source, oldFixture, { recursive: true })
  fs.appendFileSync(join(oldFixture, 'SKILL.md'), '\nold-release-marker\n')
  fs.writeFileSync(join(oldFixture, 'local-note.txt'), 'preserve-on-rollback')

  // Simulate SIGKILL after all originals were moved to .taste-amplifier-sync/original
  // and BEFORE any new files were moved into target (target has NO SKILL.md!).
  fs.mkdirSync(target)
  const state = buildCrashedState(oldFixture, sourceFiles, 'swapping', deadPid, target)
  const oldSnapshotBytes = new Map(Object.entries(state.originalFiles))
  const tx = join(target, '.taste-amplifier-sync')
  fs.mkdirSync(join(tx, 'original'), { recursive: true })
  fs.mkdirSync(join(tx, 'new'), { recursive: true })
  fs.cpSync(oldFixture, join(tx, 'original'), { recursive: true })
  fs.cpSync(source, join(tx, 'new'), { recursive: true })
  fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')
  assert.ok(!fs.existsSync(join(target, 'SKILL.md')))

  // Plain --dry-run must report unfinished transaction without mutating disk.
  const crashedSnapshot = snapshot(target)
  const plainDryRun = cli(['--dry-run', '--target', target])
  assert.equal(plainDryRun.status, 1)
  assert.match(plainDryRun.stderr, /Unfinished sync transaction.*--recover/)
  assert.deepEqual(snapshot(target), crashedSnapshot)

  // --recover --dry-run previews rollback without mutating disk.
  const recoverDryRun = cli(['--recover', '--dry-run', '--target', target])
  assert.equal(recoverDryRun.status, 0, recoverDryRun.stderr)
  assert.match(recoverDryRun.stdout, /Recovery dry run/)
  assert.match(recoverDryRun.stdout, /would rollback/)
  assert.deepEqual(snapshot(target), crashedSnapshot)

  // --recover restores the complete original version with exact SHA-256 and removes tx.
  const recoverResult = cli(['--recover', '--target', target])
  assert.equal(recoverResult.status, 0, recoverResult.stderr)
  assert.match(recoverResult.stdout, /Recovered/)
  assert.ok(!fs.existsSync(tx))
  for (const [rel, expectedHash] of oldSnapshotBytes) {
    assert.equal(sha256(fs.readFileSync(join(target, rel))), expectedHash, 'Restored old file mismatch: ' + rel)
  }
  assert.equal(fs.readFileSync(join(target, 'local-note.txt'), 'utf8'), 'preserve-on-rollback')
  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)

  // Now simulate SIGKILL mid-swap (SKILL.md moved to original, references still in target)
  // and verify retrying syncSkill directly recovers and mirrors the complete 5-file new version.
  fs.mkdirSync(join(tx, 'original'), { recursive: true })
  fs.mkdirSync(join(tx, 'new'), { recursive: true })
  fs.renameSync(join(target, 'SKILL.md'), join(tx, 'original', 'SKILL.md'))
  fs.renameSync(join(target, 'local-note.txt'), join(tx, 'original', 'local-note.txt'))
  fs.cpSync(source, join(tx, 'new'), { recursive: true })
  fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')
  assert.ok(!fs.existsSync(join(target, 'SKILL.md')))

  const retryResult = cli(['--target', target])
  assert.equal(retryResult.status, 0, retryResult.stderr)
  assert.match(retryResult.stdout, /Recovered: rollback/)
  assertExactSourceDigests(target, sourceFiles)
  assert.ok(!fs.existsSync(join(target, 'local-note.txt')))
  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('isolated hard-crash mid-install, during staging, and during post-commit cleanup all recover cleanly', t => {
  const { root, target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  const oldFixture = join(root, 'old-version')
  fs.cpSync(source, oldFixture, { recursive: true })
  fs.appendFileSync(join(oldFixture, 'SKILL.md'), '\nprevious-version\n')
  fs.writeFileSync(join(oldFixture, 'extra.md'), 'old-extra')

  // Case 1: Crash mid-install (new SKILL.md already in target, new references still in tx/new, all originals in tx/original).
  {
    const dir = join(target, 'mid-install')
    const tx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new'), { recursive: true })
    fs.cpSync(oldFixture, join(tx, 'original'), { recursive: true })
    fs.cpSync(source, join(tx, 'new'), { recursive: true })
    fs.renameSync(join(tx, 'new', 'SKILL.md'), join(dir, 'SKILL.md'))
    const state = buildCrashedState(oldFixture, sourceFiles, 'swapping', deadPid, dir)
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')

    const retry = syncSkill({ target: dir })
    assert.equal(retry.recovered?.action, 'rollback')
    assertExactSourceDigests(dir, sourceFiles)
    assert.ok(!fs.existsSync(join(dir, 'extra.md')))
  }

  // Case 2: Crash during post-commit cleanup (all 5 new files already in target, tx/original partially deleted, state.tmp left behind).
  {
    const dir = join(target, 'post-commit-cleanup')
    const tx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new'), { recursive: true })
    fs.cpSync(source, dir, { recursive: true })
    fs.cpSync(oldFixture, join(tx, 'original'), { recursive: true })
    // Simulate partial cleanup: SKILL.md already unlinked from tx/original, extra.md still remains.
    fs.unlinkSync(join(tx, 'original', 'SKILL.md'))
    const state = buildCrashedState(oldFixture, sourceFiles, 'cleanup', deadPid, dir)
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')
    fs.writeFileSync(join(tx, 'state.tmp'), 'partial')

    const recovered = recoverTransaction(dir)
    assert.equal(recovered?.action, 'complete')
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Case 3: Crash during staging (partial file in tx/new, originals intact in target).
  {
    const dir = join(target, 'during-staging')
    const tx = join(dir, '.taste-amplifier-sync')
    fs.cpSync(oldFixture, dir, { recursive: true })
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new', 'references'), { recursive: true })
    fs.writeFileSync(join(tx, 'new', 'SKILL.md'), 'partial-write')
    const state = buildCrashedState(oldFixture, sourceFiles, 'staging', deadPid, dir)
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')

    const recovered = recoverTransaction(dir)
    assert.equal(recovered?.action, 'rollback')
    assert.ok(!fs.existsSync(tx))
    assert.equal(fs.readFileSync(join(dir, 'extra.md'), 'utf8'), 'old-extra')
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), state.originalFiles['SKILL.md'])
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('recovery refuses tampered digests, forged non-skill targets, symlinks, and active live PIDs', t => {
  const { root, target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const outside = dirname(sentinel)
  const outsideBefore = snapshot(outside)

  const oldFixture = join(root, 'old-version')
  fs.cpSync(source, oldFixture, { recursive: true })
  fs.appendFileSync(join(oldFixture, 'SKILL.md'), '\nold-v1\n')

  // 1. Tampered digest in tx/original
  {
    const dir = join(target, 'tampered')
    const tx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new'), { recursive: true })
    fs.cpSync(oldFixture, join(tx, 'original'), { recursive: true })
    fs.cpSync(source, join(tx, 'new'), { recursive: true })
    const state = buildCrashedState(oldFixture, sourceFiles, 'swapping', deadPid, dir)
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')
    fs.appendFileSync(join(tx, 'original', 'SKILL.md'), 'tampered')
    const before = snapshot(dir)
    assert.throws(() => syncSkill({ target: dir }), /digest mismatch/i)
    assert.deepEqual(snapshot(dir), before)
  }

  // 2. Forged state.json pointing at an unrelated non-taste-amplifier directory
  {
    const dir = join(target, 'foreign')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(join(dir, 'SKILL.md'), '---\nname: other-skill\n---\n')
    const state = buildCrashedState(dir, sourceFiles, 'staging', deadPid, dir)
    const tx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new'), { recursive: true })
    fs.cpSync(source, join(tx, 'new'), { recursive: true })
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')
    const before = snapshot(dir)
    assert.throws(() => recoverTransaction(dir), /must identify/)
    assert.deepEqual(snapshot(dir), before)
  }

  // 3. Symlink/junction injected inside tx/original
  {
    const dir = join(target, 'linked-tx')
    const tx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new'), { recursive: true })
    fs.cpSync(oldFixture, join(tx, 'original'), { recursive: true })
    fs.cpSync(source, join(tx, 'new'), { recursive: true })
    const state = buildCrashedState(oldFixture, sourceFiles, 'swapping', deadPid, dir)
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')
    fs.symlinkSync(outside, join(tx, 'original', 'evil'), process.platform === 'win32' ? 'junction' : 'dir')
    assert.throws(() => recoverTransaction(dir), /[Ll]inked|[Aa]lias/)
    assert.deepEqual(snapshot(outside), outsideBefore)
  }

  // 4. Active live PID owns the transaction
  {
    const dir = join(target, 'live-pid')
    const tx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new'), { recursive: true })
    fs.cpSync(oldFixture, join(tx, 'original'), { recursive: true })
    fs.cpSync(source, join(tx, 'new'), { recursive: true })
    const state = buildCrashedState(oldFixture, sourceFiles, 'swapping', process.pid, dir)
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')
    const before = snapshot(dir)
    assert.throws(() => recoverTransaction(dir), /active sync process/)
    assert.deepEqual(snapshot(dir), before)
  }

  // 5. Foreign entry inside .init.<deadPid> or live PID in .init.<livePid> is refused and preserved
  {
    const dir = join(target, 'tampered-init')
    fs.cpSync(source, dir, { recursive: true })
    const badInit = join(dir, `.taste-amplifier-sync.init.${deadPid}.0123456789abcdef`)
    fs.mkdirSync(badInit)
    fs.writeFileSync(join(badInit, 'user-data.txt'), 'do-not-delete')
    const before = snapshot(dir)
    assert.throws(() => recoverTransaction(dir), /Unexpected entry in init/)
    assert.deepEqual(snapshot(dir), before)
    fs.rmSync(badInit, { recursive: true })

    const liveInit = join(dir, `.taste-amplifier-sync.init.${process.pid}.0123456789abcdef`)
    fs.mkdirSync(liveInit)
    const beforeLive = snapshot(dir)
    assert.throws(() => recoverTransaction(dir), /active sync process/)
    assert.deepEqual(snapshot(dir), beforeLive)
  }

  // 6. Symlink/junction or unexpected file inside .done.<deadPid> is refused and outside dir preserved
  {
    const dir = join(target, 'tampered-done')
    fs.cpSync(source, dir, { recursive: true })
    const badDone = join(dir, `.taste-amplifier-sync.done.${deadPid}.0123456789abcdef`)
    fs.mkdirSync(badDone)
    fs.symlinkSync(outside, join(badDone, 'evil'), process.platform === 'win32' ? 'junction' : 'dir')
    assert.throws(() => recoverTransaction(dir), /Unexpected entry|[Ll]inked|[Aa]lias/)
    assert.deepEqual(snapshot(outside), outsideBefore)
  }
})

test('CLI help and usage clearly explain exact mirror deletion and --dry-run / --recover options', () => {
  const help = cli(['--help'])
  assert.equal(help.status, 0, help.stderr)
  assert.match(help.stdout, /exact mirror/i)
  assert.match(help.stdout, /delete all extra entries.*locally added files/i)
  assert.match(help.stdout, /--dry-run/)
  assert.match(help.stdout, /--recover/)
  const bad = cli(['--unknown'])
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /exact mirror/i)
  assert.match(bad.stderr, /--dry-run/)
})

test('real child SIGKILL after backing up SKILL.md and again after acquiring recover.lock allows dead-lock takeover while rejecting live PID', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  const makeOldTarget = name => {
    const dir = join(target, name)
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-release-' + name + '\n')
    fs.writeFileSync(join(dir, 'local-extra.txt'), 'keep-' + name)
    return {
      dir,
      oldSkillHash: sha256(fs.readFileSync(join(dir, 'SKILL.md'))),
      oldExtraHash: sha256(fs.readFileSync(join(dir, 'local-extra.txt'))),
    }
  }

  // Subcase A: SIGKILL sync after backing up SKILL.md -> SIGKILL --recover after acquiring recover.lock
  // -> verify live PID lock is refused -> verify --recover takes over dead lock -> verify normal sync completes mirror.
  {
    const { dir, oldSkillHash, oldExtraHash } = makeOldTarget('case-a')
    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    assert.ok(!fs.existsSync(join(dir, 'SKILL.md')), 'SKILL.md should be moved to backup before kill')
    assert.ok(fs.existsSync(join(dir, '.taste-amplifier-sync', 'original', 'SKILL.md')))

    const deadRecover = await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_lock')
    const ownerPath = join(dir, '.taste-amplifier-sync', 'recover.lock', 'owner.json')
    assert.ok(fs.existsSync(ownerPath), 'recover.lock/owner.json must exist after lock acquisition')
    const deadOwner = JSON.parse(fs.readFileSync(ownerPath, 'utf8'))
    assert.equal(deadOwner.pid, deadRecover.pid)

    // Verify a live PID in recover.lock is strictly refused by both --recover and normal sync.
    const liveHolder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' })
    t.after(() => { try { liveHolder.kill('SIGKILL') } catch {} })
    fs.writeFileSync(ownerPath, JSON.stringify({ ...deadOwner, pid: liveHolder.pid }, null, 2) + '\n')
    const blockedRecover = cli(['--recover', '--target', dir])
    assert.equal(blockedRecover.status, 1)
    assert.match(blockedRecover.stderr, /active recovery process/)
    const blockedSync = cli(['--target', dir])
    assert.equal(blockedSync.status, 1)
    assert.match(blockedSync.stderr, /active recovery process/)
    liveHolder.kill('SIGKILL')
    fs.writeFileSync(ownerPath, JSON.stringify(deadOwner, null, 2) + '\n')

    // Now --recover must safely take over the dead lock and restore the full original version.
    const recoverRes = cli(['--recover', '--target', dir])
    assert.equal(recoverRes.status, 0, recoverRes.stderr)
    assert.match(recoverRes.stdout, /took over stale recovery lock/)
    assertNoTransactionArtifacts(dir)
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)
    assert.equal(sha256(fs.readFileSync(join(dir, 'local-extra.txt'))), oldExtraHash)

    // Normal sync then mirrors the complete 5-file new version cleanly.
    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
    assert.ok(!fs.existsSync(join(dir, 'local-extra.txt')))
  }

  // Subcase B: SIGKILL sync after backing up SKILL.md -> SIGKILL --recover after acquiring recover.lock
  // -> direct normal sync (without manual --recover first) takes over dead lock and completes mirror.
  {
    const { dir } = makeOldTarget('case-b')
    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    assert.ok(!fs.existsSync(join(dir, 'SKILL.md')))
    await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_lock')
    assert.ok(fs.existsSync(join(dir, '.taste-amplifier-sync', 'recover.lock', 'owner.json')))

    const retryRes = cli(['--target', dir])
    assert.equal(retryRes.status, 0, retryRes.stderr)
    assert.match(retryRes.stdout, /took over stale recovery lock/)
    assertExactSourceDigests(dir, sourceFiles)
    assert.ok(!fs.existsSync(join(dir, 'local-extra.txt')))
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('real child SIGKILL mid-rollback and mid-cleanup remains re-entrant and recovers completely', async t => {
  const { root, target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: SIGKILL mid-rollback (00-extra.txt already moved back to target, SKILL.md still in tx/original).
  {
    const dir = join(target, 'mid-rollback')
    fs.cpSync(source, dir, { recursive: true })
    fs.writeFileSync(join(dir, '00-extra.txt'), 'first-in-sort-order')
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-before-rollback\n')
    const oldSkillHash = sha256(fs.readFileSync(join(dir, 'SKILL.md')))
    const oldExtraHash = sha256(fs.readFileSync(join(dir, '00-extra.txt')))

    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    assert.ok(!fs.existsSync(join(dir, '00-extra.txt')))
    assert.ok(!fs.existsSync(join(dir, 'SKILL.md')))

    await spawnAndKillAt(['--recover', '--target', dir], 'recover_mid_rollback')
    assert.ok(fs.existsSync(join(dir, '00-extra.txt')), 'First restored item should be back in target')
    assert.ok(!fs.existsSync(join(dir, 'SKILL.md')), 'SKILL.md should still be in backup when killed mid-rollback')

    const recoverRes = cli(['--recover', '--target', dir])
    assert.equal(recoverRes.status, 0, recoverRes.stderr)
    assertNoTransactionArtifacts(dir)
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)
    assert.equal(sha256(fs.readFileSync(join(dir, '00-extra.txt'))), oldExtraHash)

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase B: SIGKILL mid-cleanup (1 backup file unlinked, another backup file still in tx/original).
  {
    const dir = join(target, 'mid-cleanup')
    const oldFixture = join(root, 'old-cleanup-src')
    fs.cpSync(source, oldFixture, { recursive: true })
    fs.writeFileSync(join(oldFixture, 'a-old.txt'), 'old-a')
    fs.writeFileSync(join(oldFixture, 'b-old.txt'), 'old-b')

    fs.cpSync(source, dir, { recursive: true })
    const tx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(join(tx, 'original'), { recursive: true })
    fs.mkdirSync(join(tx, 'new'), { recursive: true })
    fs.writeFileSync(join(tx, 'original', 'a-old.txt'), 'old-a')
    fs.writeFileSync(join(tx, 'original', 'b-old.txt'), 'old-b')
    const state = buildCrashedState(oldFixture, sourceFiles, 'cleanup', deadPid, dir)
    fs.writeFileSync(join(tx, 'state.json'), JSON.stringify(state, null, 2) + '\n')

    await spawnAndKillAt(['--recover', '--target', dir], 'recover_mid_cleanup')
    const remainingBackup = fs.readdirSync(join(tx, 'original'))
    assert.equal(remainingBackup.length, 1, 'Exactly one backup file should remain after mid-cleanup kill')

    const retryRes = cli(['--target', dir])
    assert.equal(retryRes.status, 0, retryRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('real child SIGKILL in start window (.init prepare and tx publish) recovers with no missing state.json', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: Kill after .init dir prepared, before atomic rename to .taste-amplifier-sync.
  {
    const dir = join(target, 'start-before-publish')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-v1\n')

    await spawnAndKillAt(['--target', dir], 'install_after_init_prepare')
    assert.ok(!fs.existsSync(join(dir, '.taste-amplifier-sync')), 'Active tx should not exist yet')
    const initDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.init.'))
    assert.equal(initDirs.length, 1, 'Expected one .init directory')

    const retryRes = cli(['--target', dir])
    assert.equal(retryRes.status, 0, retryRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase B: Kill immediately after atomic publish of .taste-amplifier-sync.
  {
    const dir = join(target, 'start-after-publish')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-v2\n')

    await spawnAndKillAt(['--target', dir], 'install_after_tx_publish')
    assert.ok(fs.existsSync(join(dir, '.taste-amplifier-sync', 'state.json')), 'Published tx must already contain state.json')

    const retryRes = cli(['--target', dir])
    assert.equal(retryRes.status, 0, retryRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('real child SIGKILL in end window (before and after atomic tx retirement to .done) recovers cleanly', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: Kill right before atomic rename of tx -> .done (state.json is still intact inside active tx).
  {
    const dir = join(target, 'end-before-retire')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-end-a\n')

    await spawnAndKillAt(['--target', dir], 'install_before_tx_retire')
    assert.ok(fs.existsSync(join(dir, '.taste-amplifier-sync', 'state.json')), 'Active tx must retain state.json until retired')

    const retryRes = cli(['--target', dir])
    assert.equal(retryRes.status, 0, retryRes.stderr)
    assert.doesNotMatch(retryRes.stderr, /missing state\.json/)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase B: Kill right after atomic rename of tx -> .done, before deleting .done directory.
  {
    const dir = join(target, 'end-after-retire')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-end-b\n')

    await spawnAndKillAt(['--target', dir], 'install_after_tx_retire')
    assert.ok(!fs.existsSync(join(dir, '.taste-amplifier-sync')), 'Active tx should already be moved out')
    const doneDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.done.'))
    assert.equal(doneDirs.length, 1, 'Expected one .done directory awaiting cleanup')

    const retryRes = cli(['--target', dir])
    assert.equal(retryRes.status, 0, retryRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase C: Kill --recover right after retiring tx -> .done during rollback.
  {
    const dir = join(target, 'recover-after-retire')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-end-c\n')

    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_tx_retire')
    assert.ok(!fs.existsSync(join(dir, '.taste-amplifier-sync')))
    const doneDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.done.'))
    assert.equal(doneDirs.length, 1)

    const retryRes = cli(['--target', dir])
    assert.equal(retryRes.status, 0, retryRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('concurrent recovery processes racing on the same dead recover.lock never steal a live lock and leave exact mirror', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: Deterministic reclaim-window and live-lock contention + crash while holding recover.reclaim.<T>.
  {
    const dir = join(target, 'concurrent-deterministic')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-concurrent-a\n')
    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_lock')
    const ownerPath = join(dir, '.taste-amplifier-sync', 'recover.lock', 'owner.json')
    const deadToken = JSON.parse(fs.readFileSync(ownerPath, 'utf8')).token

    // Child 1 wins recover.reclaim.<deadToken>.g0 and pauses before displacing recover.lock.
    const winner1 = await spawnPausedAt(['--recover', '--target', dir], 'recover_after_reclaim_acquire')
    t.after(() => { try { winner1.child.kill('SIGKILL') } catch {} })
    const claimG0 = join(dir, '.taste-amplifier-sync', 'recover.reclaim.' + deadToken + '.g0')
    assert.ok(fs.existsSync(claimG0))

    // Child 2 concurrently attempts to take over the same dead lock and must fail without touching recover.lock.
    const loser2 = await spawnCliAsync(['--recover', '--target', dir])
    assert.equal(loser2.status, 1)
    assert.match(loser2.stderr, /active recovery takeover|concurrent recovery takeover/)
    assert.equal(JSON.parse(fs.readFileSync(ownerPath, 'utf8')).token, deadToken)

    // Kill Child 1 while holding recover.reclaim.<deadToken>.g0; Child 3 must safely claim g1 and publish new live lock.
    await winner1.kill()
    const winner3 = await spawnPausedAt(['--recover', '--target', dir], 'recover_after_lock')
    t.after(() => { try { winner3.child.kill('SIGKILL') } catch {} })
    const liveOwner3 = JSON.parse(fs.readFileSync(ownerPath, 'utf8'))
    assert.equal(liveOwner3.pid, winner3.pid)
    assert.notEqual(liveOwner3.token, deadToken)
    assert.ok(!fs.existsSync(join(dir, '.taste-amplifier-sync', 'recover.reclaim.' + deadToken + '.g1')))

    // Child 4 concurrently runs while Child 3 holds live recover.lock and must fail without stealing Child 3's lock.
    const loser4 = await spawnCliAsync(['--recover', '--target', dir])
    assert.equal(loser4.status, 1)
    assert.match(loser4.stderr, /active recovery process/)
    assert.equal(JSON.parse(fs.readFileSync(ownerPath, 'utf8')).token, liveOwner3.token)

    await winner3.kill()
    const finalSync = cli(['--target', dir])
    assert.equal(finalSync.status, 0, finalSync.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase B: Two unpaused real recovery child processes launched simultaneously on the same dead recover.lock.
  {
    const dir = join(target, 'concurrent-simultaneous')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-concurrent-b\n')
    const oldSkillHash = sha256(fs.readFileSync(join(dir, 'SKILL.md')))
    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_lock')

    const [resA, resB] = await Promise.all([
      spawnCliAsync(['--recover', '--target', dir]),
      spawnCliAsync(['--recover', '--target', dir]),
    ])
    const successes = [resA, resB].filter(r => r.status === 0)
    assert.ok(successes.length >= 1, `Expected at least one winner: A=${resA.status}(${resA.stderr}) B=${resB.status}(${resB.stderr})`)
    assertNoTransactionArtifacts(dir)
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('real child SIGKILL after unlinking .done/recover.lock/owner.json recovers cleanly via --recover and normal sync', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: SIGKILL leaving empty .done/recover.lock -> standalone --recover exits 0 and restores old version cleanly.
  {
    const dir = join(target, 'done-empty-lock-recover')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-empty-lock-a\n')
    const oldSkillHash = sha256(fs.readFileSync(join(dir, 'SKILL.md')))

    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    await spawnAndKillAt(['--recover', '--target', dir], 'done_after_lock_owner_unlink')

    assert.ok(!fs.existsSync(join(dir, '.taste-amplifier-sync')))
    const doneDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.done.'))
    assert.equal(doneDirs.length, 1)
    const emptyLock = join(dir, doneDirs[0], 'recover.lock')
    assert.ok(fs.lstatSync(emptyLock).isDirectory())
    assert.deepEqual(fs.readdirSync(emptyLock), [])

    const recoverRes = cli(['--recover', '--target', dir])
    assert.equal(recoverRes.status, 0, recoverRes.stderr)
    assertNoTransactionArtifacts(dir)
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)
  }

  // Subcase B: SIGKILL leaving empty .done/recover.lock -> normal sync exits 0 and mirrors exact 5 files.
  {
    const dir = join(target, 'done-empty-lock-sync')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-empty-lock-b\n')

    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    await spawnAndKillAt(['--recover', '--target', dir], 'done_after_lock_owner_unlink')

    const doneDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.done.'))
    assert.equal(doneDirs.length, 1)
    assert.deepEqual(fs.readdirSync(join(dir, doneDirs[0], 'recover.lock')), [])

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('real child SIGKILL at reclaim tmp-write and linkSync-before-unlink boundaries recovers cleanly with zero partial JSON', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: SIGKILL after writing recover.reclaim.tmp.<pid>.<tok> and BEFORE linkSync to g0.
  {
    const dir = join(target, 'reclaim-after-tmp')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-reclaim-tmp\n')
    const oldSkillHash = sha256(fs.readFileSync(join(dir, 'SKILL.md')))

    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_lock')
    const killed = await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_reclaim_tmp')

    const tx = join(dir, '.taste-amplifier-sync')
    const tmpFiles = fs.readdirSync(tx).filter(name => name.startsWith('recover.reclaim.tmp.' + killed.pid + '.'))
    assert.equal(tmpFiles.length, 1, 'Expected leftover reclaim tmp from killed process')
    assert.equal(fs.readdirSync(tx).filter(name => /^recover\.reclaim\.[0-9a-f]{16}\.g\d+$/.test(name)).length, 0)

    const recoverRes = cli(['--recover', '--target', dir])
    assert.equal(recoverRes.status, 0, recoverRes.stderr)
    assertNoTransactionArtifacts(dir)
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase B: SIGKILL right AFTER linkSync(tmp, g0) and BEFORE unlinkSync(tmp) (both exist with nlink === 2).
  {
    const dir = join(target, 'reclaim-after-link')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-reclaim-link\n')

    await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
    await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_lock')
    const ownerPath = join(dir, '.taste-amplifier-sync', 'recover.lock', 'owner.json')
    const deadToken = JSON.parse(fs.readFileSync(ownerPath, 'utf8')).token
    const killed = await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_reclaim_link_before_unlink')

    const tx = join(dir, '.taste-amplifier-sync')
    const g0Path = join(tx, 'recover.reclaim.' + deadToken + '.g0')
    const tmpFiles = fs.readdirSync(tx).filter(name => name.startsWith('recover.reclaim.tmp.' + killed.pid + '.'))
    assert.equal(tmpFiles.length, 1)
    assert.equal(fs.lstatSync(g0Path, { bigint: true }).nlink, 2n)
    assert.equal(JSON.parse(fs.readFileSync(g0Path, 'utf8')).pid, killed.pid)

    // Direct normal sync must advance to g1, clean dead g0 + tmp, and complete exact 5-file mirror.
    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('IPC barrier aligns two contenders seeing dead g0 so exactly one wins monotonic g1 and loser hits EEXIST without ABA', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  const dir = join(target, 'barrier-g0-to-g1')
  fs.cpSync(source, dir, { recursive: true })
  fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-barrier-aba\n')
  const oldSkillHash = sha256(fs.readFileSync(join(dir, 'SKILL.md')))

  // Create dead recover.lock (token T) AND dead recover.reclaim.<T>.g0.
  await spawnAndKillAt(['--target', dir], 'install_after_backup_skill_md')
  await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_lock')
  const tx = join(dir, '.taste-amplifier-sync')
  const ownerPath = join(tx, 'recover.lock', 'owner.json')
  const deadToken = JSON.parse(fs.readFileSync(ownerPath, 'utf8')).token
  await spawnAndKillAt(['--recover', '--target', dir], 'recover_after_reclaim_acquire')
  const g0Path = join(tx, 'recover.reclaim.' + deadToken + '.g0')
  const g1Path = join(tx, 'recover.reclaim.' + deadToken + '.g1')
  assert.ok(fs.existsSync(g0Path), 'Dead g0 reclaim marker must exist before barrier test')

  // Spawn two contenders that both pause at recover_before_reclaim_link (after scanning dead g0 and computing nextGen=1),
  // and whichever wins linkSync to g1 pauses at recover_after_reclaim_acquire while holding g1 so the loser deterministically hits EEXIST.
  const pauseSpec = 'recover_before_reclaim_link,recover_after_reclaim_acquire'
  const [cA, cB] = await Promise.all([
    spawnPausedAt(['--recover', '--target', dir], pauseSpec, { resumable: true }),
    spawnPausedAt(['--recover', '--target', dir], pauseSpec, { resumable: true }),
  ])
  t.after(() => {
    try { cA.child.kill('SIGKILL') } catch {}
    try { cB.child.kill('SIGKILL') } catch {}
  })

  // Release both contenders simultaneously at the barrier!
  const waitA = cA.nextPause('recover_after_reclaim_acquire').then(() => ({ role: 'winner', proc: cA }), () => ({ role: 'loser', proc: cA }))
  const waitB = cB.nextPause('recover_after_reclaim_acquire').then(() => ({ role: 'winner', proc: cB }), () => ({ role: 'loser', proc: cB }))
  cA.resume()
  cB.resume()
  const [resA, resB] = await Promise.all([waitA, waitB])
  const winner = resA.role === 'winner' ? resA.proc : resB.proc
  const loser = resA.role === 'loser' ? resA.proc : resB.proc
  assert.notEqual(winner.pid, loser.pid)
  assert.equal(resA.role === 'winner' ? resB.role : resA.role, 'loser', 'Exactly one contender must win g1')

  // Verify loser exited 1 with EEXIST/generation-1 contention and left winner's g1, dead g0, and recover.lock untouched.
  const loserExit = await loser.waitForExit()
  assert.equal(loserExit.status, 1)
  assert.match(loserExit.stderr, /concurrent recovery takeover.*generation 1/)
  assert.ok(fs.existsSync(g1Path), 'Winner g1 marker must remain intact')
  assert.equal(JSON.parse(fs.readFileSync(g1Path, 'utf8')).pid, winner.pid)
  assert.ok(fs.existsSync(g0Path), 'Loser must not remove dead g0')
  assert.equal(JSON.parse(fs.readFileSync(ownerPath, 'utf8')).token, deadToken)

  // Resume the sole winner; it must finish rollback and clean up g0, g1, recover.lock, and tx completely.
  winner.resume()
  const winnerExit = await winner.waitForExit()
  assert.equal(winnerExit.status, 0, winnerExit.stderr)
  assertNoTransactionArtifacts(dir)
  assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)

  // Follow-up sync produces the exact 5-file mirror with zero leftover files.
  const syncRes = cli(['--target', dir])
  assert.equal(syncRes.status, 0, syncRes.stderr)
  assertExactSourceDigests(dir, sourceFiles)
  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('real child SIGKILL immediately after mkdirSync(initDir) or state.tmp write recovers cleanly on installed target', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: SIGKILL right after mkdirSync(initDir) (empty .init) -> standalone --recover exits 0, then normal sync completes.
  {
    const dir = join(target, 'init-mkdir-recover')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-init-mkdir-a\n')
    const oldSkillHash = sha256(fs.readFileSync(join(dir, 'SKILL.md')))

    await spawnAndKillAt(['--target', dir], 'install_after_init_mkdir')
    const initDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.init.'))
    assert.equal(initDirs.length, 1)
    assert.deepEqual(fs.readdirSync(join(dir, initDirs[0])), [], 'Empty .init dir expected right after mkdirSync')
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)

    const recoverRes = cli(['--recover', '--target', dir])
    assert.equal(recoverRes.status, 0, recoverRes.stderr)
    assertNoTransactionArtifacts(dir)
    assert.equal(sha256(fs.readFileSync(join(dir, 'SKILL.md'))), oldSkillHash)

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase B: SIGKILL right after mkdirSync(initDir) -> standalone normal sync exits 0 directly.
  {
    const dir = join(target, 'init-mkdir-sync')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-init-mkdir-b\n')

    await spawnAndKillAt(['--target', dir], 'install_after_init_mkdir')
    const initDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.init.'))
    assert.equal(initDirs.length, 1)
    assert.deepEqual(fs.readdirSync(join(dir, initDirs[0])), [])

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  // Subcase C: SIGKILL right after writing state.tmp inside .init (only state.tmp present, no state.json yet) -> normal sync exits 0.
  {
    const dir = join(target, 'init-state-tmp-sync')
    fs.cpSync(source, dir, { recursive: true })
    fs.appendFileSync(join(dir, 'SKILL.md'), '\nold-init-state-tmp\n')

    await spawnAndKillAt(['--target', dir], 'install_after_init_state_tmp')
    const initDirs = fs.readdirSync(dir).filter(name => name.startsWith('.taste-amplifier-sync.init.'))
    assert.equal(initDirs.length, 1)
    assert.deepEqual(fs.readdirSync(join(dir, initDirs[0])), ['state.tmp'])

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 0, syncRes.stderr)
    assertExactSourceDigests(dir, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('unrelated non-taste-amplifier targets and mismatched-targetDir .init/.done artifacts are rejected with zero deletions', t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // Subcase A: Unrelated directory with user files + forged .init.999999.fake, empty .init.<deadPid>, and well-formed .init/.done dirs.
  {
    const foreign = join(target, 'unrelated-project')
    fs.mkdirSync(foreign, { recursive: true })
    fs.writeFileSync(join(foreign, 'important.txt'), 'do-not-touch')

    const emptyForeignInit = join(foreign, `.taste-amplifier-sync.init.${deadPid}.aaaa1111bbbb2222`)
    fs.mkdirSync(emptyForeignInit)
    const beforeEmptyInit = snapshot(foreign)
    assert.equal(cli(['--target', foreign]).status, 1)
    assert.deepEqual(snapshot(foreign), beforeEmptyInit)
    assert.equal(cli(['--recover', '--target', foreign]).status, 1)
    assert.deepEqual(snapshot(foreign), beforeEmptyInit)
    fs.rmdirSync(emptyForeignInit)

    const fakeInit = join(foreign, '.taste-amplifier-sync.init.999999.fake')
    fs.mkdirSync(fakeInit)
    fs.writeFileSync(join(fakeInit, 'state.json'), JSON.stringify({ format: 'fake' }))

    const hexInit = join(foreign, `.taste-amplifier-sync.init.${deadPid}.0123456789abcdef`)
    fs.mkdirSync(hexInit)
    const forgedState = {
      version: 1,
      format: 'taste-amplifier-sync-transaction',
      targetDir: fs.realpathSync.native(foreign),
      pid: deadPid,
      phase: 'staging',
      targetWasEmpty: true,
      originalTopLevel: [],
      originalDirs: [],
      originalFiles: {},
      newTopLevel: ['SKILL.md', 'references'],
      newDirs: ['references'],
      newFiles: Object.fromEntries([...sourceFiles].map(([k, v]) => [k, sha256(v)])),
    }
    fs.writeFileSync(join(hexInit, 'state.json'), JSON.stringify(forgedState, null, 2) + '\n')

    const hexDone = join(foreign, `.taste-amplifier-sync.done.${deadPid}.fedcba9876543210`)
    fs.mkdirSync(hexDone)
    fs.writeFileSync(join(hexDone, 'state.json'), JSON.stringify({ ...forgedState, phase: 'cleanup' }, null, 2) + '\n')

    const beforeWithFake = snapshot(foreign)
    assert.equal(cli(['--target', foreign]).status, 1)
    assert.deepEqual(snapshot(foreign), beforeWithFake)
    assert.equal(cli(['--recover', '--target', foreign]).status, 1)
    assert.deepEqual(snapshot(foreign), beforeWithFake)

    // Remove the invalid .fake name to prove verifyTargetOwnershipForRecovery still blocks valid-named .init/.done.
    fs.rmSync(fakeInit, { recursive: true })
    const beforeHexOnly = snapshot(foreign)
    const syncForeign = cli(['--target', foreign])
    assert.equal(syncForeign.status, 1)
    assert.match(syncForeign.stderr, /must identify/)
    assert.deepEqual(snapshot(foreign), beforeHexOnly)
    const recoverForeign = cli(['--recover', '--target', foreign])
    assert.equal(recoverForeign.status, 1)
    assert.match(recoverForeign.stderr, /must identify/)
    assert.deepEqual(snapshot(foreign), beforeHexOnly)
  }

  // Subcase B: Valid taste-amplifier target with .init containing unexpected user file or mismatched-targetDir .init/.done is refused untouched.
  {
    const dir = join(target, 'mismatched-target-dir')
    const other = join(target, 'elsewhere')
    fs.cpSync(source, dir, { recursive: true })
    fs.mkdirSync(other, { recursive: true })

    const unexpectedInit = join(dir, `.taste-amplifier-sync.init.${deadPid}.9988776655443322`)
    fs.mkdirSync(unexpectedInit)
    fs.writeFileSync(join(unexpectedInit, 'notes.txt'), 'keep-me')
    const beforeUnexpected = snapshot(dir)
    assert.equal(cli(['--target', dir]).status, 1)
    assert.deepEqual(snapshot(dir), beforeUnexpected)
    assert.equal(cli(['--recover', '--target', dir]).status, 1)
    assert.deepEqual(snapshot(dir), beforeUnexpected)
    fs.rmSync(unexpectedInit, { recursive: true })

    const wrongState = buildCrashedState(dir, sourceFiles, 'staging', deadPid, other)
    const wrongInit = join(dir, `.taste-amplifier-sync.init.${deadPid}.1122334455667788`)
    fs.mkdirSync(wrongInit)
    fs.writeFileSync(join(wrongInit, 'state.json'), JSON.stringify(wrongState, null, 2) + '\n')
    const beforeInit = snapshot(dir)
    const resInitSync = cli(['--target', dir])
    assert.equal(resInitSync.status, 1)
    assert.match(resInitSync.stderr, /targetDir mismatch/)
    assert.deepEqual(snapshot(dir), beforeInit)
    const resInitRecover = cli(['--recover', '--target', dir])
    assert.equal(resInitRecover.status, 1)
    assert.match(resInitRecover.stderr, /targetDir mismatch/)
    assert.deepEqual(snapshot(dir), beforeInit)
    fs.rmSync(wrongInit, { recursive: true })

    const wrongDone = join(dir, `.taste-amplifier-sync.done.${deadPid}.8877665544332211`)
    fs.mkdirSync(wrongDone)
    fs.writeFileSync(join(wrongDone, 'state.json'), JSON.stringify({ ...wrongState, phase: 'cleanup' }, null, 2) + '\n')
    const beforeDone = snapshot(dir)
    const resDoneRecover = cli(['--recover', '--target', dir])
    assert.equal(resDoneRecover.status, 1)
    assert.match(resDoneRecover.stderr, /targetDir mismatch/)
    assert.deepEqual(snapshot(dir), beforeDone)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('unproven reserved-only targets reject empty or state.tmp-only .init with zero deletions while allowing verified state.json fresh-install recovery', async t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))

  // 1. Custom directory containing ONLY .init.<deadPid>.<hex>/state.tmp (no normal files, no SKILL.md, no state.json).
  {
    const dir = join(target, 'unproven-state-tmp-only')
    const initDir = join(dir, `.taste-amplifier-sync.init.${deadPid}.aaaa2222bbbb3333`)
    fs.mkdirSync(initDir, { recursive: true })
    const tmpPath = join(initDir, 'state.tmp')
    const payload = Buffer.from('unverified-partial-temp-payload')
    fs.writeFileSync(tmpPath, payload)
    const before = snapshot(dir)

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 1)
    assert.match(syncRes.stderr, /missing state\.json/)
    assert.deepEqual(snapshot(dir), before)
    assert.deepEqual(fs.readFileSync(tmpPath), payload)

    const recoverRes = cli(['--recover', '--target', dir])
    assert.equal(recoverRes.status, 1)
    assert.match(recoverRes.stderr, /missing state\.json/)
    assert.deepEqual(snapshot(dir), before)
    assert.deepEqual(fs.readFileSync(tmpPath), payload)
  }

  // 2. Custom directory containing ONLY an empty .init.<deadPid>.<hex> (and separately empty .done.<deadPid>.<hex>).
  {
    const dir = join(target, 'unproven-empty-init-only')
    fs.mkdirSync(join(dir, `.taste-amplifier-sync.init.${deadPid}.cccc4444dddd5555`), { recursive: true })
    const before = snapshot(dir)

    const syncRes = cli(['--target', dir])
    assert.equal(syncRes.status, 1)
    assert.match(syncRes.stderr, /missing state\.json/)
    assert.deepEqual(snapshot(dir), before)

    const recoverRes = cli(['--recover', '--target', dir])
    assert.equal(recoverRes.status, 1)
    assert.match(recoverRes.stderr, /missing state\.json/)
    assert.deepEqual(snapshot(dir), before)

    const dirEmptyDone = join(target, 'unproven-empty-done-only')
    fs.mkdirSync(join(dirEmptyDone, `.taste-amplifier-sync.done.${deadPid}.eeee6666ffff7777`), { recursive: true })
    const beforeDone = snapshot(dirEmptyDone)
    assert.equal(cli(['--target', dirEmptyDone]).status, 1)
    assert.deepEqual(snapshot(dirEmptyDone), beforeDone)
    assert.equal(cli(['--recover', '--target', dirEmptyDone]).status, 1)
    assert.deepEqual(snapshot(dirEmptyDone), beforeDone)
  }

  // 3. Positive control: fresh install into empty directory killed after state.json written inside .init
  //    (target contains ONLY .init with verified canonical targetDir state.json) -> --recover and normal sync both succeed.
  {
    const dirA = join(target, 'fresh-init-verified-recover')
    fs.mkdirSync(dirA, { recursive: true })
    await spawnAndKillAt(['--target', dirA], 'install_after_init_prepare')
    const initDirsA = fs.readdirSync(dirA)
    assert.equal(initDirsA.length, 1)
    assert.match(initDirsA[0], /^\.taste-amplifier-sync\.init\./)
    assert.ok(fs.existsSync(join(dirA, initDirsA[0], 'state.json')))

    const recoverRes = cli(['--recover', '--target', dirA])
    assert.equal(recoverRes.status, 0, recoverRes.stderr)
    assert.deepEqual(fs.readdirSync(dirA), [])
    const syncAfterRecover = cli(['--target', dirA])
    assert.equal(syncAfterRecover.status, 0, syncAfterRecover.stderr)
    assertExactSourceDigests(dirA, sourceFiles)

    const dirB = join(target, 'fresh-init-verified-sync')
    fs.mkdirSync(dirB, { recursive: true })
    await spawnAndKillAt(['--target', dirB], 'install_after_init_prepare')
    const directSync = cli(['--target', dirB])
    assert.equal(directSync.status, 0, directSync.stderr)
    assertExactSourceDigests(dirB, sourceFiles)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})

test('two-phase aux validation deletes nothing when a lexically earlier valid .init or .done precedes an invalid empty .init', t => {
  const { target, sentinel } = fixture(t)
  const sourceFiles = verifySkill()
  const neighborBefore = snapshot(dirname(sentinel))
  const newFiles = Object.fromEntries([...sourceFiles].map(([k, v]) => [k, sha256(v)]))

  const makeValidEmptyState = (dir, phase) => ({
    version: 1,
    format: 'taste-amplifier-sync-transaction',
    targetDir: fs.realpathSync.native(dir),
    pid: deadPid,
    phase,
    targetWasEmpty: true,
    originalTopLevel: [],
    originalDirs: [],
    originalFiles: {},
    newTopLevel: ['SKILL.md', 'references'],
    newDirs: ['references'],
    newFiles,
  })

  // Case 1: Lexically earlier valid .init (token 0000...) + lexically later empty .init (token ffff...) on unproven target.
  for (const mode of ['sync', 'recover']) {
    const dir = join(target, 'two-phase-init-before-empty-' + mode)
    fs.mkdirSync(dir, { recursive: true })
    const validInit = join(dir, `.taste-amplifier-sync.init.${deadPid}.0000000000000001`)
    const emptyInit = join(dir, `.taste-amplifier-sync.init.${deadPid}.ffffffffffffffff`)
    fs.mkdirSync(validInit)
    fs.writeFileSync(join(validInit, 'state.json'), JSON.stringify(makeValidEmptyState(dir, 'staging'), null, 2) + '\n')
    fs.mkdirSync(emptyInit)

    assert.equal(fs.readdirSync(dir).length, 2)
    const before = snapshot(dir)
    const res = mode === 'sync' ? cli(['--target', dir]) : cli(['--recover', '--target', dir])
    assert.equal(res.status, 1)
    assert.match(res.stderr, /missing state\.json/)
    assert.equal(fs.readdirSync(dir).length, 2)
    assert.deepEqual(snapshot(dir), before)
  }

  // Case 2: Lexically earlier valid .done (".done." < ".init.") + lexically later empty .init on unproven target.
  for (const mode of ['sync', 'recover']) {
    const dir = join(target, 'two-phase-done-before-empty-' + mode)
    fs.mkdirSync(dir, { recursive: true })
    const validDone = join(dir, `.taste-amplifier-sync.done.${deadPid}.0000000000000002`)
    const emptyInit = join(dir, `.taste-amplifier-sync.init.${deadPid}.fffffffffffffffe`)
    fs.mkdirSync(validDone)
    fs.writeFileSync(join(validDone, 'state.json'), JSON.stringify(makeValidEmptyState(dir, 'cleanup'), null, 2) + '\n')
    fs.mkdirSync(emptyInit)

    assert.equal(fs.readdirSync(dir).length, 2)
    const before = snapshot(dir)
    const res = mode === 'sync' ? cli(['--target', dir]) : cli(['--recover', '--target', dir])
    assert.equal(res.status, 1)
    assert.match(res.stderr, /missing state\.json/)
    assert.equal(fs.readdirSync(dir).length, 2)
    assert.deepEqual(snapshot(dir), before)
  }

  // Case 3: Valid .init alongside an invalid active .taste-amplifier-sync (unexpected entry) also deletes nothing.
  for (const mode of ['sync', 'recover']) {
    const dir = join(target, 'two-phase-init-with-bad-tx-' + mode)
    fs.cpSync(source, dir, { recursive: true })
    const validInitState = buildCrashedState(dir, sourceFiles, 'staging', deadPid, dir)
    const validInit = join(dir, `.taste-amplifier-sync.init.${deadPid}.0000000000000003`)
    fs.mkdirSync(validInit)
    fs.writeFileSync(join(validInit, 'state.json'), JSON.stringify(validInitState, null, 2) + '\n')
    const badTx = join(dir, '.taste-amplifier-sync')
    fs.mkdirSync(badTx)
    fs.writeFileSync(join(badTx, 'unexpected.txt'), 'keep')

    const before = snapshot(dir)
    const res = mode === 'sync' ? cli(['--target', dir]) : cli(['--recover', '--target', dir])
    assert.equal(res.status, 1)
    assert.match(res.stderr, /unexpected entry unexpected\.txt/)
    assert.deepEqual(snapshot(dir), before)
  }

  assert.deepEqual(snapshot(dirname(sentinel)), neighborBefore)
})
