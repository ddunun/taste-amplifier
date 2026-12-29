import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { entryByteLimit, entryLineLimit, entryWordLimitEn, lineCount, repository, sourceEn, verifySkill, wordCount } from './verify-agent-skill.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'taste-verify-en-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const skill = join(root, 'skill')
  cpSync(sourceEn, skill, { recursive: true })
  for (const file of ['package.json', 'LICENSE']) cpSync(join(repository, file), join(root, file))
  const validate = () => verifySkill(skill, root, { locale: 'en' })
  const mutate = (file, from, to, diagnostic) => {
    const path = join(skill, file)
    const original = readFileSync(path, 'utf8')
    const changed = original.replace(from, to)
    assert.notEqual(changed, original, 'EN fixture mutation missed: ' + from)
    writeFileSync(path, changed)
    try {
      if (diagnostic) assert.throws(validate, diagnostic, file + ' mutation: ' + from)
      else validate()
    } finally {
      writeFileSync(path, original)
    }
  }
  return { root, skill, validate, mutate }
}

const entry = 'SKILL.md'
const loop = 'references/taste-loop.md'
const rules = 'references/epistemic-rules.md'
const notes = 'references/notebook-and-privacy.md'
const brief = 'references/lab-brief-template.md'
const evidence = 'references/evidence-and-tools.md'
const practice = 'references/practice-and-review.md'
const bio = 'references/biomedicine-pack.md'
const allFiles = [entry, loop, rules, notes, brief, evidence, practice, bio]
const fence = text => '\n~~~~example\n' + text + '\n~~~\n~~~~\n'

test('EN edition passes inventory, frontmatter, cross-domain description, and license checks', t => {
  const { skill, validate, mutate } = fixture(t)
  assert.equal(validate().size, 8)
  mutate(entry, /description: [^\n\r]+/, 'description: Biomedical research reasoning only.', /cross-domain/)
  mutate(entry, 'name: taste-amplifier-en', 'name: wrong-name', /frontmatter/)
  mutate(entry, 'license: Apache-2.0', 'license: MIT', /frontmatter/)
  mkdirSync(join(skill, 'extra'))
  assert.throws(validate, /inventory/)
  rmSync(join(skill, 'extra'), { recursive: true })
  rmSync(join(skill, bio))
  assert.throws(validate, /inventory/)
  cpSync(join(sourceEn, bio), join(skill, bio))
  rmSync(join(skill, practice))
  assert.throws(validate, /inventory/)
})

test('EN SKILL.md honors line (150), byte (12288), and word (1800) inclusive limits', t => {
  const { skill, validate } = fixture(t)
  const path = join(skill, entry)
  const original = readFileSync(path, 'utf8')
  try {
    const base = original.endsWith('\n') ? original : original + '\n'
    const cLines = lineCount(base)
    const cBytes = Buffer.byteLength(base, 'utf8')
    const cWords = wordCount(base)
    assert.ok(cLines <= entryLineLimit, `lines ${cLines} > ${entryLineLimit}`)
    assert.ok(cBytes <= entryByteLimit, `bytes ${cBytes} > ${entryByteLimit}`)
    assert.ok(cWords <= entryWordLimitEn, `words ${cWords} > ${entryWordLimitEn}`)

    const linePadded = base + '\n'.repeat(entryLineLimit - cLines)
    writeFileSync(path, linePadded)
    assert.equal(lineCount(readFileSync(path, 'utf8')), entryLineLimit)
    validate()
    writeFileSync(path, linePadded + '\n')
    assert.throws(validate, /150|line/i)

    const padLen = entryByteLimit - cBytes
    assert.ok(padLen >= 8)
    const bytePadded = base + '<!--' + 'x'.repeat(padLen - 8) + '-->\n'
    writeFileSync(path, bytePadded)
    assert.equal(Buffer.byteLength(bytePadded, 'utf8'), entryByteLimit)
    validate()
    writeFileSync(path, base + '<!--' + 'x'.repeat(padLen - 7) + '-->\n')
    assert.throws(validate, /12288|byte/i)

    const wordAdd = entryWordLimitEn - cWords
    if (wordAdd >= 2) {
      const filler = ' ' + Array(wordAdd - 2).fill('a').join(' ')
      const wordPadded = base + '<!--' + filler + ' -->\n'
      if (Buffer.byteLength(wordPadded, 'utf8') <= entryByteLimit) {
        writeFileSync(path, wordPadded)
        assert.equal(wordCount(readFileSync(path, 'utf8')), entryWordLimitEn)
        validate()
        writeFileSync(path, base + '<!--' + filler + ' b -->\n')
        assert.throws(validate, /1800|word/i)
      }
    }
  } finally {
    writeFileSync(path, original)
  }
})

