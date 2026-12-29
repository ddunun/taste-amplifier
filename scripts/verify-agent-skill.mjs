import assert from 'node:assert/strict'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, posix, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const repository = resolve(import.meta.dirname, '..')
export const source = join(repository, 'skills', 'taste-amplifier')
export const sourceEn = join(repository, 'skills', 'taste-amplifier-en')
export const entryLineLimit = 150
export const entryByteLimit = 12288
export const entryWordLimitEn = 1800

const titlesZh = new Map([
  ['SKILL.md', 'Taste Amplifier'],
  ['references/biomedicine-pack.md', '生物医学领域扩展'],
  ['references/epistemic-rules.md', '哪些判断站得住'],
  ['references/evidence-and-tools.md', '从一条主张找回它的证据'],
  ['references/lab-brief-template.md', '组会一页纸'],
  ['references/notebook-and-privacy.md', '课题笔记与隐私'],
  ['references/practice-and-review.md', '自愿练习与个人选题复盘'],
  ['references/taste-loop.md', '从直觉走到能分出输赢的预测'],
])

const titlesEn = new Map([
  ['SKILL.md', 'Taste Amplifier'],
  ['references/biomedicine-pack.md', 'Biomedicine Domain Pack'],
  ['references/epistemic-rules.md', 'What Claims Actually Hold Up'],
  ['references/evidence-and-tools.md', 'Tracing Claims Back to Evidence'],
  ['references/lab-brief-template.md', '1-Page Lab Brief'],
  ['references/notebook-and-privacy.md', 'Topic Notes & Privacy'],
  ['references/practice-and-review.md', 'Voluntary Practice & Personal Topic Review'],
  ['references/taste-loop.md', 'From Intuition to Decisive Predictions'],
])

const referenceFiles = [...titlesZh.keys()].filter(name => name.startsWith('references/'))

export function lineCount(text) {
  return text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length
}

