import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { repository, source, verifySkill } from './verify-agent-skill.mjs'

const home = homedir()
const defaultTarget = join(home, '.agents', 'skills', 'taste-amplifier')
const transactionName = '.taste-amplifier-sync'
const transactionFormat = 'taste-amplifier-sync-transaction'
const recoveryLockFormat = 'taste-amplifier-sync-recovery-lock'
const recoveryReclaimFormat = 'taste-amplifier-sync-recovery-reclaim'
const transactionVersion = 1
const stateFileName = 'state.json'
const stateTempName = 'state.tmp'
const recoveryLockName = 'recover.lock'
const recoveryOwnerFile = 'owner.json'
const initDirPattern = /^\.taste-amplifier-sync\.init\.(\d+)\.([0-9a-f]{16})$/
const doneDirPattern = /^\.taste-amplifier-sync\.done\.(\d+)\.([0-9a-f]{16})$/
const recoverTempPattern = /^recover\.(?:tmp|stale)\.(\d+)\.([0-9a-f]{16})$/
const recoverReclaimPattern = /^recover\.reclaim\.([0-9a-f]{16})\.g(0|[1-9]\d*)$/
const recoverReclaimTempPattern = /^recover\.reclaim\.tmp\.(\d+)\.([0-9a-f]{16})$/
const allowedTxFixedChildren = new Set([stateFileName, stateTempName, 'new', 'original', recoveryLockName])
const stat = path => fs.lstatSync(path, { throwIfNoEntry: false, bigint: true })
const sameFile = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const makeToken = () => randomBytes(8).toString('hex')

const usageText = [
  'Usage: node scripts/sync-agent-skill.mjs [--dry-run] [--recover] [--target <directory>] [--help]',
  '',
  'Mirrors skills/taste-amplifier to the default target (~/.agents/skills/taste-amplifier) or a custom --target directory.',
  'Both default and custom targets perform an exact mirror and delete all extra entries in the target directory, including locally added files.',
  '',
  'Options:',
  '  --dry-run             Preview planned additions, updates, and deletions (or recovery action) without modifying files',
  '  --recover             Validate and recover an interrupted sync transaction (roll back incomplete swap or finish cleanup)',
  '  --target <directory>  Sync to a custom target directory instead of ~/.agents/skills/taste-amplifier',
  '  --help, -h            Show this help message',
].join('\n')

// Test-only IPC pause/barrier hook: only active when spawned by a test runner with a Node IPC channel.
// Never creates or truncates any file on disk.
function pauseForCrashTest(point) {
  if (typeof process.send !== 'function') return
  const targetSpec = process.env.TASTE_SYNC_TEST_PAUSE_AT
  if (!targetSpec) return
  const targets = targetSpec.split(',')
  if (!targets.includes(point)) return
  process.send({ pausedAt: point, pid: process.pid })
  if (process.env.TASTE_SYNC_TEST_RESUME_ON_STDIN === '1') {
    const buf = Buffer.alloc(1)
    const n = fs.readSync(0, buf, 0, 1, null)
    if (n > 0) return
  }
  const waiter = new Int32Array(new SharedArrayBuffer(4))
  Atomics.wait(waiter, 0, 0, 30_000)
  throw new Error('Test crash hook timed out waiting for termination at ' + point)
}

function isSyncAuxDirName(name) {
  return initDirPattern.test(name) || doneDirPattern.test(name)
}

function isReservedTxName(name) {
  const lower = name.toLowerCase()
  return lower === transactionName || lower.startsWith(transactionName + '.')
}

function contains(parent, path) {
  const rel = relative(parent, path)
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)
}

function ancestors(path) {
  const paths = [path]
  while (dirname(path) !== path) {
    path = dirname(path)
    paths.push(path)
  }
  return paths.reverse()
}

function safeName(name) {
  assert.ok(name && name !== '.' && name !== '..' && !/^(?:\.git|\.ssh|taste-research)$/i.test(name), 'Protected path component: ' + name)
  if (process.platform === 'win32') {
    assert.doesNotMatch(name, /[<>:"|?*\x00-\x1f]|[. ]$|^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³])(?:\.|$)/i,
      'Invalid or aliased Windows path component: ' + name)
  }
}

function safeRelativePath(rel) {
  assert.ok(typeof rel === 'string' && rel.length > 0 && !rel.startsWith('/') && !rel.endsWith('/') && !rel.includes('\\'),
    'Invalid transaction relative path: ' + rel)
  const segments = rel.split('/')
  for (const segment of segments) {
    safeName(segment)
    assert.ok(!isReservedTxName(segment), 'Transaction path cannot reference transaction directory: ' + rel)
  }
  return segments
}

// Inspect every existing component without following symbolic links or junctions.
// Native canonical paths also reveal alternate spellings (including Windows short names).
// Normal skill/target files enforce strict nlink === 1; maxLinks = 2n is only used for
// internal recover.reclaim.* linkSync markers during atomic link-then-unlink publication.
function inspect(path, maxLinks = 1n) {
  let info
  for (const part of ancestors(path)) {
    info = stat(part)
    if (!info) return undefined
    assert.ok(!info.isSymbolicLink() && (info.isDirectory() || info.isFile()), 'Linked or special path: ' + part)
    assert.equal(relative(part, fs.realpathSync.native(part)), '', 'Aliased path: ' + part)
    if (part !== path) assert.ok(info.isDirectory(), 'Expected directory: ' + part)
  }
  if (info.isFile()) assert.ok(info.nlink >= 1n && info.nlink <= maxLinks, 'Hard-linked target file: ' + path)
  return info
}

function targetPath(input) {
  assert.ok(typeof input === 'string' && input.trim(), 'Empty target')
  const windows = process.platform === 'win32'
  if (windows) assert.doesNotMatch(input, /^(?:[\\/]{2}|[a-z]:(?![\\/]))/i, 'Use a local directory path')
  for (const part of input.slice(parse(input).root.length).split(windows ? /[\\/]/ : '/')) {
    if (part && part !== '.') safeName(part)
  }
  const target = resolve(input)
  const parts = ancestors(target)
  for (const part of parts.slice(1)) safeName(basename(part))
  const skills = dirname(defaultTarget)
  const protectedPaths = [home, repository, process.cwd(), tmpdir(), skills, source]
  assert.ok(!protectedPaths.some(path => contains(target, path)) && !contains(source, target), 'Protected or overlapping target: ' + target)
  assert.ok(!contains(skills, target) || relative(defaultTarget, target) === '', 'Protected global skills directory: ' + target)
  assert.doesNotMatch(basename(target), /^(?:skills|\.agents|\.codex|\.ssh|\.config|node_modules)$/i, 'Protected target: ' + target)
  const userFolders = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'AppData', 'Library']
  assert.ok(!userFolders.some(name => relative(join(home, name), target) === ''), 'Protected user folder: ' + target)
  // Include the working directory in this check even on a drive different from the source.
  assert.notEqual(target, parse(target).root, 'Refusing filesystem root')
  const info = inspect(target)
  assert.ok(!info || info.isDirectory(), 'Target must be a directory')
  // Device/inode identity catches aliases even on case-insensitive POSIX mounts.
  const protectedIds = protectedPaths.flatMap(path => ancestors(path).map(stat)).filter(Boolean)
  assert.ok(!protectedIds.some(id => sameFile(info, id)), 'Directory aliases a protected target')
  const forbiddenTrees = [source, join(skills, 'taste-research')].map(stat).filter(Boolean)
  assert.ok(!parts.some(part => forbiddenTrees.some(id => sameFile(stat(part), id))), 'Inside a protected skill tree')
  return target
}

