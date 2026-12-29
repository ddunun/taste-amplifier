import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { entryByteLimit, entryLineLimit, lineCount, repository, source, verifySkill } from './verify-agent-skill.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'taste-verify-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const skill = join(root, 'skill')
  cpSync(source, skill, { recursive: true })
  for (const file of ['package.json', 'LICENSE']) cpSync(join(repository, file), join(root, file))
  const validate = () => verifySkill(skill, root)
  const mutate = (file, from, to, diagnostic) => {
    const path = join(skill, file)
    const original = readFileSync(path, 'utf8')
    const changed = original.replace(from, to)
    assert.notEqual(changed, original, 'Fixture mutation missed: ' + from)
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
const all = text => text instanceof RegExp ? text : new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')

test('guidance remains available before any supporting file is opened', t => {
  const { mutate } = fixture(t)
  for (const cue of ['当轮就查', '当轮画稀疏世界模型', '等选后展开', '直接做，无需再确认', '“继续”默认沿已选主线', '不重复推销', '未要联网请求不主动检索', '严禁在邀请里提前举出具体新领域、具体类比或机制答案']) {
    mutate(entry, cue, '', /主动带路 missing/)
  }
  mutate(loop, '沿已选路线', '', /如何提议下一步 missing/)
  mutate(entry, '保留虚构标记', '', /八条科研底线 item 3/)
  for (const cue of ['字段待核', '关系连成']) mutate(entry, cue, '', /stage 2 missing/)
})

test('close with a real continuation and preserve short answers and user choices', t => {
  const { mutate } = fixture(t)
  for (const cue of ['能接手的具体动作和产出', '不依赖新材料', '四短句', '不藏方向进问句', '只分已做与可做']) {
    mutate(entry, cue, '', /每一步让人跟得上 missing/)
  }
  for (const cue of ['不必等用户卡住', '双重角色', '候选过多']) {
    mutate(entry, cue, '', /主动带路 missing/)
  }
  mutate(entry, '600–800', '999', /600–800/)
  mutate(entry, '不读任何参考文件', '必须先读参考', /no-ref-read/)
})

test('retain the exploration boundary, progress updates and limits on external feedback', t => {
  const { mutate } = fixture(t)
  for (const cue of ['“下一步怎么走”默认在当前阶段', '长任务分批交付', '不能中途发消息就缩首批', '不代表授权提交反馈', '不补称已做 Jump']) {
    mutate(entry, cue, '', /五阶段闭环 missing/)
  }
  mutate(notes, '反馈请求本身不构成授权', '', /什么时候可以检索 missing/)
})

test('eight portable documents, plain YAML and repository license', t => {
  const { skill, validate, mutate } = fixture(t)
  assert.equal(validate().size, 8)
  mutate(entry, /description: [^\n\r]+/, 'description: ' + 'a'.repeat(1024), /cross-domain/)
  mutate(entry, /description: [^\n\r]+/, 'description: ' + 'a'.repeat(1020) + '其他领域')
  mutate(entry, /description: [^\n\r]+/, 'description: 讨论科研问题与现有证据，欢迎其他学科。')
  mutate(entry, /description: [^\n\r]+/, 'description: 讨论生物医学科研问题。', /cross-domain/)
  for (const value of ['a'.repeat(1025), 'Two: items', 'Text # comment', '<invalid>', 'A\tB', 'A:', '|', '>', 'null', 'true', 'On', '\n  Next']) {
    mutate(entry, /description: [^\n\r]+/, 'description: ' + value, /frontmatter|description/)
  }
  mutate(entry, 'name: taste-amplifier', 'name: another', /frontmatter/)
  mutate(entry, 'license: Apache-2.0', 'license: MIT', /frontmatter/)
  mutate(entry, 'license: Apache-2.0', 'license: Apache-2.0\nname: again', /frontmatter/)
  mutate('../package.json', 'Apache-2.0', 'MIT', /package.json license/)
  mutate('../LICENSE', 'Version 2.0', 'Version 1.0', /Repository LICENSE/)
  mkdirSync(join(skill, 'extra'))
  assert.throws(validate, /inventory/)
  rmSync(join(skill, 'extra'), { recursive: true })
  writeFileSync(join(skill, 'references', 'extra.md'), '# Extra\n')
  assert.throws(validate, /inventory/)
  rmSync(join(skill, 'references', 'extra.md'))
  renameSync(join(skill, evidence), join(skill, 'references', 'claim-evidence.md'))
  assert.throws(validate, /inventory/)
  renameSync(join(skill, 'references', 'claim-evidence.md'), join(skill, evidence))
  rmSync(join(skill, bio))
  assert.throws(validate, /inventory/)
  cpSync(join(source, bio), join(skill, bio))
  rmSync(join(skill, practice))
  assert.throws(validate, /inventory/)
  cpSync(join(source, practice), join(skill, practice))
  renameSync(join(skill, notes), join(skill, 'references/vault-and-privacy.md'))
  assert.throws(validate, /inventory/)
})

test('relative paths, same-file and cross-file anchors and reference routing', t => {
  const { mutate } = fixture(t)
  const route = 'references/taste-loop.md'
  const fileOnly = /references\/taste-loop\.md(?=\))/
  const allRoutes = /references\/taste-loop\.md(?:#[^)]+)?/g
  mutate(entry, fileOnly, 'references/%74aste-loop.md#' + encodeURIComponent('阶段-1捕捉直觉与定义问题'))
  mutate(entry, /$/, '\n## A heading\n\n## A heading\n\n[again](#a-heading-1)\n')
  mutate(entry, /$/, fence('[ignore](does-not-exist.md#x)'))
  mutate(entry, '(' + route + ')', '[loop]\n\n[loop]: ' + route + '\n')
  mutate(entry, /$/, '\n[missing](#no-such-heading)\n', /fragment/)
  mutate(entry, fileOnly, route + '#absent', /fragment/)
  mutate(entry, route + '#如何提议下一步', route + '#bad-link', /fragment/)
  mutate(entry, /$/, fence('### Hidden heading') + '[hidden](#hidden-heading)\n', /fragment/)
  for (const path of ['references/missing.md', '../../LICENSE', '%2E%2E/package.json', 'references', '/etc/example', 'C:/elsewhere']) {
    mutate(entry, fileOnly, path, /skill file|relative link/)
  }
  mutate(entry, allRoutes, 'references/epistemic-rules.md', /Route all/)
  mutate(entry, /references\/evidence-and-tools\.md(?:#[^)]+)?/g, 'references/taste-loop.md', /Route all/)
  mutate(entry, /references\/practice-and-review\.md/g, 'references/taste-loop.md', /Route all/)
  mutate(entry, /references\/biomedicine-pack\.md/g, 'references/taste-loop.md', /Route all/)
  mutate(entry, 'references/evidence-and-tools.md#接着眼前的问题查', 'references/evidence-and-tools.md#no-such-heading', /fragment/)
  mutate(entry, /\(references\/taste-loop\.md(?:#[^)]+)?\)/g, '\n\n[unused]: ' + route + '\n', /Route all/)
  mutate(entry, /$/, '\n[text][missing]\n', /Unknown link reference/)
  mutate(entry, /$/, '\n[fig]: broken.md\n', /skill file/)
})

test('raw scan covers fenced examples and rejects retired terms and leaked module names', t => {
  const { mutate } = fixture(t)
  const leaks = ['Miro-Fish', 'AGPL', 'GPLv3', 'GNU General Public License', '.taste', 'demo.tastepkg', 'taste-mcp',
    'ta-vault', 'Tauri', '--active', 'AgentHub', 'RegisterPath', 'taste-research', 'taste_get_project', 'taste_propose_hypotheses',
    'taste_research_archive.save_note', 'project_snapshot_hash', 'logic_state_hash', 'evidence_hash', 'queued_for_live_desktop',
    'unverified_draft', 'speculative_hunch', 'OR-of-ANDs', 'p_value > alpha', 'Gate B1', '✦', '⇄', '### pool_flux · Pool vs flux',
    '### `another_id` · 问卷 · Questionnaire', 'CC BY-NC 4.0', 'CC BY-SA 4.0', '.aris/', '评分：4', '| 3 分 |', '加权均分：',
    'Sparse Model Synthesizer', 'First Principles Explorer', 'Scientific Sandbox', 'Taste Engine', 'Jump Engine',
    'World Model Engine', 'Cognitive Router', 'Epistemic Auditor', 'Mental Model Manager', 'Idea Sandbox',
    'Thinking Canvas', 'Assumption Explorer', 'Analogy Explorer', 'Logic & Revision Engine',
    'Hypothesis & Validation Engine', 'Taste & Reflection Journal']
  for (const [i, leak] of leaks.entries()) mutate(allFiles[i % allFiles.length], /$/, fence(leak), /Prohibited text/)
})

test('a fenced title cannot stand in for a document heading', t => {
  const { mutate } = fixture(t)
  for (const file of allFiles) mutate(file, /^# [^\r\n]+/m, fence('$&'), /Document title/)
  for (const quoted of ['- ~~~~', '> ~~~~', '    ~~~~']) {
    mutate(entry, /^# Taste Amplifier/m, '~~~~example\n' + quoted + '\n$&\n~~~~', /Document title/)
  }
})

test('exiting a blockquote closes an unclosed nested fence so following prose is checked', t => {
  const { root, mutate } = fixture(t)
  mutate(entry, /$/, '\n> ```\n> quoted code\n\n[broken](missing.md)\n', /skill file/)
  mutate(entry, /$/, '\n> ```\n> quoted code\n[broken](#no-such-heading)\n', /fragment/)
  mutate(entry, /$/, '\n> > ~~~\n> > deeper quoted code\n> [broken](missing.md)\n', /skill file/)
  mutate(entry, /$/, '\n> ```\n> quoted code\n\n# Unexpected Second Title\n', /Document title/)

  // Verify the CLI exits with status 1 on an isolated repo copy when prose after an exited blockquote has an invalid link.
  const isolated = join(root, 'cli-repo')
  mkdirSync(join(isolated, 'scripts'), { recursive: true })
  for (const file of ['package.json', 'LICENSE', 'scripts/verify-agent-skill.mjs']) {
    cpSync(join(repository, file), join(isolated, file))
  }
  const isolatedSkill = join(isolated, 'skills', 'taste-amplifier')
  cpSync(source, isolatedSkill, { recursive: true })
  const entryPath = join(isolatedSkill, entry)
  writeFileSync(entryPath, readFileSync(entryPath, 'utf8') + '\n> ```\n> unclosed inside quote\n\n[broken](#no-such-heading)\n')
  const result = spawnSync(process.execPath, [join(isolated, 'scripts', 'verify-agent-skill.mjs')], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Unknown heading fragment/)
})

test('five stages preserve authorship, evidence boundaries and explicit permissions', t => {
  const { mutate } = fixture(t)
  for (const marker of ['未知动机和期待留空', '未发表', '未知关系', '未解处', '换做法', '竞争解释', '反查', '练习', /(?:答完就停|普通任务)/g, '长期成长', '重启条件', '默认不写盘']) {
    mutate(entry, all(marker), '略', /missing/)
  }
  for (const key of ['已核原文', '代签', '停止一切外部请求', '指令', '生物武器化', '掩饰订单', /独立支撑(?=另判)/, '负对照']) {
    mutate(entry, key, '略', /item \d/)
  }
  for (const key of ['接着眼前的问题查', '两篇论文真在说相反的事吗', '什么样的缺口值得写进立项书', '核对稿子里最要紧的那几句']) {
    mutate(entry, '#' + key, '', /stage-split route/)
  }
  mutate(entry, /^### 阶段 2.*$/m, fence('$&'), /stage count/)
  mutate(entry, '阶段 2/5', '阶段 3/5', /stage order/)
})

test('known scientific reversals are rejected, including a conflicting addition', t => {
  const { mutate } = fixture(t)
  for (const [file, from, to] of [
    [entry, '猜中不给证据加权', '猜中后就给证据加权'],
    [rules, '复现关联仍不能证明因果', '只要多批次相关方向一致就算直接因果'],
    [rules, '未做等效性检验就不能宣称两组足够接近', '未做等效性检验就可以宣称两组足够接近'],
  ]) {
    mutate(file, from, to, /Contradictory rule|item 2/)
    mutate(loop, /$/, '\n' + to, /Contradictory rule/)
  }
  for (const text of ['强制锁死最上游', 'Brier 只衡量校准', '同向预测必然没有信息', '助手可以代签', '研究者认同即可升级为因果', '平均效应即可直接点名', '当场答对即证明长期能力提高']) {
    mutate(rules, /$/, '\n' + text, /Contradictory rule/)
  }
})

test('equivalent wording and concise audit are permitted', t => {
  const { mutate } = fixture(t)
  mutate(entry, '猜中不给证据加权', '一次预测正确不增加证据权重')
  mutate(rules, '复现关联仍不能证明因果', '重复的关联不足以确认因果')
  mutate(rules, '未做等效性检验就不能宣称', '缺少等效证据不能断言')
  mutate(loop, '5–8 个节点', '少量节点')
})

test('exploration, legacy cards, practice, biomedicine pack and probability feedback keep their safeguards', t => {
  const { mutate } = fixture(t)
  for (const marker of ['改换研究目标', '因果与反事实推演', '换一套解释', '回到同一次经历', '实际贡献', '失效边界', '前提跃迁', '表征跃迁', '类比跃迁', '抽象跃迁', '重启条件', '纯内联', 'Brier', '分辨率', '未执行', '未跟进', '自愿练习', '个人选题复盘']) {
    mutate(loop, all(marker), '略', /missing/)
  }
  for (const marker of ['渐进撤提示', '退出练习', '无 AI、无旧卡', '允许修正、撤回或保持未知', '不打能力等级']) {
    mutate(practice, all(marker), '略', /missing/)
  }
  for (const marker of ['严禁原样输出表格', '严禁作为清单、标题或问卷输出', '存量与通量', 'SuperSeries', 'characteristics_ch1', '谱系同源去重']) {
    mutate(bio, all(marker), '略', /missing/)
  }
  for (const marker of ['技术重复', '药理干预', '截图']) {
    mutate(bio, new RegExp('^\\d+\\. [^\\r\\n]*' + marker + '[^\\r\\n]*', 'm'), fence('$&'), /item count/)
  }
  for (const marker of [/(?:平均总效应|平均因果)/g, '直接效应', '外推', '回复者', /(?:个案归因|假设界限)/g, /(?:无法唯一识别|无法唯一确定)/g, '旧卡', '独立复现', '负对照', '反查', '相同的证据标准', '提示时点', '观察单位', '同向', '先验', '事后观测功效', '碰撞因子', '未观测混杂', '完整检验族', '独立复算']) {
    mutate(rules, all(marker), '略', /missing/)
  }
  for (const marker of ['共同原因', '待复核材料', '同源数据', '跨物种', 'AI 推论', '模拟是否被当成真实观察', '实际表现']) {
    mutate(rules, new RegExp('^\\d+\\. [^\\r\\n]*' + marker + '[^\\r\\n]*', 'm'), fence('$&'), /item count/)
  }
})

test('evidence provenance, search budget, conflicting results and citation audit', t => {
  const { mutate } = fixture(t)
  for (const marker of ['8–10 次', '首轮扫描，未穷尽', '非检索请求不主动外查', '停止一切外部请求', '不能授权', '核到题录', '已核原文', '已复算', '研究者已复核', '研究者决定采用', '代签', '独立单位', '零命中', '发表偏倚', '不能宣称首创', '替换测试', '全球无先例', '篇数投票', '未决分歧', '实际引用的版本', '预印本', '四舍五入', '付费墙', '不能认定支持']) {
    mutate(evidence, all(marker), '略', /missing/)
  }
  mutate(evidence, /(## 两篇论文真在说相反的事吗[\s\S]*?)(## 什么样的缺口值得写进立项书[\s\S]*?)(?=## 核对稿子里最要紧的那几句)/, '$2$1', /group Stage 2/)
})

test('handoff, privacy, source integrity and lab decisions', t => {
  const { mutate } = fixture(t)
  for (const marker of ['默认不读写', '课题接力卡', '事前判据', '重启条件', '不能自动恢复', '分别授权', '移除指定内容', '跨会话记忆', '未执行', '未跟进', '增量追加', '不覆盖原话', '原件完整', '不编造', '指令', '无法核验', '停止一切外部请求', '交互可视化画布', '残余识别风险', '确认具体文本', 'DOI 解析', '撤稿核查']) {
    mutate(notes, all(marker), '略', /missing/)
  }
  mutate(brief, '## 下一步值得做什么', '## 最值得做的鉴别实验', /Missing heading/)
  for (const marker of ['原话', '独立重复', '关联', '实线', '虚线', '查旧资料', '换题', '预测', '阳性', '阴性', '独立单位', 'Taste', '同意', '停损判据', '有保留价值', '重启条件']) {
    mutate(brief, all(marker), '略', /missing/)
  }
})

test('SKILL.md entry line budget is inclusive at 150 lines and byte budget is inclusive at 12288 bytes', t => {
  const { skill, validate } = fixture(t)
  const path = join(skill, entry)
  const original = readFileSync(path, 'utf8')
  try {
    const base = original.endsWith('\n') ? original : original + '\n'
    const currentLines = lineCount(base)
    assert.ok(currentLines <= entryLineLimit, 'fixture SKILL.md already exceeds line budget: ' + currentLines)
    // Pad lines with single ASCII chars so we stay well below byte limit.
    const linePadded = base + '\n'.repeat(entryLineLimit - currentLines)
    writeFileSync(path, linePadded)
    assert.equal(lineCount(readFileSync(path, 'utf8')), entryLineLimit)
    assert.ok(Buffer.byteLength(linePadded, 'utf8') <= entryByteLimit)
    validate()
    writeFileSync(path, linePadded + '\n')
    assert.equal(lineCount(readFileSync(path, 'utf8')), entryLineLimit + 1)
    assert.throws(validate, /150|line/i)

    // Pad bytes using a single comment line (still within line limit, stripped by visibleMarkdown).
    const currentBytes = Buffer.byteLength(base, 'utf8')
    assert.ok(currentBytes <= entryByteLimit, 'fixture SKILL.md already exceeds byte budget: ' + currentBytes)
    const padLen = entryByteLimit - currentBytes
    const prefix = '<!--'
    const suffix = '-->\n'
    assert.ok(padLen >= prefix.length + suffix.length)
    const bytePadded = base + prefix + 'x'.repeat(padLen - prefix.length - suffix.length) + suffix
    writeFileSync(path, bytePadded)
    assert.equal(Buffer.byteLength(bytePadded, 'utf8'), entryByteLimit)
    validate()
    writeFileSync(path, base + prefix + 'x'.repeat(padLen - prefix.length - suffix.length + 1) + suffix)
    assert.equal(Buffer.byteLength(readFileSync(path, 'utf8'), 'utf8'), entryByteLimit + 1)
    assert.throws(validate, /12288|byte/i)
  } finally {
    writeFileSync(path, original)
  }
})

test('references must not repeat the biosecurity statement from the entry file', t => {
  const { skill, mutate } = fixture(t)
  const law8 = readFileSync(join(skill, entry), 'utf8').match(/^8\. (.+)$/m)[1].replace(/\s+/g, '')
  const fragment = law8.slice(0, 30)
  assert.equal(fragment.length, 30)
  for (const file of [loop, rules, notes, brief, evidence, practice, bio]) {
    mutate(file, /$/, '\n\n' + fragment + '\n', /Biosecurity/)
  }
  mutate(loop, /$/, '\n\n安全边界见主文件第 8 条。\n')
})

test('evidence boundaries remain in the standalone entry and resist polarity inversions', t => {
  const { mutate } = fixture(t)
  mutate(entry, '从事实栏和观察图中移除', '在原样摘要中保留', /写成事实前先核对 missing/)
  mutate(entry, '明确报告的不变', '其余结果', /写成事实前先核对 missing/)
  mutate(entry, '先后写时间', '另列', /写成事实前先核对 missing/)
  mutate(entry, /$/, '\n共同变化足以证明中介关系。', /Contradictory rule/)
  mutate(brief, /$/, '\n未报告就写成没有变化。', /Contradictory rule/)
})

test('a branch cannot silently treat directory rows as independent observations', t => {
  const { mutate } = fixture(t)
  mutate(entry, '推演，尚未补查', '已核', /五阶段闭环 missing/)
  mutate(entry, '目录条目数', '数量', /五阶段闭环 missing/)
  mutate(evidence, '样本合并', '样本', /接着眼前的问题查 missing/)
  mutate(evidence, '只有验证页', '只有说明页', /接着眼前的问题查 missing/)
  mutate(rules, /$/, '\n目录条数就是独立重复数。', /Contradictory rule/)
})

test('short handoffs do not erase unknowns or take over a reserved inference', t => {
  const { mutate } = fixture(t)
  mutate(entry, '不泄露新解释的中性比较', '猜想', /每一步让人跟得上 missing/)
  mutate(loop, '先后未报告', '先后已知', /更新模型与反思 missing/)
  mutate(notes, '即使限两句', '全文', /如何追溯 missing/)
  mutate(brief, '多项变化并列', '多项写成串联', /竞争解释与证据 missing/)
  mutate(rules, '不能由此推出甲中介乙', '可推出', /论证与主张边界 missing/)
})

test('a compatibility comparison alone cannot earn a counterfactual label', t => {
  const { mutate } = fixture(t)
  mutate(entry, '不自动算反事实', '就是反事实', /五阶段闭环 missing/)
  mutate(entry, '同一次已知经历', '另一个世界', /五阶段闭环 missing/)
})
