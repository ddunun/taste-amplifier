import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repository, verifySkill } from './verify-agent-skill.mjs'

const text = p => readFileSync(join(repository, p), 'utf8')
const body = () => [...verifySkill().values()].map(x => x.toString('utf8')).join('\n')
const forbidden = [
  /贴蓝标|7 号展项|主通道贴标/,
  /35 成.*27 成|35\s*\/\s*40.*27\s*\/\s*40/,
  /60 名回复者中 54 人|54 人自报有帮助/,
  /两位观众测验都满分|左侧磨得|只会复述.*20.*30/,
  /1[–-]2 格.*8[–-]9 格|提前圈出想保留的点子/
]
test('shipped rules omit known worked answers from regression prompts', () => {
  for (const pattern of forbidden) assert.doesNotMatch(body(), pattern)
})
test('four-category count bounds cover exactly the feasible tables, including degenerate totals', () => {
  const rules = body()
  assert.ok(rules.includes('max(0,a+b−N) ≤ k ≤ min(a,b)'))
  for (let n=1; n<=16; n++) {
    for (let a=0; a<=n; a++) for (let b=0; b<=n; b++) {
      const feasible = []
      for(let k=0;k<=n;k++) {
        const row = [k,a-k,b-k,n-a-b+k]
        if (row.every(x=>x>=0)) feasible.push(row)
      }
      const derived=[]
      for(let k=Math.max(0,a+b-n); k<=Math.min(a,b); k++) derived.push([k,a-k,b-k,n-a-b+k])
      assert.deepEqual(derived,feasible)
    }
  }
})
test('brief routing, decision revision and no-prompt retest remain present', () => {
  const s=body()
  for(const signal of ['四个原二级标题','下一步会怎样改变','新题作答后','无 AI、无旧卡','允许修正、撤回或保持未知']) assert.ok(s.includes(signal),signal)
})
test('release metadata and offline feedback carry the same release', () => {
  const {version, repository: repoUrl}=JSON.parse(text('package.json'))
  assert.ok(text('CITATION.cff').includes('repository-code: "' + repoUrl + '"'))
  for(const p of ['README.md','CITATION.cff','feedback.html']) assert.ok(text(p).includes(version),p)
  const html=text('feedback.html')
  assert.match(html,/connect-src 'none'/)
  assert.match(html,/form-action 'none'/)
  assert.doesNotMatch(html,/\b(fetch|XMLHttpRequest|localStorage|sessionStorage|sendBeacon|indexedDB|WebSocket)\b/)
})
test('feedback issue templates include consent and a real request', () => {
  for(const f of ['behavior','bug','idea']) {
    const form=text('.github/ISSUE_TEMPLATE/'+f+'.yml')
    assert.match(form,/id: consent/)
    assert.match(form,/id: context/)
    assert.ok((form.match(/required: true/g)||[]).length>=3)
  }
})

test('walkthrough has five linked stages, local export and no automatic external loads', () => {
  const html = text('docs/v1.6/WALKTHROUGH.html')
  const {version} = JSON.parse(text('package.json'))
  assert.ok(html.includes(version))
  const ids = [...html.matchAll(/<article id="([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(ids, ['s1', 's2', 's3', 's4', 's5'])
  const nav = html.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1]
  assert.deepEqual([...nav.matchAll(/href="#([^"]+)"/g)].map(m => m[1]), ids)
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), id)
  for (const id of ['save','download']) {
    assert.ok(html.includes('id="'+id+'"'))
    assert.ok(html.includes("$('"+id+"').addEventListener('click',download)"))
  }
  assert.match(html, /## 续接提示/)
  assert.match(html, /default-src 'none'/)
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /form-action 'none'/)
  assert.doesNotMatch(html, /<(?:script|iframe|img|source)\b[^>]*\bsrc\s*=|@import|\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage)\b/i)
})
test('the walkthrough offers an optional shift in perspective at stage two', () => {
  const html = text('docs/v1.6/WALKTHROUGH.html')
  const stage = html.split('<article id="s2"')[1].split('</article>')[0]
  assert.match(stage, /要不要试一次/)
  assert.match(stage, /href="#s3">好，试一次 Jump/)
  for (const id of ['stay','pause']) assert.ok(stage.includes('id="'+id+'" type="button" aria-pressed="false" aria-controls="reply"'))
  assert.match(stage, /id="reply" role="status"/)
  assert.ok(html.includes("el.closest('.move, .guide')"))
  assert.ok(text('feedback.html').includes('没等我选就换了方向'))
})