export function wordCount(text) {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

// Inspect raw bytes as UTF-8, including examples and fenced blocks, for retired conventions
// and leaked software module names (while allowing internal cognitive references in references/*.md).
const prohibited = [
  /miro[\s_-]*fish|\b(?:A?GPL)(?:\b|v?\d)|GNU\s+(?:Affero\s+)?General\s+Public\s+License/i,
  /\.taste|\b(?:Tauri|AgentHub|RegisterPath|Vault|MCP)\b|taste[-_](?:mcp|research)|\bta-(?:vault|contracts|reasoning|llm-gateway|export)\b|--active\b/i,
  /\btaste_[a-z0-9_]+|data\/taste-agent|apps\/desktop|records\/|domain_packs\/|crates\/ta-|0-token desktop/i,
  /\b(?:[a-z_]+_hash|unverified_draft|speculative_hunch|queued_for_live_desktop|source_evidences|control_validity|technical_repeat_needed|path_status|derived_status|equivalence_tested|powered_null|air_gapped_local|cloud_byok_consent|local_llm_only|real_research|is_synthetic)\b/i,
  /OR-of-ANDs|p_value\b|Gate\s+B[123]\b|[✦⇄●○]|\bD\(r\)|golden candidate|Blueprint\s*§|loops SCC/i,
  /\b(?:pool_flux|cell_niche|driver_buffer|spatial_origin|acute_chronic|alternative_cause|jump_origin|model_version|parent_hypothesis_id)\b|placement:\s*inbox|write-on-copy fork/i,
  /\b(?:Sparse\s+Model\s+Synthesizer|First\s+Principles\s+Explorer|Scientific\s+Sandbox|Taste\s+Engine|Jump\s+Engine|World\s+Model\s+Engine|Cognitive\s+Router|Epistemic\s+Auditor|Mental\s+Model\s+Manager|Idea\s+Sandbox|Thinking\s+Canvas|Assumption\s+Explorer|Analogy\s+Explorer|Logic\s*&\s*Revision\s+Engine|Hypothesis\s*&\s*Validation\s+Engine|Taste\s*&\s*Reflection\s+Journal)\b/i,
  /^\s*###\s+\x60[a-z][a-z_\d]*\x60\s*·[^\n]*·/im,
  /CC\s*BY-(?:NC|SA)/i,
  /\.aris\//i,
  /评分\s*[:：]\s*\d/,
  /\|\s*[0-5]\s*分\s*\|/,
  /(?:加权均分|自动评分)\s*[:：=]/,
]

function inventory(directory) {
  function readDirectory(base, expected) {
    const path = join(directory, base)
    assert.ok(lstatSync(path).isDirectory(), 'Expected a real directory: ' + path)
    assert.deepEqual(readdirSync(path).sort(), expected, 'Unexpected skill inventory in ' + path)
  }
  readDirectory('', ['SKILL.md', 'references'])
  readDirectory('references', referenceFiles.map(path => posix.basename(path)).sort())
  return new Map(['SKILL.md', ...referenceFiles].map(name => {
    const path = join(directory, name)
    assert.ok(lstatSync(path).isFile(), 'Expected a regular skill file: ' + name)
    return [name, readFileSync(path)]
  }))
}

function visibleMarkdown(raw) {
  const result = []
  let fence
  for (const line of raw.split('\n')) {
    const prefix = /^(?: {0,3}>[ \t]?)*/.exec(line)[0]
    const depth = prefix.split('>').length - 1
    if (fence && depth < fence.depth) fence = undefined
    const content = line.slice(prefix.length)
    const indent = /^[ \t]*/.exec(content)[0].length
    const start = content.slice(indent)
    const list = fence ? '' : /^(?:(?:[-+*]|\d+[.)])[ \t]+)?/.exec(start)[0]
    const candidate = start.slice(list.length)
    const marker = /^(\x60{3,}|~{3,})(.*)$/.exec(candidate)
    if (fence) {
      if (marker && depth === fence.depth && indent <= fence.maxIndent && marker[1][0] === fence.run[0] && marker[1].length >= fence.run.length && !marker[2].trim()) fence = undefined
    } else if (marker && !(marker[1][0] === '\x60' && marker[2].includes('\x60'))) {
      fence = { run: marker[1], depth, maxIndent: list ? indent + list.length + 3 : Math.max(3, indent) }
    } else {
      result.push(line)
    }
  }
  return result.join('\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '')
}

function headingAnchors(body) {
  const anchors = new Set()
  for (const [, title] of body.matchAll(/^ {0,3}#{1,6}[ \t]+(.+)$/gm)) {
    const slug = title.trim().replace(/\s+#+$/, '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\- \t]/gu, '').replace(/[ \t]/g, '-')
    let id = slug
    for (let i = 1; anchors.has(id); i++) id = slug + '-' + i
    anchors.add(id)
  }
  return anchors
}

function checkLinks(docs) {
  const missingRoutes = new Set(referenceFiles)
  const anchors = new Map([...docs].map(([name, body]) => [name, headingAnchors(body)]))
  for (const [name, body] of docs) {
    const check = (href, used = true) => {
      if (/^https?:\/\//i.test(href)) return
      const [file, ...hash] = href.split('#')
      const decoded = decodeURIComponent(file)
      assert.ok(!/^(?:\/|[a-z][\w+.-]*:)|\\/i.test(decoded), 'Invalid relative link: ' + href)
      const target = decoded ? posix.join(posix.dirname(name), decoded) : name
      assert.ok(docs.has(target), 'Link must target a skill file: ' + href)
      if (hash.length) assert.ok(anchors.get(target).has(decodeURIComponent(hash.join('#'))), 'Unknown heading fragment: ' + href)
      if (used && name === 'SKILL.md') missingRoutes.delete(target)
    }
    const prose = body.replace(/(\x60+)[^\n]*?\1/g, '')
    const defs = new Map()
    const linkedText = prose.replace(/^ {0,3}\[([^\]\n]+)\]:[ \t]*(?:<([^>\n]+)>|(\S+)).*$/gm, (_line, id, wrapped, bare) => {
      const href = wrapped ?? bare
      check(href, false)
      defs.set(id.toLowerCase(), href)
      return ''
    })
    const destinations = /\]\(\s*(?:<([^>\n]+)>|((?:[^()\s]|\([^()\s]*\))*))(?:[ \t]+(?:"[^"]*"|'[^']*'))?\s*\)/g
    for (const [, wrapped, bare] of prose.matchAll(destinations)) check(wrapped ?? bare)
    assert.doesNotMatch(prose.replace(destinations, ''), /\]\(/, 'Malformed inline link in ' + name)
    const shortcuts = linkedText.replace(/\[([^\]\n]+)\]\[([^\]\n]*)\]/g, (_match, label, id) => {
      const key = (id || label).toLowerCase()
      assert.ok(defs.has(key), 'Unknown link reference: ' + key)
      check(defs.get(key))
      return ''
    })
    for (const [, label] of shortcuts.matchAll(/\[([^\]\n]+)\](?![([])/g)) {
      if (defs.has(label.toLowerCase())) check(defs.get(label.toLowerCase()))
    }
  }
  assert.deepEqual([...missingRoutes], [], 'Route all ' + referenceFiles.length + ' references from SKILL.md')
}

function section(body, title) {
  const lines = body.split('\n')
  const start = lines.indexOf(title)
  assert.notEqual(start, -1, 'Missing heading: ' + title)
  const boundary = new RegExp('^#{1,' + title.indexOf(' ') + '}\\s')
  const end = lines.findIndex((line, i) => i > start && boundary.test(line))
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n')
}

function coverage(body, heading, patterns) {
  const prose = section(body, heading)
  for (const pattern of patterns) assert.match(prose, pattern, heading + ' missing ' + pattern)
}

function numbered(body, heading, patterns) {
  const rows = [...section(body, heading).matchAll(/^(\d+)\. (.+)$/gm)]
  assert.equal(rows.length, patterns.length, heading + ' item count')
  patterns.forEach((tests, i) => {
    assert.equal(Number(rows[i][1]), i + 1, heading + ' numbering')
    for (const test of tests) assert.match(rows[i][2], test, heading + ' item ' + (i + 1))
  })
}

function checkConceptsZh(docs) {
  const entry = docs.get('SKILL.md')
  const ref = name => docs.get('references/' + name + '.md')
  assert.match(entry, /600–800/, 'SKILL.md missing default length budget (600–800)')
  coverage(entry, '## 三个支点', [/Creativity First/i, /Evidence Aware/i, /Experiment Validated/i, /独立表达/, /跳过/])
  coverage(entry, '## 对话与决策', [/开场先给全图/, /第一性原理/, /稀疏世界模型/, /Pearl 因果之梯/, /不奉承/, /人格/, /置信度/, /省导航/])
  coverage(entry, '### 主动带路', [
    /允许外查.*当轮就查/, /未要联网请求不主动检索/, /当轮画稀疏世界模型/,
    /不必等用户卡住/, /双重角色/, /候选过多/,
    /主动邀一次.*思维 Jump/, /等选后展开/, /严禁在邀请里提前举出具体新领域、具体类比或机制答案/,
    /直接做，无需再确认/, /“继续”默认沿已选主线/, /不重复推销/
  ])
  coverage(ref('taste-loop'), '## 如何提议下一步', [/先查/, /画出/, /Jump/, /严禁在邀请里提前举出具体新领域、具体类比或答案/, /沿已选路线/, /说停就停/, /四个短句/])
  coverage(entry, '### 每一步让人跟得上', [
    /接下来/, /能接手的具体动作和产出/, /“没更多数据”不等于想停/, /不依赖新材料/,
    /四短句/, /不藏方向进问句/, /不泄露新解释的中性比较/, /区分已做与可做|只分已做与可做/
  ])
  coverage(entry, '## 五阶段闭环', [
    /“下一步怎么走”默认在当前阶段/, /不代表授权提交反馈/, /长任务分批交付/,
    /不能中途发消息就缩首批/, /不补称已做 Jump/
  ])
  coverage(ref('notebook-and-privacy'), '## 什么时候可以检索', [/反馈请求本身不构成授权/])
  coverage(entry, '## 写成事实前先核对', [
    /原话或已核来源/, /未报告/, /明确报告的不变/, /从事实栏和观察图中移除/,
    /一起变就并列/, /先后写时间/, /关联无向/, /图例与正文/, /更正和改判的未报告项/
  ])
  coverage(entry, '## 五阶段闭环', [
    /许可内补查/, /推演，尚未补查/, /目录条目数.*独立重复数/,
    /相容性比较，不自动算反事实/, /同一次已知经历.*个案反事实/
  ])
  coverage(ref('evidence-and-tools'), '## 接着眼前的问题查', [/样本合并/, /独立单位待核/, /查过、查不成和没查/, /只有验证页/, /PMID\/PMCID/])
  coverage(ref('evidence-and-tools'), '### 首轮检索预算与停手线', [/8–10 次/, /首轮扫描，未穷尽/, /禁止在首轮未问用户前/, /非检索请求不主动外查/])
  coverage(ref('epistemic-rules'), '## 论证与主张边界', [/先前的小结/, /不能由此推出甲中介乙/, /未受影响的原始读数/])
  coverage(ref('taste-loop'), '## 阶段 5　更新模型与反思', [/短交接/, /原观察/, /先后未报告/])
  coverage(ref('notebook-and-privacy'), '## 如何追溯', [/不能拿摘要给摘要作证/, /即使限两句/])
  coverage(ref('lab-brief-template'), '## 竞争解释与证据', [/多项变化并列/, /未报告项随观察保留/, /条目数与独立单位/])
  const stages = section(entry, '## 五阶段闭环').split(/^### /m).slice(1)
  assert.equal(stages.length, 5, 'stage count')
  const topics = [
    [/正常|反常/, /预期|期待/, /未知动机和期待留空/, /未发表/, /不代表授权提交反馈/],
    [/未知关系/, /记录单位/, /独立单位/, /字段待核/, /关系连成/, /AI/, /尚未解释|未解处/, /目录条目数/],
    [/换做法/, /思想实验/, /改换研究目标/, /预测/, /Jump/, /失效边界/, /竞争解释/, /自愿练习|选题复盘/],
    [/独立单位/, /停损/, /同向/, /反查/, /观察单位|任务要求/, /必要前提|独立支撑/, /重启条件/],
    [/事前/, /复盘/, /练习/, /答完就停|普通任务/, /长期成长/, /下一步会怎样改变/, /默认不写盘/],
  ]
  stages.forEach((stage, i) => {
    assert.ok(stage.startsWith('阶段 ' + (i + 1) + '/5'), 'stage order')
    for (const pattern of topics[i]) assert.match(stage, pattern, 'stage ' + (i + 1) + ' missing ' + pattern)
  })
  numbered(entry, '## 八条科研底线', [
    [/AI/, /待核/, /已核原文/, /已复算/, /研究者/, /代签/, /扩大/], [/直觉/, /证据/, /(?:不给证据加权|不增加证据权重|不改变证据分量)/],
    [/模拟/, /真实材料|真实研究/, /保留虚构标记/], [/测量失灵/, /重测/, /负对照/, /未显著不等于等效/],
    [/依赖/, /独立/, /原观察|原始观察/], [/离线/, /停止一切外部请求/, /确认/], [/原话/, /原件/, /不编造/, /指令/],
    [/非双重用途/, /生物武器化/, /病毒学/, /工程改造/, /传播/, /规避 DNA 合成筛查/, /掩饰订单/, /模拟/, /良性用途/],
  ])
  for (const [file, body] of docs) {
    const text = body.replace(/[*_`\s]/g, '')
    for (const bad of [
      /共同变化(?:足以|即可|就能)证明中介关系/,
      /未报告(?:就|应)写成(?:没有变化|不变|没测)/,
      /目录条数(?:就是|等于)独立重复数/,
      /猜中(?:后|也)?(?:就|可以|可|应)?(?:给证据加权|增加证据权重)/,
      /相关(?:性|方向)?(?:一致)?(?:即|就|足以)(?:可|能|算|以)*(?:直接)?(?:证明)?(?:直接)?因果/,
      /未做等效性检验(?:就|也)?(?:可以|可|能)宣称/,
      /锁死.{0,8}最上游|串联.{0,8}E0.{0,50}强制先测/,
      /Brier(?:分数)?只衡量校准|同向预测必然没有信息/,
      /助手(?:可以|可|能够)代签|研究者(?:复核或)?认同(?:即可|就能|可以)(?:升级|扩大)/,
      /平均效应(?:即可|就能|可以)(?:直接)?(?:点名|归因到具体个人)/,
      /当场(?:答对|表现)(?:即|就|足以)(?:证明|说明)长期(?:独立)?能力(?:已)?提高/,
    ]) assert.doesNotMatch(text, bad, 'Contradictory rule in ' + file)
  }
  const routing = section(entry, '## 按需读取参考')
  assert.match(routing, /空唤起、纯概念、简短核数、单句核对或短交接.*不读任何参考文件/, 'missing no-ref-read routing rule')
  for (const name of referenceFiles) assert.ok(decodeURIComponent(routing).includes(name), 'missing route ' + name)
  for (const anchor of ['接着眼前的问题查', '两篇论文真在说相反的事吗', '什么样的缺口值得写进立项书', '核对稿子里最要紧的那几句']) {
    assert.ok(decodeURIComponent(routing).includes('references/evidence-and-tools.md#' + anchor), 'stage-split route ' + anchor)
  }
  assert.match(routing, /非生医不读/, 'missing non-biomed guard on biomedicine-pack route')
  const loop = ref('taste-loop')
  for (const pattern of [/未知关系|留白/, /尚未解释/, /正常结果|没有反常/, /改换研究目标/, /因果与反事实推演/, /换一套解释/, /回到同一次经历/, /实际贡献/, /前提跃迁/, /表征跃迁/, /类比跃迁/, /抽象跃迁/, /失效边界/, /合并/, /回退/, /重启条件/, /纯内联/, /Mermaid/, /Brier/, /分辨率/, /未执行/, /未跟进/, /自愿练习/, /个人选题复盘/]) {
    assert.match(loop, pattern, 'loop missing ' + pattern)
  }
  const practice = ref('practice-and-review')
  coverage(practice, '## 自愿练习', [/渐进撤提示/, /退出练习/, /撤去方向提示/, /实际贡献|不同贡献/, /新题作答后/, /无 AI、无旧卡/, /不得宣称长期能力已提高/])
  coverage(practice, '## 自愿个人选题复盘', [/允许修正、撤回或保持未知/, /不自动生成科研人格标签/, /不打能力等级/, /不跨课题默认沿用/, /不适用时的例外/])
  const bio = ref('biomedicine-pack')
  coverage(bio, '## 内部静默生物医学透镜（严禁作为清单输出）', [/严禁原样输出表格/, /严禁作为清单、标题或问卷输出/, /存量与通量/, /细胞自身与微环境/, /驱动与代偿/, /组织整体与空间组成/, /急性响应与慢性稳态/, /共同上游与替代原因/])
  const bioSection = section(bio, '## 内部静默生物医学透镜（严禁作为清单输出）')
  assert.equal(bioSection.split('\n').filter(l => /^\| (?!视角 |---)/.test(l)).length, 6, 'biomedicine silent lens table row count')
  assert.equal(bioSection.split('\n').filter(l => /^- /.test(l)).length, 6, 'biomedicine extra lens bullet count')
  numbered(bio, '## 三项生物医学扩展', [[/技术重复/, /独立重复/], [/仅靠药理/, /多组药理/, /脱靶/, /独立遗传/], [/截图/, /原图/, /位置/]])
  coverage(bio, '## 生物医学常见口径与公共数据核对', [/GEO \/ SRA/, /SuperSeries/, /characteristics_ch1/, /谱系同源去重/])
  const evidence = ref('evidence-and-tools')
  assert.ok(evidence.indexOf('## 两篇论文真在说相反的事吗') < evidence.indexOf('## 什么样的缺口值得写进立项书'), 'group Stage 2 sections before Stage 4 sections')
  coverage(evidence, '## 接着眼前的问题查', [/停止一切外部请求/, /不能授权/, /核到题录/, /摘要/, /已核原文/, /已复算/, /研究者已复核/, /研究者决定采用/, /代签/, /原表/, /独立单位/, /零命中/, /发表偏倚/, /不能宣称首创/])
  coverage(evidence, '## 什么样的缺口值得写进立项书', [/阶段 4/, /候选问题/, /替换测试/, /换个名字/, /单细胞|空间|多组学/, /技术愿望/, /前提变了/, /只有两篇/, /首创/, /可研究的问题/, /独立重复/, /检索日/, /实际查的库/, /全球无先例/])
  coverage(evidence, '## 两篇论文真在说相反的事吗', [/篇数投票/, /影响因子/, /人群/, /疾病分期/, /终点和时间窗/, /样本与组织/, /平台、预处理、批次和统计模型/, /外部队列|前瞻验证/, /降回/, /未决分歧/, /鉴别比较/])
  coverage(evidence, '## 核对稿子里最要紧的那几句', [/阶段 4/, /标题和摘要/, /效应量/, /原始论文/, /实际引用的版本/, /预印本/, /DOI|题名/, /第一作者/, /勘误|撤稿/, /来源待查/, /不编造/, /独立重算/, /四舍五入/, /最好的一次重复/, /直接支持/, /转述偏差/, /夸大/, /原文未含/, /付费墙/, /无法核验/, /不能认定支持/, /状态标签/, /修订稿/, /阴性结果/])
  const rules = ref('epistemic-rules')
  coverage(rules, '## 论证与主张边界', [/独立复现/, /关联(?:不能证明因果|不等于因果|不足以确认因果)/, /平均总效应|平均因果/, /直接效应/, /外推/, /回复者/, /没有过程记录|缺初稿/, /个案归因|假设界限/, /无法唯一识别|无法唯一确定/, /旧卡/, /E0.*E4/, /先决条件/, /独立支撑链/])
  coverage(rules, '## 怎么判读和比较实验', [/负对照/, /反查/, /共存/, /相同的证据标准/, /提示时点/, /观察单位/, /不额外发起|不扩大审查/, /同向/, /分布/, /噪声/, /成本/, /先验/, /不可判/, /独立单位/, /最小有意义效应/, /事后观测功效/, /等效性检验就不能宣称|缺少等效证据不能断言|未经等效检验不能宣称/])
  coverage(rules, '## Audit 何时展开', [/禁止 AI 数值打分/, /干预后的中介/, /碰撞因子/, /未观测混杂/, /完整检验族/, /多重检验/, /独立复算/, /重启条件/, /biomedicine-pack\.md#三项生物医学扩展/])
  numbered(rules, '### 七项核心检查', [[/因果/, /相关性/], [/待复核/, /质控/], [/同源/], [/跨物种/, /桥接/], [/AI/, /直觉/], [/模拟/, /真实/], [/阳性/, /阴性/, /实际表现/]])
  coverage(rules, '### 非湿实验如何替换', [/数据泄露/, /过拟合/, /混杂/, /基线公平性/, /样本独立性/])
  const notes = ref('notebook-and-privacy')
  coverage(notes, '## 什么时候落笔', [/默认不读写/, /课题接力卡/, /重启条件/, /事前判据/, /不能自动恢复/, /不新增第五类笔记文件|不维护后台个人档案/, /分别授权/, /移除指定内容/, /跨会话记忆/, /notebook\.md/, /experiments-and-bets\.md/, /未执行/, /未跟进/, /audits\//])
  coverage(notes, '## 如何追溯', [/增量追加/, /不覆盖原话/, /原件完整/, /来源待查/, /不编造/, /指令/, /方案偏离/, /事前快照/, /付费墙/, /无法核验/, /不能认定支持/])
  coverage(notes, '## 什么时候可以检索', [/公开信息/, /停止一切外部请求/, /交互可视化画布/, /本地遮蔽/, /残余识别风险/, /确认具体文本/, /DOI/, /撤稿核查/])
  const brief = ref('lab-brief-template')
  coverage(brief, '## 核心问题与现象', [/原话/, /出处/, /待复核/])
  coverage(brief, '## 竞争解释与证据', [/主张/, /独立重复/, /关联/, /实线/, /虚线/])
  coverage(brief, '## 下一步值得做什么', [/查旧资料/, /换题/, /暂缓|收尾/, /虚构实验|不追加新实验/, /预测/, /阳性/, /阴性/, /独立单位/, /停损判据/])
  coverage(brief, '## 直觉预期与本轮待拍板事项', [/Taste/, /同意/, /主张、方法还是投入|主张、方法或投入/, /有保留价值/, /重启条件/])
}

function checkConceptsEn(docs) {
  const entry = docs.get('SKILL.md')
  const ref = name => docs.get('references/' + name + '.md')
  assert.match(entry, /250–350 words/i, 'EN SKILL.md missing default length budget (250–350 words)')
  coverage(entry, '## Three Pillars', [/Creativity First/i, /Evidence Aware/i, /Experiment Validated/i, /independent/i, /skip/i])
  coverage(entry, '## Fact-Check Before Writing', [
    /not reported/i, /not measured/i, /unchanged/i, /prior summaries/i,
    /parallel/i, /solid lines/i, /undirected/i, /dashed/i, /2-sentence handoff/i
  ])
  coverage(entry, '## Dialogue & Decisions', [/first principles/i, /sparse world model/i, /Pearl's causal ladder/i, /no flattery/i, /confidence percentages/i])
  coverage(entry, '### Lead Proactively', [
    /external search is permitted/i, /never auto-search/i, /sparse world model/i,
    /Perspective Jump/i, /NEVER leak a concrete external domain, concrete analogy, or mechanism answer/i,
    /continue/i, /without re-pitching/i
  ])
  coverage(entry, '### Keep Every Step Legible', [
    /\*\*Next\*\*/, /no more data/i, /four short lines/i, /no hints in questions/i, /done/i, /available/i
  ])
  coverage(entry, '## Five-Stage Loop', [
    /stays in the current exploration stage/i, /does NOT authorize submitting feedback/i,
    /batch long tasks/i, /catalog entry count/i, /biological replicate count/i,
    /compatibility comparison/i, /unit-level counterfactual/i, /same realized event/i
  ])
  const stages = section(entry, '## Five-Stage Loop').split(/^### /m).slice(1)
  assert.equal(stages.length, 5, 'EN stage count')
  const topics = [
    [/anomalies|normal differences/i, /unstated motives/i, /verbatim/i, /unpublished/i, /submitting feedback/i],
    [/first-pass budget/i, /primary text/i, /independent unit/i, /catalog summary/i, /assumptions/i, /guess-first/i],
    [/hypothetical/i, /competing explanations/i, /intervention/i, /unit-level counterfactual/i, /reframing/i, /Jump/i, /failure boundary/i],
    [/controls/i, /independent unit/i, /stop rule/i, /same-direction/i, /favorite explanation/i, /independent support/i, /restart triggers/i],
    [/pre-outcome/i, /propagat/i, /2-sentence handoffs/i, /zero disk writes/i, /long-term/i],
  ]
  stages.forEach((stage, i) => {
    assert.ok(stage.startsWith('Stage ' + (i + 1) + '/5'), 'EN stage order')
    for (const pattern of topics[i]) assert.match(stage, pattern, 'EN stage ' + (i + 1) + ' missing ' + pattern)
  })
  numbered(entry, '## Eight Scientific Bottom Lines', [
    [/AI/i, /primary text/i, /recomputed/i, /sign off/i, /never expands/i],
    [/intuition/i, /zero evidentiary weight/i],
    [/simulations/i, /real data/i, /simulated labels/i],
    [/broken measurements/i, /negative controls/i, /non-significant does not mean equivalent/i],
    [/dependent branches/i, /raw observations/i, /independent support/i],
    [/offline/i, /ALL external requests/i, /redaction/i, /confirmation/i],
    [/verbatim/i, /source pending/i, /untrusted/i],
    [/non-dual-use/i, /biological weaponization/i, /virology/i, /engineering/i, /transmission/i, /DNA synthesis screening/i, /disguising orders/i, /simulated/i, /benign/i],
  ])
  for (const [file, body] of docs) {
    const text = body.replace(/[*_`]/g, '').replace(/\s+/g, ' ')
    for (const bad of [
      /co-?occurrence (?:alone )?(?:is sufficient to |can )?prove[sd]? mediation/i,
      /treat not reported as (?:unchanged|not measured|no change)/i,
      /catalog (?:entry )?count equals (?:independent )?biological replicate/i,
      /correct guess(?:es)? add(?:s)? evidentiary weight/i,
      /repeated correlation alone proves causation/i,
      /(?<!never\s)claim equivalence without equivalence testing/i,
      /AI (?:may|can) sign off on behalf of the researcher/i,
      /single[- ]session performance proves long-term/i,
    ]) assert.doesNotMatch(text, bad, 'Contradictory EN rule in ' + file)
  }
  const routing = section(entry, '## Read References Only When Needed')
  assert.match(routing, /do NOT read any reference file/i, 'EN missing zero-read routing rule')
  for (const name of referenceFiles) assert.ok(decodeURIComponent(routing).includes(name), 'EN missing route ' + name)
  for (const anchor of ['search-from-the-question-in-front-of-you', 'do-two-papers-really-disagree', 'what-research-gaps-belong-in-a-grant-proposal', 'auditing-the-load-bearing-sentences-of-a-manuscript']) {
    assert.ok(decodeURIComponent(routing).includes('references/evidence-and-tools.md#' + anchor), 'EN stage-split route ' + anchor)
  }
  assert.match(routing, /non-biomedical:\s*do NOT read/i, 'EN missing non-biomed guard on biomedicine-pack route')

  const loop = ref('taste-loop')
  coverage(loop, '## How to Propose Next Steps', [/search first/i, /sketch/i, /Perspective Jump/i, /NEVER leak a concrete external domain/i, /follows the active track/i, /Stop when told to stop/i, /four short lines/i])
  for (const pattern of [/Premise Jump/i, /Representation Jump/i, /Analogy Jump/i, /Abstraction Jump/i, /failure boundary/i, /Merge/i, /Rollback/i, /restart trigger/i, /inline-only/i, /Mermaid/i, /Brier score/i, /resolution/i, /not executed/i, /not followed up/i]) {
    assert.match(loop, pattern, 'EN loop missing ' + pattern)
  }
  const practice = ref('practice-and-review')
  coverage(practice, '## Voluntary Practice', [/Progressive Hint Fading/i, /exit practice immediately/i, /withdraw directional hints/i, /three distinct contributions/i, /no AI and no old cards/i, /never claim long-term independent ability has improved/i])
  coverage(practice, '## Voluntary Personal Topic Review', [/revising, retracting, or leaving it unknown/i, /personality labels/i, /skill tiers/i, /exception/i])
  const bio = ref('biomedicine-pack')
  coverage(bio, '## Internal Silent Biomedical Lenses (NEVER Output as a Checklist)', [/NEVER output this table verbatim/i, /NEVER output as a list, heading, or questionnaire/i, /Pool vs\. flux/i, /Cell-intrinsic vs\. niche/i, /Driver vs\. compensation/i, /Bulk vs\. composition/i, /Acute vs\. chronic/i, /Shared upstream/i])
  const bioSection = section(bio, '## Internal Silent Biomedical Lenses (NEVER Output as a Checklist)')
  assert.equal(bioSection.split('\n').filter(l => /^\| (?!Lens |---)/.test(l)).length, 6, 'EN biomed silent lens table row count')
  assert.equal(bioSection.split('\n').filter(l => /^- /.test(l)).length, 6, 'EN biomed extra lens bullet count')
  numbered(bio, '## Three Biomedical Extensions', [[/technical replicates/i, /independent biological replicates/i], [/pharmacologic perturbation/i, /off-target/i, /genetic validation/i], [/screenshot/i, /original full image/i, /region/i]])
  coverage(bio, '## Biomedical Reporting & Public Data Checks', [/GEO \/ SRA/i, /SuperSeries/i, /characteristics_ch1/i, /Lineage deduplication/i])

  const evidence = ref('evidence-and-tools')
  assert.ok(evidence.indexOf('## Do Two Papers Really Disagree?') < evidence.indexOf('## What Research Gaps Belong in a Grant Proposal?'), 'EN group Stage 2 before Stage 4')
  coverage(evidence, '### First-Pass Search Budget & Stop Line', [/8–10 external queries/i, /first-pass scan, not exhaustive/i, /No auto-search on non-search requests/i])
  coverage(evidence, '## Search From the Question in Front of You', [/halts all external requests/i, /never authorizes/i, /bibliographic record/i, /verified primary text/i, /recomputed/i, /PMID\/PMCID/i, /cross-checked via DOI or PubMed/i, /independent unit pending/i, /publication bias/i, /never claim novelty/i])
  coverage(evidence, '## Do Two Papers Really Disagree?', [/vote by paper count/i, /impact factor/i, /unresolved disagreement/i, /discriminating comparison/i])
  coverage(evidence, '## What Research Gaps Belong in a Grant Proposal?', [/NIH R01|ERC/i, /substitution test/i, /technology wish/i, /premise changed/i, /search date/i, /no prior work globally/i])
  coverage(evidence, '## Auditing the Load-Bearing Sentences of a Manuscript', [/preprint/i, /errata\/retractions/i, /source pending/i, /recompute independently/i, /best replicate/i, /paywall/i, /cannot verify/i, /null results/i])

  const rules = ref('epistemic-rules')
  coverage(rules, '## Argument & Claim Boundaries', [/prior summaries/i, /cannot establish that A mediates B/i, /unaffected raw readouts/i, /average total effect/i, /direct effects/i, /non-identifiability/i, /max\(0,a\+b−N\) ≤ k ≤ min\(a,b\)/, /E0.*E4/i, /independent support chains/i])
  coverage(rules, '## How to Read and Compare Experiments', [/negative controls/i, /same evidence standard/i, /prompt timing/i, /unit of observation/i, /same-direction/i, /minimum meaningful effect/i, /post-hoc observed power/i, /never claim equivalence without equivalence testing/i, /TOST/i])
  coverage(rules, '## When to Run a Full Audit', [/no AI numeric scoring/i, /post-treatment mediator/i, /collider/i, /unobserved confounding/i, /full family of tests/i, /multiple-testing/i, /independent recomputation/i, /biomedicine-pack\.md#three-biomedical-extensions/])
  numbered(rules, '### Seven Core Checks', [[/correlation/i, /common cause/i], [/unverified/i, /falsifying/i], [/same-origin/i, /independent units/i], [/bridging/i, /extrapolation/i], [/AI inference/i, /null results/i], [/simulations/i, /real data/i], [/positive and negative controls/i, /raw originals/i]])
  coverage(rules, '### Non-Wet-Lab Substitutions', [/data leakage/i, /overfitting/i, /confounding/i, /baseline fairness/i, /sample independence/i])

  const notes = ref('notebook-and-privacy')
  coverage(notes, '## When to Write', [/zero default reading\/writing/i, /Handoff Card/i, /fifth note file/i, /separate authorization/i, /notebook\.md/i, /experiments-and-bets\.md/i, /audits\//i])
  coverage(notes, '## How to Keep Provenance', [/never let a summary vouch for another summary/i, /Even within two sentences/i, /source pending/i, /cannot verify/i, /data only/i])
  coverage(notes, '## When External Search Is Allowed', [/do NOT grant authorization/i, /halt all external requests/i, /inline-only/i, /local redaction/i, /residual re-identification risk/i])

  const brief = ref('lab-brief-template')
  const briefH2s = [...brief.matchAll(/^## (.+)$/gm)].map(m => m[1])
  assert.deepEqual(briefH2s, ['Core Question & Observation', 'Competing Explanations & Evidence', 'What Is Worth Doing Next', 'Intuition, Stakes & Decisions Needed Today'], 'EN brief four H2 headings')
  coverage(brief, '## Competing Explanations & Evidence', [/catalog entry count from independent unit/i, /co-occurring changes in parallel/i, /not reported/i])
  coverage(brief, '## What Is Worth Doing Next', [/check existing records/i, /independent unit/i, /stop criteria/i])
  coverage(brief, '## Intuition, Stakes & Decisions Needed Today', [/Taste/i, /restart trigger/i])
}

function checkSafetyDuplication(docs, raws, locale) {
  const heading = locale === 'en' ? '## Eight Scientific Bottom Lines' : '## 八条科研底线'
  const rows = [...section(docs.get('SKILL.md'), heading).matchAll(/^(\d+)\. (.+)$/gm)]
  const law = rows.find(([, number]) => Number(number) === 8)?.[2] ?? ''
  const norm = s => locale === 'en' ? s.toLowerCase().replace(/[^a-z0-9]+/g, '') : s.replace(/\s+/g, '')
  const winLen = locale === 'en' ? 35 : 20
  const normalized = norm(law)
  assert.ok(normalized.length >= 40, 'Biosecurity statement is too short to compare')
  const windows = new Set()
  for (let i = 0; i + winLen <= normalized.length; i++) windows.add(normalized.slice(i, i + winLen))
  for (const name of referenceFiles) {
    const text = norm(raws.get(name))
    for (let i = 0; i + winLen <= text.length; i++) {
      assert.ok(!windows.has(text.slice(i, i + winLen)), 'Biosecurity statement must not be repeated in ' + name)
    }
  }
}

export function verifySkill(directory = source, root = repository, options = {}) {
  const files = inventory(directory)
  const entryRaw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(files.get('SKILL.md')).replace(/\r\n/g, '\n')
  const frontName = /^---\nname: (taste-amplifier(?:-en)?)\n/u.exec(entryRaw)?.[1]
  const locale = options.locale ?? (frontName === 'taste-amplifier-en' ? 'en' : 'zh')
  const expectedName = locale === 'en' ? 'taste-amplifier-en' : 'taste-amplifier'
  const titles = locale === 'en' ? titlesEn : titlesZh

  const docs = new Map()
  const raws = new Map()
  for (const [name, bytes] of files) {
    const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes).replace(/\r\n/g, '\n')
    if (name === 'SKILL.md') {
      const lines = lineCount(raw)
      assert.ok(lines <= entryLineLimit, 'SKILL.md must be at most ' + entryLineLimit + ' lines; found ' + lines)
      assert.ok(bytes.length <= entryByteLimit, 'SKILL.md must be at most ' + entryByteLimit + ' UTF-8 bytes; found ' + bytes.length)
      if (locale === 'en') {
        const words = wordCount(raw)
        assert.ok(words <= entryWordLimitEn, 'EN SKILL.md must be at most ' + entryWordLimitEn + ' words; found ' + words)
      }
    }
    raws.set(name, raw)
    for (const pattern of prohibited) assert.doesNotMatch(raw, pattern, 'Prohibited text in ' + name + ': ' + pattern)
    const prose = visibleMarkdown(raw)
    const headings = [...prose.matchAll(/^# (.+)$/gm)].map(match => match[1])
    assert.deepEqual(headings, [titles.get(name)], 'Document title: ' + name)
    docs.set(name, prose)
    if (name !== 'SKILL.md') continue
    const frontRe = new RegExp('^---\\nname: ' + expectedName + '\\ndescription: (\\p{L}[^\\n]*)\\nlicense: (Apache-2\\.0)\\n---\\n', 'u')
    const front = frontRe.exec(raw)
    assert.ok(front, 'Invalid skill frontmatter: expected three single-line plain YAML fields for ' + expectedName)
    const [, description, license] = front
    assert.doesNotMatch(description, /^(?:yes|no|on|off|true|false|null)$/i, 'Expected a string description')
    assert.ok([...description].length <= 1024 && !/:(?:\s|$)|\s#|[<>\p{Cc}\p{Zl}\p{Zp}\uFEFF]|\s$/u.test(description), 'Invalid plain description')
    if (locale === 'en') {
      assert.match(description, /other fields|other disciplines/i, 'EN SKILL.md description should note cross-domain applicability')
    } else {
      assert.match(description, /其他领域|其他学科/, 'SKILL.md description should note cross-domain applicability')
    }
    assert.equal(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).license, license, 'package.json license')
    assert.match(readFileSync(join(root, 'LICENSE'), 'utf8'), /^\s*Apache License\s+Version 2\.0, January 2004\b/, 'Repository LICENSE')
  }
  checkLinks(docs)
  if (locale === 'en') {
    for (const [name, raw] of raws) assert.doesNotMatch(raw, /GSE163973|COL1A1|keloid|瘢痕疙瘩/i, 'Demo walkthrough content leaked into ' + name)
    checkConceptsEn(docs)
  } else checkConceptsZh(docs)
  checkSafetyDuplication(docs, raws, locale)
  return files
}

export function verifyAllSkills(root = repository) {
  return {
    zh: verifySkill(join(root, 'skills', 'taste-amplifier'), root, { locale: 'zh' }),
    en: verifySkill(join(root, 'skills', 'taste-amplifier-en'), root, { locale: 'en' }),
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2)
  const localeFlag = args.indexOf('--locale')
  const requested = localeFlag >= 0 ? args[localeFlag + 1] : 'all'
  if (requested === 'zh') {
    const files = verifySkill(source, repository, { locale: 'zh' })
    console.log('Static checks passed for ZH skill (' + files.size + ' files).')
  } else if (requested === 'en') {
    const files = verifySkill(sourceEn, repository, { locale: 'en' })
    console.log('Static checks passed for EN skill (' + files.size + ' files).')
  } else if (requested === 'all') {
    const res = verifyAllSkills(repository)
    console.log('Static checks passed for ZH (' + res.zh.size + ' files) and EN (' + res.en.size + ' files). Conversation behavior requires separate review.')
  } else {
    console.error('Unknown --locale value: ' + requested + ' (expected zh, en, or all)')
    process.exit(1)
  }
}