test('EN links, anchors, routing, and non-biomedical guard hold', t => {
  const { mutate } = fixture(t)
  mutate(entry, 'references/biomedicine-pack.md', 'references/missing.md', /skill file/)
  mutate(entry, 'references/evidence-and-tools.md#do-two-papers-really-disagree', 'references/evidence-and-tools.md#bad', /fragment/)
  mutate(entry, 'do NOT read any reference file', 'always read all files', /zero-read/)
  mutate(entry, 'non-biomedical: do NOT read', '', /non-biomed guard/)
})

test('EN rejects prohibited module names, walkthrough demo leaks, and polarity inversions', t => {
  const { mutate } = fixture(t)
  for (const [i, leak] of ['Taste Engine', 'Thinking Canvas', 'GSE163973', 'COL1A1', 'keloid', 'OR-of-ANDs', 'p_value', 'Gate B1'].entries()) {
    mutate(allFiles[i % allFiles.length], /$/, fence(leak), /Prohibited|Demo walkthrough/)
  }
  for (const bad of [
    'co-occurrence alone proves mediation.',
    'Treat not reported as unchanged.',
    'Catalog entry count equals biological replicate count.',
    'Correct guesses add evidentiary weight.',
    'Repeated correlation alone proves causation.',
    'Claim equivalence without equivalence testing.',
    'AI may sign off on behalf of the researcher.',
    'Single-session performance proves long-term skill growth.',
  ]) {
    mutate(rules, /$/, '\n' + bad, /Contradictory EN rule/)
  }
})

test('EN biosecurity clause 8 is never duplicated across any of the 7 references', t => {
  const { skill, mutate } = fixture(t)
  const law8 = readFileSync(join(skill, entry), 'utf8').match(/^8\. (.+)$/m)[1]
  const fragment = law8.slice(0, 60)
  for (const file of [loop, rules, notes, brief, evidence, practice, bio]) {
    mutate(file, /$/, '\n\n' + fragment + '\n', /Biosecurity/)
  }
  mutate(loop, /$/, '\n\nSee clause 8 in the entry file for safety limits.\n')
})

test('EN five stages, jump anti-spoiler, search budget, TOST, practice, biomed pack, and 4-H2 brief remain intact', t => {
  const { mutate } = fixture(t)
  mutate(entry, '250–350 words', '999 words', /250–350/)
  mutate(entry, 'NEVER leak a concrete external domain, concrete analogy, or mechanism answer', 'suggest a good analogy', /Lead Proactively/)
  mutate(evidence, '8–10 external queries', 'unlimited queries', /First-Pass Search Budget/)
  mutate(evidence, 'PMID/PMCID values from a single search summary must be cross-checked via DOI or PubMed page', 'trust snippets', /Search From the Question/)
  mutate(rules, 'TOST', 'posthoc', /How to Read/)
  mutate(practice, 'exit practice immediately', 'keep quizzing', /Voluntary Practice/)
  mutate(bio, 'NEVER output this table verbatim', 'share table freely', /Internal Silent Biomedical Lenses/)
  mutate(brief, '## What Is Worth Doing Next', '## Next Experiment', /four H2 headings/)
  mutate(evidence, /(## Do Two Papers Really Disagree\?[\s\S]*?)(## What Research Gaps Belong in a Grant Proposal\?[\s\S]*?)(?=## Auditing the Load-Bearing Sentences of a Manuscript)/, '$2$1', /group Stage 2 before Stage 4/)
})