test('the walkthrough offers work without new data and feedback can identify a missed handoff', () => {
  const html = text('docs/v1.6/WALKTHROUGH.html')
  const stage = html.split('<article id="s3"')[1].split('</article>')[0]
  assert.match(stage, /接下来.*没有新数据也能先往下走.*我可以/)
  const form = text('feedback.html')
  for (const option of ['没说助手能接手什么', '提前收尾', '拒绝换视角后仍被反复问', '检索等待太久没看到发现']) assert.ok(form.includes(option))
})

test('the walkthrough data and worked answers stay outside the runtime skill', () => {
  const html=text('docs/v1.6/WALKTHROUGH.html')
  assert.match(html, /GSE163973/)
  assert.match(html, /COL1A1/)
  assert.doesNotMatch(body(), /GSE163973|COL1A1|瘢痕疙瘩/)
  assert.match(html, /function weighted\(p,x\)\{return \(p\*x\+100-p\)\/100\}/)
  for(const [p,x,total,adjusted] of [[20,6,2,2],[60,6,4,2],[20,16,4,4],[30,11,4,3]]){
    assert.equal((p*x+100-p)/100,total)
    assert.equal((20*x+80)/100,adjusted)
  }
})

test('exported two-sentence example includes provenance, scope, and unresolved observations', () => {
  const html=text('docs/v1.6/WALKTHROUGH.html')
  const relay=html.match(/<p id="relayText">([^<]+)<\/p>/)[1]
  assert.equal(relay.split('。').filter(Boolean).length,2)
  for (const label of ['模拟','记录单位','示例研究者','尚未核实','未直接观测']) assert.ok(relay.includes(label))
  assert.equal(html.match(/id="relayText"/g).length,1)
  assert.ok(html.includes("saveMarkdown($('relayText').textContent.trim()"))
  assert.ok(text('docs/pilot/RELAY.md').includes('更正后的说法'))
  for(const reason of ['没说过的结果','一起变化画成了因果','交接漏掉','补查也没说明','数据条数当作独立重复']) assert.ok(text('feedback.html').includes(reason))
})

test('English walkthrough has five linked stages, strict CSP, exact math, and README.en.md version parity', () => {
  const { version } = JSON.parse(text('package.json'))
  assert.ok(text('README.en.md').includes(version), 'README.en.md version')
  const html = text('docs/en/WALKTHROUGH.html')
  assert.ok(html.includes(version), 'docs/en/WALKTHROUGH.html version')
  const ids = [...html.matchAll(/<article id="([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(ids, ['s1', 's2', 's3', 's4', 's5'])
  const nav = html.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1]
  assert.deepEqual([...nav.matchAll(/href="#([^"]+)"/g)].map(m => m[1]), ids)
  for (const id of ['save', 'download', 'stay', 'pause']) assert.ok(html.includes('id="' + id + '"'), id)
  assert.match(html, /default-src 'none'/)
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /form-action 'none'/)
  assert.doesNotMatch(html, /<(?:script|iframe|img|source)\b[^>]*\bsrc\s*=|@import|\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage)\b/i)
  const relay = html.match(/<p id="relayText">([^<]+)<\/p>/)[1]
  assert.equal(relay.split('.').filter(s => s.trim()).length, 2)
  for (const label of ['simulated', 'single fibroblast', 'example researcher', 'not yet verified', 'not directly observed']) {
    assert.ok(relay.includes(label), label)
  }
  assert.match(html, /function weighted\(p,x\)\{return \(p\*x\+100-p\)\/100\}/)
})