// A Linux bind mount can have the same device number as its parent and appear
// ordinary to both lstat and realpath. Refuse aliased mount roots along the target
// path and any nested mount that a cleanup would otherwise traverse.
function checkMounts(target) {
  if (process.platform !== 'linux') return
  const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').trim().split('\n').map(line => {
    const [, , device, root, mount] = line.split(' ')
    const decode = text => text.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)))
    return { device, root: decode(root), path: decode(mount) }
  })
  for (const mount of mounts) {
    assert.ok(!contains(target, mount.path), 'Target contains a mount: ' + mount.path)
    if (mount.path === '/' || !contains(mount.path, target)) continue
    assert.ok(!mounts.some(other => other !== mount && other.device === mount.device && contains(other.root, mount.root)),
      'Target reached through an aliased mount: ' + mount.path)
  }
}

function scan(root, omitTransaction = false, expectedDev = undefined) {
  checkMounts(root)
  const entries = new Map()
  const directory = inspect(root)
  if (!directory) return entries
  assert.ok(directory.isDirectory(), 'Expected directory: ' + root)
  const dev = expectedDev ?? directory.dev
  assert.equal(directory.dev, dev, 'Mounted tree: ' + root)
  function visit(parent, prefix) {
    for (const child of fs.readdirSync(parent).sort()) {
      if (omitTransaction && !prefix && (child === transactionName || isSyncAuxDirName(child))) continue
      safeName(child)
      assert.ok(!isReservedTxName(child), 'Unfinished sync transaction in ' + parent)
      const path = join(parent, child)
      const name = prefix + child
      const info = inspect(path)
      assert.ok(info && info.dev === dev, 'Missing entry or mounted tree: ' + path)
      entries.set(name, info)
      if (info.isDirectory()) visit(path, name + '/')
    }
  }
  visit(root, '')
  return entries
}

function hasTasteAmplifierHeader(text) {
  const header = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---(?:\n|$)/)
  const names = header?.[1].split('\n').filter(line => /^name\s*:/.test(line))
  return names?.length === 1 && names[0] === 'name: taste-amplifier'
}

function requireDedicated(target, locked = false) {
  if (!inspect(target)) return
  const populated = fs.readdirSync(target).some(name => !locked || (name !== transactionName && !isSyncAuxDirName(name)))
  if (!populated) return
  const marker = inspect(join(target, 'SKILL.md'))
  assert.ok(marker?.isFile(), 'Nonempty target must identify the taste-amplifier skill')
  assert.ok(hasTasteAmplifierHeader(fs.readFileSync(join(target, 'SKILL.md'), 'utf8')),
    'Nonempty target must identify the taste-amplifier skill')
}

function differences(target, actual, files) {
  const operations = []
  for (const [name, info] of actual) {
    if (!files.has(name) && !(name === 'references' && info.isDirectory())) operations.push('delete ' + name)
  }
  for (const [name, bytes] of files) {
    const item = actual.get(name)
    if (!item) operations.push('add ' + name)
    else if (!item.isFile() || !fs.readFileSync(join(target, name)).equals(bytes)) operations.push('update ' + name)
  }
  return operations
}

function stable(before, after, moved = false) {
  assert.equal(after.size, before.size, 'Target changed during sync')
  for (const [name, info] of before) {
    const now = after.get(name)
    const renamed = moved && !name.includes('/')
    assert.ok(sameFile(info, now) && info.mtimeNs === now.mtimeNs && (renamed || info.ctimeNs === now.ctimeNs), 'Target changed: ' + name)
  }
}

// Never recursively remove an arbitrary path. Only delete checked entries that still
// have the identity recorded in the transaction. Unexpected children keep a directory nonempty.
function removeKnown(directory, entries, onUnlink = undefined) {
  for (const [name, info] of [...entries].reverse()) {
    const path = join(directory, name)
    const current = inspect(path)
    assert.ok(sameFile(current, info), 'Cleanup identity changed: ' + path)
    if (current.isDirectory()) fs.rmdirSync(path)
    else {
      fs.unlinkSync(path)
      if (onUnlink) onUnlink(name)
    }
  }
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  if (pid === process.pid) return true
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function writeSyncedFileExclusive(path, data) {
  assert.ok(!inspect(path), 'File already exists: ' + path)
  const fd = fs.openSync(path, 'wx')
  try {
    fs.writeFileSync(fd, data)
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}

function buildState(target, original, files, phase) {
  const originalTopLevel = [...original.keys()].filter(name => !name.includes('/')).sort()
  const originalDirs = [...original.entries()].filter(([, info]) => info.isDirectory()).map(([name]) => name).sort()
  const originalFiles = {}
  for (const [name, info] of original) {
    if (info.isFile()) originalFiles[name] = sha256(fs.readFileSync(join(target, name)))
  }
  const newFiles = {}
  for (const [name, bytes] of files) newFiles[name] = sha256(bytes)
  return {
    version: transactionVersion,
    format: transactionFormat,
    targetDir: fs.realpathSync.native(target),
    pid: process.pid,
    phase,
    targetWasEmpty: original.size === 0,
    originalTopLevel,
    originalDirs,
    originalFiles,
    newTopLevel: ['SKILL.md', 'references'],
    newDirs: ['references'],
    newFiles,
  }
}

function validateManifestSet(topLevel, dirs, files, label) {
  assert.ok(Array.isArray(topLevel) && Array.isArray(dirs), label + ' lists must be arrays')
  assert.ok(files && typeof files === 'object' && !Array.isArray(files), label + ' files must be an object')
  const topSet = new Set()
  for (const name of topLevel) {
    const segments = safeRelativePath(name)
    assert.equal(segments.length, 1, label + ' top-level entry must not contain /: ' + name)
    assert.ok(!topSet.has(name), 'Duplicate ' + label + ' top-level entry: ' + name)
    topSet.add(name)
  }
  const dirSet = new Set()
  for (const name of dirs) {
    const segments = safeRelativePath(name)
    assert.ok(!dirSet.has(name), 'Duplicate ' + label + ' dir: ' + name)
    assert.ok(topSet.has(segments[0]), label + ' dir missing top-level entry: ' + name)
    dirSet.add(name)
  }
  const fileMap = new Map()
  for (const [name, digest] of Object.entries(files)) {
    const segments = safeRelativePath(name)
    assert.ok(!dirSet.has(name), label + ' path cannot be both file and dir: ' + name)
    assert.ok(topSet.has(segments[0]), label + ' file missing top-level entry: ' + name)
    assert.ok(typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest), label + ' invalid sha256 for ' + name)
    for (let i = 1; i < segments.length; i++) {
      assert.ok(dirSet.has(segments.slice(0, i).join('/')), label + ' missing parent dir for ' + name)
    }
    fileMap.set(name, digest)
  }
  for (const dir of dirSet) {
    const segments = dir.split('/')
    for (let i = 1; i < segments.length; i++) {
      assert.ok(dirSet.has(segments.slice(0, i).join('/')), label + ' missing ancestor dir for ' + dir)
    }
  }
  for (const top of topSet) {
    assert.ok(dirSet.has(top) !== fileMap.has(top), label + ' top-level entry must be either file or dir: ' + top)
  }
  return { topSet, dirSet, fileMap }
}

function parseTransactionState(raw, expectedTargetDir) {
  let state
  try {
    state = JSON.parse(raw)
  } catch (error) {
    throw new Error('Unfinished sync transaction has malformed state.json: ' + error.message)
  }
  assert.ok(state && typeof state === 'object' && !Array.isArray(state), 'Invalid transaction state object')
  assert.equal(state.version, transactionVersion, 'Unsupported transaction version')
  assert.equal(state.format, transactionFormat, 'Unsupported transaction format')
  assert.ok(typeof state.targetDir === 'string' && state.targetDir.length > 0, 'Missing transaction targetDir')
  if (expectedTargetDir !== undefined) {
    assert.equal(relative(expectedTargetDir, state.targetDir), '', 'Transaction targetDir mismatch')
  }
  assert.ok(['staging', 'swapping', 'cleanup'].includes(state.phase), 'Unsupported transaction phase: ' + state.phase)
  assert.equal(typeof state.targetWasEmpty, 'boolean', 'Invalid targetWasEmpty flag')
  assert.ok(state.pid === null || (Number.isInteger(state.pid) && state.pid > 0), 'Invalid transaction pid')
  const original = validateManifestSet(state.originalTopLevel, state.originalDirs, state.originalFiles, 'original')
  const incoming = validateManifestSet(state.newTopLevel, state.newDirs, state.newFiles, 'new')
  assert.deepEqual([...incoming.topSet].sort(), ['SKILL.md', 'references'], 'Invalid newTopLevel manifest')
  assert.deepEqual([...incoming.dirSet].sort(), ['references'], 'Invalid newDirs manifest')
  assert.ok(incoming.fileMap.has('SKILL.md'), 'Transaction newFiles missing SKILL.md')
  if (state.targetWasEmpty) {
    assert.equal(original.topSet.size, 0, 'Empty target transaction cannot list original entries')
  } else {
    assert.ok(original.topSet.has('SKILL.md') && original.fileMap.has('SKILL.md'),
      'Nonempty target transaction must record SKILL.md')
  }
  return { state, original, incoming }
}

function parseRecoveryOwner(raw) {
  let owner
  try {
    owner = JSON.parse(raw)
  } catch (error) {
    throw new Error('Recovery lock has malformed owner.json: ' + error.message)
  }
  assert.ok(owner && typeof owner === 'object' && !Array.isArray(owner), 'Invalid recovery lock object')
  assert.equal(owner.version, transactionVersion, 'Unsupported recovery lock version')
  assert.equal(owner.format, recoveryLockFormat, 'Unsupported recovery lock format')
  assert.ok(Number.isInteger(owner.pid) && owner.pid > 0, 'Invalid recovery lock pid')
  assert.ok(typeof owner.token === 'string' && /^[0-9a-f]{16}$/.test(owner.token), 'Invalid recovery lock token')
  assert.ok(typeof owner.startedAt === 'string' && owner.startedAt.length > 0, 'Invalid recovery lock timestamp')
  return owner
}

function parseRecoveryReclaim(raw, expectedTargetToken, expectedGeneration) {
  let reclaim
  try {
    reclaim = JSON.parse(raw)
  } catch (error) {
    throw new Error('Recovery reclaim marker has malformed JSON: ' + error.message)
  }
  assert.ok(reclaim && typeof reclaim === 'object' && !Array.isArray(reclaim), 'Invalid recovery reclaim object')
  assert.equal(reclaim.version, transactionVersion, 'Unsupported recovery reclaim version')
  assert.equal(reclaim.format, recoveryReclaimFormat, 'Unsupported recovery reclaim format')
  assert.ok(typeof reclaim.targetToken === 'string' && /^[0-9a-f]{16}$/.test(reclaim.targetToken), 'Invalid recovery reclaim targetToken')
  if (expectedTargetToken !== undefined) {
    assert.equal(reclaim.targetToken, expectedTargetToken, 'Recovery reclaim targetToken mismatch')
  }
  assert.ok(Number.isSafeInteger(reclaim.generation) && reclaim.generation >= 0, 'Invalid recovery reclaim generation')
  if (expectedGeneration !== undefined) {
    assert.equal(reclaim.generation, expectedGeneration, 'Recovery reclaim generation mismatch')
  }
  assert.ok(Number.isInteger(reclaim.pid) && reclaim.pid > 0, 'Invalid recovery reclaim pid')
  assert.ok(typeof reclaim.token === 'string' && /^[0-9a-f]{16}$/.test(reclaim.token), 'Invalid recovery reclaim token')
  assert.ok(typeof reclaim.startedAt === 'string' && reclaim.startedAt.length > 0, 'Invalid recovery reclaim timestamp')
  return reclaim
}

function inspectRecoveryLockDir(lockPath, expectedDev, allowEmpty = false) {
  const info = inspect(lockPath)
  assert.ok(info?.isDirectory() && info.dev === expectedDev, 'Invalid recovery lock directory: ' + lockPath)
  const children = fs.readdirSync(lockPath).sort()
  if (children.length === 0) {
    assert.ok(allowEmpty, 'Recovery lock missing owner metadata: ' + lockPath)
    return { info, owner: null, hasOwnerFile: false }
  }
  assert.deepEqual(children, [recoveryOwnerFile], 'Unexpected entry in recovery lock: ' + lockPath)
  const ownerPath = join(lockPath, recoveryOwnerFile)
  const ownerInfo = inspect(ownerPath)
  assert.ok(ownerInfo?.isFile() && ownerInfo.dev === expectedDev, 'Invalid recovery lock owner file: ' + ownerPath)
  const raw = fs.readFileSync(ownerPath, 'utf8')
  if (allowEmpty && !raw.trim()) return { info, owner: null, hasOwnerFile: true }
  return { info, owner: parseRecoveryOwner(raw), hasOwnerFile: true }
}

function removeRecoveryLockDir(lockPath, expectedDev, onOwnerUnlinked = undefined) {
  const { hasOwnerFile } = inspectRecoveryLockDir(lockPath, expectedDev, true)
  if (hasOwnerFile) {
    fs.unlinkSync(join(lockPath, recoveryOwnerFile))
    if (onOwnerUnlinked) onOwnerUnlinked()
  }
  fs.rmdirSync(lockPath)
}

function topLevelOf(entries) {
  return new Set([...entries.keys()].filter(name => !name.includes('/')))
}

function verifySubtreeExact(root, entries, topName, manifest) {
  const expectedDirs = new Set([...manifest.dirSet].filter(name => name === topName || name.startsWith(topName + '/')))
  const expectedFiles = new Map([...manifest.fileMap].filter(([name]) => name === topName || name.startsWith(topName + '/')))
  const actual = [...entries.entries()].filter(([name]) => name === topName || name.startsWith(topName + '/'))
  assert.equal(actual.length, expectedDirs.size + expectedFiles.size, 'Transaction entry count mismatch for ' + topName)
  for (const [name, info] of actual) {
    if (expectedDirs.has(name)) {
      assert.ok(info.isDirectory(), 'Expected directory in transaction: ' + name)
    } else if (expectedFiles.has(name)) {
      assert.ok(info.isFile(), 'Expected file in transaction: ' + name)
      const bytes = fs.readFileSync(join(root, name))
      assert.equal(sha256(bytes), expectedFiles.get(name), 'Transaction digest mismatch for ' + name)
    } else {
      assert.fail('Unexpected entry in transaction subtree: ' + name)
    }
  }
}

function verifySubset(root, entries, manifest, checkDigests) {
  for (const [name, info] of entries) {
    if (manifest.dirSet.has(name)) {
      assert.ok(info.isDirectory(), 'Expected directory in transaction subset: ' + name)
    } else if (manifest.fileMap.has(name)) {
      assert.ok(info.isFile(), 'Expected file in transaction subset: ' + name)
      if (checkDigests) {
        const bytes = fs.readFileSync(join(root, name))
        assert.equal(sha256(bytes), manifest.fileMap.get(name), 'Transaction subset digest mismatch for ' + name)
      }
    } else {
      assert.fail('Unexpected entry in transaction subset: ' + name)
    }
  }
}

function verifySkillMarker(root, expectedDigest) {
  const path = join(root, 'SKILL.md')
  const info = inspect(path)
  assert.ok(info?.isFile(), 'Transaction SKILL.md missing at ' + path)
  const bytes = fs.readFileSync(path)
  assert.equal(sha256(bytes), expectedDigest, 'Transaction SKILL.md digest mismatch at ' + path)
  assert.ok(hasTasteAmplifierHeader(bytes.toString('utf8')), 'Transaction SKILL.md must identify the taste-amplifier skill')
}

// Classify target ownership BEFORE cleaning any .init/.done artifact:
// - 'empty': completely empty directory (0 entries, fresh install)
// - 'verified_installation': valid taste-amplifier SKILL.md, or verified active tx/state.json for canonical targetDir
// - 'unproven_reserved_only': no non-transaction entries, no SKILL.md, no verified active tx (only .init/.done present);
//   callers MUST NOT skip state.json validation in this state.
// Any other nonempty directory fails immediately with zero modifications.
function verifyTargetOwnershipForRecovery(directory, targetId, canonicalTargetDir) {
  const entries = fs.readdirSync(directory)
  if (entries.length === 0) return 'empty'

  const markerPath = join(directory, 'SKILL.md')
  const markerInfo = inspect(markerPath)
  if (markerInfo?.isFile() && markerInfo.dev === targetId.dev) {
    if (hasTasteAmplifierHeader(fs.readFileSync(markerPath, 'utf8'))) return 'verified_installation'
  }

  const tx = join(directory, transactionName)
  const txInfo = inspect(tx)
  if (txInfo?.isDirectory() && txInfo.dev === targetId.dev) {
    const statePath = join(tx, stateFileName)
    const stateInfo = inspect(statePath)
    if (stateInfo?.isFile() && stateInfo.dev === targetId.dev) {
      const { state, original } = parseTransactionState(fs.readFileSync(statePath, 'utf8'), canonicalTargetDir)
      if (!state.targetWasEmpty) {
        const backupSkill = join(tx, 'original', 'SKILL.md')
        const backupSkillInfo = inspect(backupSkill)
        if (backupSkillInfo?.isFile() && backupSkillInfo.dev === targetId.dev) {
          verifySkillMarker(join(tx, 'original'), original.fileMap.get('SKILL.md'))
          return 'verified_installation'
        }
      } else {
        const incomingRoot = inspect(join(tx, 'new', 'SKILL.md')) ? join(tx, 'new') : directory
        const incomingSkill = join(incomingRoot, 'SKILL.md')
        const incomingInfo = inspect(incomingSkill)
        if (incomingInfo?.isFile() && incomingInfo.dev === targetId.dev &&
          hasTasteAmplifierHeader(fs.readFileSync(incomingSkill, 'utf8'))) {
          return 'verified_installation'
        }
      }
    }
  }

  const nonAux = entries.filter(name => !isReservedTxName(name))
  if (nonAux.length === 0) return 'unproven_reserved_only'

  assert.fail('Nonempty target must identify the taste-amplifier skill')
}

function cleanupInitDir(initDir, expectedDev, canonicalTargetDir, { dryRun = false, allowIncompleteOwnInit = false, allowEarlyInit = false, expectedPid = undefined } = {}) {
  const info = inspect(initDir)
  if (!info) return
  assert.ok(info.isDirectory() && info.dev === expectedDev, 'Invalid init transaction directory: ' + initDir)
  const allowedInitChildren = new Set(['new', 'original', stateFileName, stateTempName])
  const children = fs.readdirSync(initDir).sort()
  for (const child of children) {
    assert.ok(allowedInitChildren.has(child), 'Unexpected entry in init transaction directory: ' + child)
    const childPath = join(initDir, child)
    const childInfo = inspect(childPath)
    assert.ok(childInfo && childInfo.dev === expectedDev, 'Invalid entry in init transaction directory: ' + child)
    if (child === stateFileName || child === stateTempName) {
      assert.ok(childInfo.isFile(), 'Expected file in init directory: ' + child)
    } else if (child === 'original') {
      assert.ok(childInfo.isDirectory() && fs.readdirSync(childPath).length === 0, 'Unexpected content in init original directory')
    } else if (child === 'new') {
      assert.ok(childInfo.isDirectory(), 'Expected directory in init new')
      const newChildren = fs.readdirSync(childPath)
      assert.ok(newChildren.length === 0 || (newChildren.length === 1 && newChildren[0] === 'references'),
        'Unexpected content in init new directory')
      if (newChildren.length === 1) {
        const refPath = join(childPath, 'references')
        const refInfo = inspect(refPath)
        assert.ok(refInfo?.isDirectory() && refInfo.dev === expectedDev && fs.readdirSync(refPath).length === 0,
          'Unexpected content in init new/references directory')
      }
    }
  }

  // Only on a verified_installation target (proven SKILL.md or verified active tx) with a confirmed dead init PID:
  // allow an empty .init directory (killed right after mkdirSync) or a .init containing solely regular state.tmp.
  // On unproven_reserved_only targets, state.json validation is never skipped.
  const isEarlyInitInterruption = allowEarlyInit && (children.length === 0 || (children.length === 1 && children[0] === stateTempName))
  if (!allowIncompleteOwnInit && !isEarlyInitInterruption) {
    const statePath = join(initDir, stateFileName)
    const stateInfo = inspect(statePath)
    assert.ok(stateInfo?.isFile() && stateInfo.dev === expectedDev, 'Init transaction missing state.json: ' + initDir)
    const { state } = parseTransactionState(fs.readFileSync(statePath, 'utf8'), canonicalTargetDir)
    assert.equal(state.phase, 'staging', 'Init transaction must be in staging phase')
    if (expectedPid !== undefined) assert.equal(state.pid, expectedPid, 'Init transaction pid mismatch')
    assert.ok(!isProcessAlive(state.pid), 'Init transaction belongs to active sync process (pid ' + state.pid + ')')
  }
  if (dryRun) return
  const refPath = join(initDir, 'new', 'references')
  if (inspect(refPath)) fs.rmdirSync(refPath)
  for (const dir of ['new', 'original']) {
    const dirPath = join(initDir, dir)
    if (inspect(dirPath)) fs.rmdirSync(dirPath)
  }
  for (const file of [stateTempName, stateFileName]) {
    const filePath = join(initDir, file)
    if (inspect(filePath)) fs.unlinkSync(filePath)
  }
  fs.rmdirSync(initDir)
}

function cleanupRetiredDir(doneDir, expectedDev, canonicalTargetDir, { dryRun = false, allowCurrentPid = false, allowEmptyDone = true } = {}) {
  const info = inspect(doneDir)
  if (!info) return
  assert.ok(info.isDirectory() && info.dev === expectedDev, 'Invalid retired transaction directory: ' + doneDir)
  const children = fs.readdirSync(doneDir).sort()
  if (children.length === 0) {
    assert.ok(allowEmptyDone, 'Retired transaction missing state.json: ' + doneDir)
    if (!dryRun) fs.rmdirSync(doneDir)
    return
  }
  const recoverTemps = []
  const reclaimFiles = []
  const reclaimTempFiles = []
  for (const child of children) {
    if (allowedTxFixedChildren.has(child)) continue
    const tempMatch = recoverTempPattern.exec(child)
    if (tempMatch) {
      const tempPid = Number(tempMatch[1])
      if (!allowCurrentPid || tempPid !== process.pid) {
        assert.ok(!isProcessAlive(tempPid), 'Active recovery artifact in retired directory (pid ' + tempPid + ')')
      }
      inspectRecoveryLockDir(join(doneDir, child), expectedDev, true)
      recoverTemps.push(child)
      continue
    }
    const reclaimMatch = recoverReclaimPattern.exec(child)
    if (reclaimMatch) {
      const filePath = join(doneDir, child)
      const fileInfo = inspect(filePath, 2n)
      assert.ok(fileInfo?.isFile() && fileInfo.dev === expectedDev, 'Invalid reclaim marker in retired directory: ' + child)
      const reclaim = parseRecoveryReclaim(fs.readFileSync(filePath, 'utf8'), reclaimMatch[1], Number(reclaimMatch[2]))
      if (!allowCurrentPid) {
        assert.ok(!isProcessAlive(reclaim.pid), 'Active recovery reclaim in retired directory (pid ' + reclaim.pid + ')')
      }
      reclaimFiles.push(child)
      continue
    }
    const reclaimTempMatch = recoverReclaimTempPattern.exec(child)
    if (reclaimTempMatch) {
      const tempPid = Number(reclaimTempMatch[1])
      const filePath = join(doneDir, child)
      const fileInfo = inspect(filePath, 2n)
      assert.ok(fileInfo?.isFile() && fileInfo.dev === expectedDev, 'Invalid reclaim temp in retired directory: ' + child)
      if (!allowCurrentPid) {
        assert.ok(!isProcessAlive(tempPid), 'Active recovery reclaim temp in retired directory (pid ' + tempPid + ')')
      }
      reclaimTempFiles.push(child)
      continue
    }
    assert.fail('Unexpected entry in retired transaction directory: ' + child)
  }

  const statePath = join(doneDir, stateFileName)
  const stateInfo = inspect(statePath)
  assert.ok(stateInfo?.isFile() && stateInfo.dev === expectedDev, 'Retired transaction missing state.json: ' + doneDir)
  const stateTmp = join(doneDir, stateTempName)
  const stateTmpInfo = inspect(stateTmp)
  assert.ok(!stateTmpInfo || (stateTmpInfo.isFile() && stateTmpInfo.dev === expectedDev), 'Invalid state.tmp in retired directory')

  const { state, original, incoming } = parseTransactionState(fs.readFileSync(statePath, 'utf8'), canonicalTargetDir)
  if (!allowCurrentPid || state.pid !== process.pid) {
    assert.ok(!isProcessAlive(state.pid), 'Retired transaction belongs to active sync process (pid ' + state.pid + ')')
  }

  // Inside a verified retired .done directory, an empty recover.lock directory (mid-cleanup after owner.json unlink)
  // is strictly checked (real dir, same device, zero children) and allowed to complete removal.
  const lockPath = join(doneDir, recoveryLockName)
  if (inspect(lockPath)) {
    const { owner } = inspectRecoveryLockDir(lockPath, expectedDev, true)
    if (owner && (!allowCurrentPid || owner.pid !== process.pid)) {
      assert.ok(!isProcessAlive(owner.pid), 'Retired transaction belongs to active recovery process (pid ' + owner.pid + ')')
    }
  }

  const fresh = join(doneDir, 'new')
  const backup = join(doneDir, 'original')
  const newEntries = inspect(fresh) ? scan(fresh, false, expectedDev) : new Map()
  const backupEntries = inspect(backup) ? scan(backup, false, expectedDev) : new Map()
  verifySubset(fresh, newEntries, incoming, false)
  verifySubset(backup, backupEntries, original, true)

  if (dryRun) return
  if (inspect(fresh)) {
    removeKnown(fresh, newEntries)
    fs.rmdirSync(fresh)
  }
  if (inspect(backup)) {
    removeKnown(backup, backupEntries)
    fs.rmdirSync(backup)
  }
  if (inspect(lockPath)) {
    removeRecoveryLockDir(lockPath, expectedDev, () => pauseForCrashTest('done_after_lock_owner_unlink'))
  }
  for (const temp of recoverTemps) removeRecoveryLockDir(join(doneDir, temp), expectedDev)
  for (const file of [...reclaimTempFiles, ...reclaimFiles]) {
    if (inspect(join(doneDir, file), 2n)) fs.unlinkSync(join(doneDir, file))
  }
  if (inspect(stateTmp)) fs.unlinkSync(stateTmp)
  // Unlink state.json last so an interrupted cleanup leaves either a verified manifest or an empty .done directory.
  fs.unlinkSync(statePath)
  fs.rmdirSync(doneDir)
}

function inspectReservedTopLevel(directory) {
  const auxDirs = []
  let hasActiveTx = false
  for (const child of fs.readdirSync(directory).sort()) {
    if (!isReservedTxName(child)) continue
    if (child === transactionName) {
      hasActiveTx = true
      continue
    }
    const initMatch = initDirPattern.exec(child)
    if (initMatch) {
      auxDirs.push({ kind: 'init', name: child, path: join(directory, child), pid: Number(initMatch[1]) })
      continue
    }
    const doneMatch = doneDirPattern.exec(child)
    if (doneMatch) {
      auxDirs.push({ kind: 'done', name: child, path: join(directory, child), pid: Number(doneMatch[1]) })
      continue
    }
    assert.fail('Unfinished sync transaction in ' + directory + ': unrecognized artifact ' + child)
  }
  return { hasActiveTx, auxDirs }
}

function hasTransactionArtifacts(directory) {
  if (!inspect(directory)) return false
  return fs.readdirSync(directory).some(name => isReservedTxName(name))
}

function validateAuxTransactionDirs(directory, targetId, canonicalTargetDir, auxDirs, ownership) {
  const allowEarlyInit = ownership === 'verified_installation'
  const allowEmptyDone = ownership === 'verified_installation'
  const verified = []
  for (const item of auxDirs) {
    assert.ok(!isProcessAlive(item.pid), 'Unfinished sync transaction in ' + directory + ': active sync process (pid ' + item.pid + ')')
    const info = inspect(item.path)
    assert.ok(info?.isDirectory() && info.dev === targetId.dev, 'Invalid auxiliary transaction directory: ' + item.path)
    if (item.kind === 'init') {
      cleanupInitDir(item.path, targetId.dev, canonicalTargetDir, { dryRun: true, allowEarlyInit, expectedPid: item.pid })
    } else {
      cleanupRetiredDir(item.path, targetId.dev, canonicalTargetDir, { dryRun: true, allowEmptyDone })
    }
    verified.push({ item, info, allowEarlyInit, allowEmptyDone })
  }
  return verified
}

function executeAuxTransactionCleanup(directory, targetId, canonicalTargetDir, verifiedAux) {
  const cleaned = []
  for (const { item, info, allowEarlyInit, allowEmptyDone } of verifiedAux) {
    checkMounts(directory)
    assert.ok(sameFile(inspect(directory), targetId), 'Target directory identity changed during cleanup')
    assert.ok(!isProcessAlive(item.pid), 'Unfinished sync transaction in ' + directory + ': active sync process (pid ' + item.pid + ')')
    const current = inspect(item.path)
    assert.ok(sameFile(current, info), 'Auxiliary transaction directory identity changed: ' + item.path)
    if (item.kind === 'init') {
      cleanupInitDir(item.path, targetId.dev, canonicalTargetDir, { dryRun: false, allowEarlyInit, expectedPid: item.pid })
    } else {
      cleanupRetiredDir(item.path, targetId.dev, canonicalTargetDir, { dryRun: false, allowEmptyDone })
    }
    cleaned.push(item.name)
  }
  return cleaned
}

export function recoverTransaction(target, { dryRun = false } = {}) {
  const directory = targetPath(target)
  checkMounts(directory)
  const targetId = inspect(directory)
  if (!targetId) return null

  const { hasActiveTx, auxDirs } = inspectReservedTopLevel(directory)
  if (!hasActiveTx && auxDirs.length === 0) return null

  const canonicalTargetDir = fs.realpathSync.native(directory)
  // Always classify and prove target ownership BEFORE touching or deleting any .init/.done artifact.
  const ownership = verifyTargetOwnershipForRecovery(directory, targetId, canonicalTargetDir)

  // Phase 1 (read-only): validate ALL .init/.done auxiliary directories before deleting anything.
  const verifiedAux = validateAuxTransactionDirs(directory, targetId, canonicalTargetDir, auxDirs, ownership)
  const tx = join(directory, transactionName)
  const txId = inspect(tx)
  if (!txId) {
    if (!verifiedAux.length) return null
    // Phase 2: re-check directory identity and dead PIDs, then delete only after every entry passed Phase 1.
    const cleanedAux = dryRun
      ? verifiedAux.map(({ item }) => item.name)
      : executeAuxTransactionCleanup(directory, targetId, canonicalTargetDir, verifiedAux)
    const summary = (dryRun ? 'would ' : '') + 'clean interrupted transaction artifacts (' + cleanedAux.join(', ') + ')'
    return { action: 'cleanup-artifact', phase: 'artifact', summary, cleanedAux }
  }
  assert.ok(txId.isDirectory() && txId.dev === targetId.dev, 'Unfinished sync transaction is invalid in ' + directory)

  const txChildren = fs.readdirSync(tx).sort()
  const staleRecoverTemps = []
  const deadReclaims = []
  const deadReclaimTemps = []
  for (const child of txChildren) {
    if (allowedTxFixedChildren.has(child)) continue
    const tempMatch = recoverTempPattern.exec(child)
    if (tempMatch) {
      const tempPid = Number(tempMatch[1])
      assert.ok(!isProcessAlive(tempPid), 'Unfinished sync transaction in ' + directory + ': active recovery process (pid ' + tempPid + ')')
      inspectRecoveryLockDir(join(tx, child), targetId.dev, true)
      staleRecoverTemps.push(child)
      continue
    }
    const reclaimMatch = recoverReclaimPattern.exec(child)
    if (reclaimMatch) {
      const filePath = join(tx, child)
      const fileInfo = inspect(filePath, 2n)
      assert.ok(fileInfo?.isFile() && fileInfo.dev === targetId.dev, 'Unfinished sync transaction in ' + directory + ': invalid reclaim marker ' + child)
      const gen = Number(reclaimMatch[2])
      const reclaim = parseRecoveryReclaim(fs.readFileSync(filePath, 'utf8'), reclaimMatch[1], gen)
      assert.ok(!isProcessAlive(reclaim.pid), 'Unfinished sync transaction in ' + directory + ': active recovery takeover (pid ' + reclaim.pid + ')')
      deadReclaims.push({ name: child, targetToken: reclaimMatch[1], generation: gen, info: fileInfo })
      continue
    }
    const reclaimTempMatch = recoverReclaimTempPattern.exec(child)
    if (reclaimTempMatch) {
      const tempPid = Number(reclaimTempMatch[1])
      const filePath = join(tx, child)
      const fileInfo = inspect(filePath, 2n)
      assert.ok(fileInfo?.isFile() && fileInfo.dev === targetId.dev, 'Unfinished sync transaction in ' + directory + ': invalid reclaim temp ' + child)
      assert.ok(!isProcessAlive(tempPid), 'Unfinished sync transaction in ' + directory + ': active recovery takeover (pid ' + tempPid + ')')
      deadReclaimTemps.push({ name: child, info: fileInfo })
      continue
    }
    assert.fail('Unfinished sync transaction in ' + directory + ': unexpected entry ' + child)
  }

  const recoverLock = join(tx, recoveryLockName)
  let staleRecoveryLock = null
  if (txChildren.includes(recoveryLockName)) {
    const { owner } = inspectRecoveryLockDir(recoverLock, targetId.dev, false)
    assert.ok(!isProcessAlive(owner.pid), 'Unfinished sync transaction in ' + directory + ': active recovery process (pid ' + owner.pid + ')')
    staleRecoveryLock = owner
  }

  const statePath = join(tx, stateFileName)
  const stateInfo = inspect(statePath)
  assert.ok(stateInfo?.isFile() && stateInfo.dev === targetId.dev, 'Unfinished sync transaction in ' + directory + ': missing state.json')
  const stateTmp = join(tx, stateTempName)
  const stateTmpInfo = inspect(stateTmp)
  assert.ok(!stateTmpInfo || (stateTmpInfo.isFile() && stateTmpInfo.dev === targetId.dev),
    'Unfinished sync transaction in ' + directory + ': invalid state.tmp')

  const { state, original, incoming } = parseTransactionState(fs.readFileSync(statePath, 'utf8'), canonicalTargetDir)
  assert.ok(!isProcessAlive(state.pid), 'Unfinished sync transaction in ' + directory + ': active sync process (pid ' + state.pid + ')')

  const fresh = join(tx, 'new')
  const backup = join(tx, 'original')
  const targetEntries = scan(directory, true, targetId.dev)
  const newEntries = inspect(fresh) ? scan(fresh, false, targetId.dev) : new Map()
  const backupEntries = inspect(backup) ? scan(backup, false, targetId.dev) : new Map()

  const targetTop = topLevelOf(targetEntries)
  const newTop = topLevelOf(newEntries)
  const backupTop = topLevelOf(backupEntries)

  let action
  const toMoveBackToNew = []
  const toRestoreOriginal = []

  if (state.phase === 'staging') {
    assert.equal(backupEntries.size, 0, 'Transaction staging phase cannot contain backup entries')
    assert.deepEqual([...targetTop].sort(), [...original.topSet].sort(), 'Target top-level entries differ from staging manifest')
    for (const top of original.topSet) verifySubtreeExact(directory, targetEntries, top, original)
    if (!state.targetWasEmpty) verifySkillMarker(directory, original.fileMap.get('SKILL.md'))
    verifySubset(fresh, newEntries, incoming, false)
    action = 'rollback'
  } else if (state.phase === 'swapping') {
    for (const top of backupTop) assert.ok(original.topSet.has(top), 'Unexpected backup entry in transaction: ' + top)
    for (const top of newTop) assert.ok(incoming.topSet.has(top), 'Unexpected staged entry in transaction: ' + top)
    const allOriginalsBackedUp = [...original.topSet].every(top => backupTop.has(top))
    const accountedTarget = new Set()

    for (const top of original.topSet) {
      if (backupTop.has(top)) {
        verifySubtreeExact(backup, backupEntries, top, original)
        if (top === 'SKILL.md') verifySkillMarker(backup, original.fileMap.get('SKILL.md'))
        toRestoreOriginal.push(top)
      } else {
        assert.ok(targetTop.has(top), 'Missing original entry during swap recovery: ' + top)
        verifySubtreeExact(directory, targetEntries, top, original)
        if (top === 'SKILL.md') verifySkillMarker(directory, original.fileMap.get('SKILL.md'))
        accountedTarget.add(top)
      }
    }

    for (const top of incoming.topSet) {
      if (!allOriginalsBackedUp) {
        assert.ok(newTop.has(top), 'Missing staged entry before swap completed: ' + top)
        verifySubtreeExact(fresh, newEntries, top, incoming)
        if (top === 'SKILL.md') verifySkillMarker(fresh, incoming.fileMap.get('SKILL.md'))
      } else if (newTop.has(top)) {
        assert.ok(!targetTop.has(top), 'Duplicate staged and installed entry: ' + top)
        verifySubtreeExact(fresh, newEntries, top, incoming)
        if (top === 'SKILL.md') verifySkillMarker(fresh, incoming.fileMap.get('SKILL.md'))
      } else {
        assert.ok(targetTop.has(top), 'Missing incoming entry during swap recovery: ' + top)
        verifySubtreeExact(directory, targetEntries, top, incoming)
        if (top === 'SKILL.md') verifySkillMarker(directory, incoming.fileMap.get('SKILL.md'))
        accountedTarget.add(top)
        toMoveBackToNew.push(top)
      }
    }

    assert.deepEqual([...targetTop].sort(), [...accountedTarget].sort(), 'Unexpected target entry during swap recovery')
    action = 'rollback'
  } else {
    // phase === 'cleanup': new version was already installed and verified; finish removing verified backup remnants.
    assert.equal(newEntries.size, 0, 'Transaction cleanup phase cannot contain unmoved staged entries')
    assert.deepEqual([...targetTop].sort(), [...incoming.topSet].sort(), 'Target top-level entries differ from committed manifest')
    for (const top of incoming.topSet) verifySubtreeExact(directory, targetEntries, top, incoming)
    verifySkillMarker(directory, incoming.fileMap.get('SKILL.md'))
    verifySubset(backup, backupEntries, original, true)
    action = 'complete'
  }

  const staleRecoveryLockPid = staleRecoveryLock ? staleRecoveryLock.pid : null
  const lockNote = staleRecoveryLockPid ? ', took over stale recovery lock from pid ' + staleRecoveryLockPid : ''
  const summary = (dryRun ? 'would ' : '') + (action === 'rollback'
    ? 'rollback interrupted transaction (phase: ' + state.phase + lockNote + ')'
    : 'complete interrupted transaction cleanup (phase: ' + state.phase + lockNote + ')')
  if (dryRun) {
    return { action, phase: state.phase, summary, staleRecoveryLockPid, cleanedAux: verifiedAux.map(({ item }) => item.name) }
  }

  // Phase 2: all auxiliary dirs AND active transaction passed read-only validation; clean auxiliary dirs first.
  const cleanedAux = executeAuxTransactionCleanup(directory, targetId, canonicalTargetDir, verifiedAux)

  // Race-free, ABA-free single-winner takeover for dead recover.lock:
  // 1) Never reuse a dead generation gK; contend for a fresh monotonic generation g(K+1).
  // 2) Write & fsync complete JSON to recover.reclaim.tmp.<pid>.<token>, then publish atomically
  //    via fs.linkSync(tmp, recover.reclaim.<T>.g(K+1)) so the claim never appears empty/truncated
  //    and concurrent contenders fail with EEXIST without touching recover.lock or dead generations.
  // 3) Only the sole winner holding the new live recover.lock cleans up lower dead generations.
  const myToken = makeToken()
  const prepLock = join(tx, 'recover.tmp.' + process.pid + '.' + myToken)
  let reclaimTmpPath = null
  let activeReclaimPath = null
  let activeReclaimId = null
  let lockId = null

  try {
    if (staleRecoveryLock !== null) {
      const targetToken = staleRecoveryLock.token
      const existingGens = deadReclaims.filter(item => item.targetToken === targetToken).map(item => item.generation)
      const nextGen = existingGens.length ? Math.max(...existingGens) + 1 : 0
      pauseForCrashTest('recover_before_reclaim_link')

      reclaimTmpPath = join(tx, 'recover.reclaim.tmp.' + process.pid + '.' + myToken)
      writeSyncedFileExclusive(reclaimTmpPath, JSON.stringify({
        version: transactionVersion,
        format: recoveryReclaimFormat,
        targetToken,
        generation: nextGen,
        pid: process.pid,
        token: myToken,
        startedAt: new Date().toISOString(),
      }, null, 2) + '\n')
      pauseForCrashTest('recover_after_reclaim_tmp')

      const claimPath = join(tx, 'recover.reclaim.' + targetToken + '.g' + nextGen)
      try {
        fs.linkSync(reclaimTmpPath, claimPath)
      } catch (error) {
        if (error?.code === 'EEXIST') {
          throw new Error('Unfinished sync transaction in ' + directory + ': concurrent recovery takeover in progress for lock ' + targetToken + ' (generation ' + nextGen + ')')
        }
        throw error
      }
      activeReclaimPath = claimPath
      activeReclaimId = inspect(claimPath, 2n)
      pauseForCrashTest('recover_after_reclaim_link_before_unlink')

      fs.unlinkSync(reclaimTmpPath)
      reclaimTmpPath = null
      pauseForCrashTest('recover_after_reclaim_acquire')

      // Sole winner re-reads recover.lock/owner.json and confirms token === targetToken and dead PID before displacing it.
      checkMounts(directory)
      assert.ok(sameFile(inspect(directory), targetId) && sameFile(inspect(tx), txId), 'Recovery directory identity changed')
      const { owner: currentOwner } = inspectRecoveryLockDir(recoverLock, targetId.dev, false)
      assert.equal(currentOwner.token, targetToken, 'Recovery lock changed during takeover; aborting')
      assert.ok(!isProcessAlive(currentOwner.pid), 'Unfinished sync transaction in ' + directory + ': active recovery process (pid ' + currentOwner.pid + ')')

      const displaced = join(tx, 'recover.stale.' + process.pid + '.' + makeToken())
      fs.renameSync(recoverLock, displaced)
      removeRecoveryLockDir(displaced, targetId.dev)
    }

    fs.mkdirSync(prepLock)
    writeSyncedFileExclusive(join(prepLock, recoveryOwnerFile), JSON.stringify({
      version: transactionVersion,
      format: recoveryLockFormat,
      pid: process.pid,
      token: myToken,
      startedAt: new Date().toISOString(),
    }, null, 2) + '\n')
    assert.ok(!inspect(recoverLock), 'Recovery lock already occupied')
    fs.renameSync(prepLock, recoverLock)
    lockId = inspect(recoverLock)

    if (activeReclaimPath && activeReclaimId && sameFile(inspect(activeReclaimPath, 2n), activeReclaimId)) {
      fs.unlinkSync(activeReclaimPath)
      activeReclaimPath = null
      activeReclaimId = null
    }
  } catch (lockError) {
    if (inspect(prepLock)) {
      try { removeRecoveryLockDir(prepLock, targetId.dev) } catch {}
    }
    if (reclaimTmpPath && inspect(reclaimTmpPath, 2n)) {
      try { fs.unlinkSync(reclaimTmpPath) } catch {}
    }
    if (activeReclaimPath && activeReclaimId && sameFile(inspect(activeReclaimPath, 2n), activeReclaimId)) {
      try { fs.unlinkSync(activeReclaimPath) } catch {}
    }
    throw lockError
  }

  pauseForCrashTest('recover_after_lock')

  const guard = () => {
    checkMounts(directory)
    assert.ok(sameFile(inspect(directory), targetId) && sameFile(inspect(tx), txId) && sameFile(inspect(recoverLock), lockId),
      'Recovery directory identity changed')
  }
  const move = (from, to) => {
    guard()
    assert.ok(inspect(from) && !inspect(to), 'Recovery rename source changed or destination occupied: ' + to)
    fs.renameSync(from, to)
  }

  let retired = false
  try {
    // Only the sole holder of the live recover.lock cleans up dead lower-generation reclaim markers and temps.
    for (const temp of staleRecoverTemps) {
      guard()
      const tempPath = join(tx, temp)
      if (inspect(tempPath)) removeRecoveryLockDir(tempPath, targetId.dev)
    }
    for (const deadTemp of deadReclaimTemps) {
      guard()
      const filePath = join(tx, deadTemp.name)
      if (sameFile(inspect(filePath, 2n), deadTemp.info)) fs.unlinkSync(filePath)
    }
    for (const dead of deadReclaims) {
      guard()
      const filePath = join(tx, dead.name)
      if (sameFile(inspect(filePath, 2n), dead.info)) fs.unlinkSync(filePath)
    }

    if (action === 'rollback') {
      if (toMoveBackToNew.length && !inspect(fresh)) {
        guard()
        fs.mkdirSync(fresh)
      }
      for (const top of toMoveBackToNew) move(join(directory, top), join(fresh, top))
      let restoredCount = 0
      for (const top of toRestoreOriginal) {
        move(join(backup, top), join(directory, top))
        restoredCount++
        if (restoredCount === 1 && toRestoreOriginal.length > 1) pauseForCrashTest('recover_mid_rollback')
      }
      guard()
      const restored = scan(directory, true, targetId.dev)
      assert.deepEqual([...topLevelOf(restored)].sort(), [...original.topSet].sort(), 'Restored target does not match original manifest')
      for (const top of original.topSet) verifySubtreeExact(directory, restored, top, original)
      if (!state.targetWasEmpty) verifySkillMarker(directory, original.fileMap.get('SKILL.md'))
      // Keep tx/new and state.json intact until tx is atomically retired so rollback remains re-entrant.
    } else {
      guard()
      let unlinkedCount = 0
      if (inspect(backup)) {
        removeKnown(backup, backupEntries, () => {
          unlinkedCount++
          if (unlinkedCount === 1) pauseForCrashTest('recover_mid_cleanup')
        })
      }
    }

    guard()
    const doneDir = join(directory, transactionName + '.done.' + process.pid + '.' + makeToken())
    assert.ok(!inspect(doneDir), 'Retired transaction path occupied: ' + doneDir)
    fs.renameSync(tx, doneDir)
    retired = true
    pauseForCrashTest('recover_after_tx_retire')
    cleanupRetiredDir(doneDir, targetId.dev, canonicalTargetDir, { allowCurrentPid: true })
    if (action === 'complete') verifySkill(directory)
    return { action, phase: state.phase, summary, staleRecoveryLockPid, cleanedAux }
  } finally {
    if (!retired && sameFile(inspect(recoverLock), lockId)) {
      try {
        const releasing = join(tx, 'recover.stale.' + process.pid + '.' + makeToken())
        fs.renameSync(recoverLock, releasing)
        removeRecoveryLockDir(releasing, targetId.dev)
      } catch {}
    }
  }
}

function install(target, original, files) {
  const created = []
  const tx = join(target, transactionName)
  const fresh = join(tx, 'new')
  const backup = join(tx, 'original')
  const statePath = join(tx, stateFileName)
  const stateTmp = join(tx, stateTempName)
  const saved = []
  const installed = []
  const staged = new Map()
  let initDir
  let lock
  let targetId
  let canonicalTargetDir
  let committed = false

  function guard() {
    checkMounts(target)
    assert.ok(sameFile(inspect(target), targetId) && sameFile(inspect(tx), lock), 'Sync directory identity changed')
  }
  function move(from, to) {
    guard()
    assert.ok(inspect(from) && !inspect(to), 'Rename source changed or destination occupied: ' + to)
    fs.renameSync(from, to)
  }
  function writeState(state) {
    guard()
    assert.ok(!inspect(stateTmp), 'Transaction temp state occupied: ' + stateTmp)
    writeSyncedFileExclusive(stateTmp, JSON.stringify(state, null, 2) + '\n')
    guard()
    fs.renameSync(stateTmp, statePath)
  }
  function retire(pauseBefore = false, pauseAfter = false) {
    guard()
    if (pauseBefore) pauseForCrashTest('install_before_tx_retire')
    const doneDir = join(target, transactionName + '.done.' + process.pid + '.' + makeToken())
    assert.ok(!inspect(doneDir), 'Retired transaction path occupied: ' + doneDir)
    fs.renameSync(tx, doneDir)
    lock = undefined
    if (pauseAfter) pauseForCrashTest('install_after_tx_retire')
    cleanupRetiredDir(doneDir, targetId.dev, canonicalTargetDir, { allowCurrentPid: true })
  }

  try {
    for (const dir of ancestors(target)) {
      if (inspect(dir)) continue
      fs.mkdirSync(dir)
      created.push([dir, inspect(dir)])
    }
    targetId = inspect(target)
    canonicalTargetDir = fs.realpathSync.native(target)
    stable(original, scan(target, true))
    const state = buildState(target, original, files, 'staging')

    // Prepare complete fsynced state.json in an isolated .init dir, then publish atomically via rename.
    initDir = join(target, transactionName + '.init.' + process.pid + '.' + makeToken())
    assert.ok(!inspect(initDir), 'Init transaction path occupied: ' + initDir)
    fs.mkdirSync(initDir)
    pauseForCrashTest('install_after_init_mkdir')
    const initStateTmp = join(initDir, stateTempName)
    writeSyncedFileExclusive(initStateTmp, JSON.stringify(state, null, 2) + '\n')
    pauseForCrashTest('install_after_init_state_tmp')
    fs.renameSync(initStateTmp, join(initDir, stateFileName))
    fs.mkdirSync(join(initDir, 'new'))
    fs.mkdirSync(join(initDir, 'original'))
    fs.mkdirSync(join(initDir, 'new', 'references'))
    pauseForCrashTest('install_after_init_prepare')

    checkMounts(target)
    assert.ok(sameFile(inspect(target), targetId) && !inspect(tx), 'Unfinished sync transaction in ' + target)
    fs.renameSync(initDir, tx)
    initDir = undefined
    lock = inspect(tx)
    staged.set('references', inspect(join(fresh, 'references')))
    pauseForCrashTest('install_after_tx_publish')

    stable(original, scan(target, true))
    for (const [name, bytes] of files) {
      guard()
      const path = join(fresh, name)
      assert.ok(!inspect(path), 'Staging path occupied: ' + path)
      const fd = fs.openSync(path, 'wx')
      try {
        staged.set(name, fs.fstatSync(fd, { bigint: true }))
        fs.writeFileSync(fd, bytes)
        fs.fsyncSync(fd)
      } finally {
        fs.closeSync(fd)
      }
    }
    verifySkill(fresh)
    requireDedicated(target, true)
    stable(original, scan(target, true))
    state.phase = 'swapping'
    writeState(state)
    for (const [name, info] of original) {
      if (name.includes('/')) continue
      assert.ok(sameFile(inspect(join(target, name)), info), 'Original changed: ' + name)
      move(join(target, name), join(backup, name))
      saved.push(name)
      if (name === 'SKILL.md') pauseForCrashTest('install_after_backup_skill_md')
    }
    for (const name of ['SKILL.md', 'references']) {
      move(join(fresh, name), join(target, name))
      installed.push(name)
    }
    guard()
    assert.deepEqual(differences(target, scan(target, true), files), [], 'Installed mirror differs from validated source')
    stable(original, scan(backup), true)
    state.phase = 'cleanup'
    writeState(state)
    committed = true
    removeKnown(backup, original)
    retire(true, true)
  } catch (error) {
    // Keep the originals and persistent state for inspection/recovery if rollback cannot proceed safely.
    try {
      if (initDir && inspect(initDir)) {
        cleanupInitDir(initDir, targetId.dev, canonicalTargetDir, { allowIncompleteOwnInit: true })
      }
      if (lock && !committed) {
        for (const name of installed.reverse()) move(join(target, name), join(fresh, name))
        for (const name of saved.reverse()) move(join(backup, name), join(target, name))
        retire(false, false)
      }
      if (!committed) {
        for (const [dir, info] of created.reverse()) {
          if (sameFile(inspect(dir), info) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir)
        }
      }
    } catch (recovery) {
      throw new AggregateError([error, recovery], 'Sync failed; inspect retained transaction at ' + tx + ': ' + recovery.message)
    }
    if (committed) throw new Error('Mirror installed; cleanup incomplete at ' + tx + ': ' + error.message, { cause: error })
    throw error
  }
}

export function syncSkill({ target = defaultTarget, dryRun = false, recover = false } = {}) {
  const directory = targetPath(target)
  checkMounts(directory)
  if (recover) {
    const recovered = recoverTransaction(directory, { dryRun })
    return { directory, changes: recovered ? [recovered.summary] : [], recovered }
  }
  const files = verifySkill()
  let recovered = null
  if (hasTransactionArtifacts(directory)) {
    if (dryRun) {
      const preview = recoverTransaction(directory, { dryRun: true })
      assert.ok(preview, 'Unfinished sync transaction in ' + directory)
      throw new Error('Unfinished sync transaction in ' + directory + ' (' + preview.summary + '); rerun without --dry-run or run with --recover')
    }
    recovered = recoverTransaction(directory)
  }
  requireDedicated(directory)
  const actual = scan(directory)
  const changes = differences(directory, actual, files)
  if (!dryRun) {
    if (changes.length) install(directory, actual, files)
    assert.deepEqual(verifySkill(directory), files, 'Final mirror verification')
  }
  return { directory, changes, recovered }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const options = {}
    const args = process.argv.slice(2)
    while (args.length) {
      const arg = args.shift()
      if (arg === '--help' || arg === '-h') {
        console.log(usageText)
        process.exit(0)
      } else if (arg === '--dry-run' && !options.dryRun) options.dryRun = true
      else if (arg === '--recover' && !options.recover) options.recover = true
      else if (arg === '--target' && options.target === undefined && args.length && !args[0].startsWith('--')) options.target = args.shift()
      else throw new Error(usageText)
    }
    const { directory, changes, recovered } = syncSkill(options)
    if (options.recover) {
      console.log((options.dryRun ? 'Recovery dry run' : 'Recovered') + ': ' + directory)
      console.log(changes.join('\n') || 'No interrupted transaction')
    } else {
      console.log((options.dryRun ? 'Dry run' : 'Verified mirror') + ': ' + directory)
      if (recovered) console.log('Recovered: ' + recovered.summary)
      console.log(changes.join('\n') || 'Already current')
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  } finally {
    if (typeof process.disconnect === 'function' && process.connected) process.disconnect()
  }
}
