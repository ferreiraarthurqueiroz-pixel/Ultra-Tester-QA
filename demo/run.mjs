import { chromium } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const media = process.argv.includes('--media')
const root = resolve('.ultra-qa')
await mkdir(root, { recursive: true })
const cwd = await mkdtemp(join(root, 'gallery-'))
const out = media ? resolve('docs/gallery') : join(cwd, 'results')
const app = join(cwd, 'app')
const site = join(cwd, 'static')
for (const dir of [out, app, site]) await mkdir(dir, { recursive: true })
const reports = []
const notes = join(cwd, 'notes')
await mkdir(notes)
const note = join(notes, 'Marketplace.md')
const requirements = await readFile('demo/notes/Marketplace.md', 'utf8')
const market = join(app, 'market.html')
const statement = join(site, 'index.html')
const seller = await readFile('demo/seller.js', 'utf8')
const original = await readFile('demo/market.html', 'utf8')
await writeFile(market, original)
await writeFile(statement, await readFile('demo/narrow.html'))
const server = createServer(async (req, res) => {
  if (req.url !== '/marketplace') return res.writeHead(404).end()
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(await readFile(market))
})
const browser = await chromium.launch()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/marketplace'

async function run(title, expected, args, variant = 'correct') {
  const child = spawn(process.execPath, [resolve('dist/cli.js'), ...args], {
    cwd, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ULTRA_DEMO: variant }
  })
  let text = ''
  child.stdout.on('data', chunk => { text += chunk })
  const [code] = await once(child, 'close')
  const r = JSON.parse(text)
  const checks = r.stages?.flatMap(s => s.evidence.map(e => ({ id: e.id, status: e.status })))
  const claims = r.requirements?.map(({ id, source, line, label, status, runtime }) =>
    ({ id, source, line, label, status, http: runtime?.http }))
  const status = r.status ?? (code === 1 ? 'GAPS' : 'OBSERVED')
  console.log(title, status, r.id)
  assert.equal(code, expected, JSON.stringify({ title, status, checks, claims }))
  reports.push({ title, id: r.id, code, status, tested: r.tested, total: r.total, checks, claims, changes: r.changes })
  return r
}

const frames = []
async function frame(page, label, detail, file) {
  const path = join(out, file + '.png')
  await page.screenshot({ path })
  if (!media) return
  const card = await browser.newPage({ viewport: { width: 800, height: 536 } })
  const bytes = await readFile(path)
  await card.setContent('<style>body{margin:0;background:#091736;color:#fff;font:16px Arial}section{padding:20px 30px;display:flex;align-items:center;justify-content:space-between;height:56px}b{font-size:22px}span{color:#54f4c3;font:600 16px monospace}</style><section><b></b><span></span></section><img src="data:image/png;base64,' + bytes.toString('base64') + '">')
  await card.locator('b').evaluate((e, s) => { e.textContent = s }, label)
  await card.locator('span').evaluate((e, s) => { e.textContent = s }, detail)
  await card.screenshot({ path: join(cwd, 'step' + frames.length + '.png') })
  frames.push(file)
  await card.close()
}

function gif(pattern, name, width) {
  if (!media) return
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '1/2', '-i', join(cwd, pattern),
    '-filter_complex', 'scale=' + width + ':-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none',
    '-loop', '0', join(out, name + '.gif')])
}

try {
  const page = await browser.newPage({ viewport: { width: 800, height: 440 } })
  const audit = ['audit', '--project', app, '--vault', notes, '--focus', 'marketplace', '--url', url]
  await writeFile(note, requirements.replace('Edit item', 'Edit draft'))
  await writeFile(market, original.replace('Edit item', 'Edit draft'))
  const ambiguous = await run('Quoted draft label', 1, audit)
  const detected = ambiguous.requirements.find(r => r.label === 'Edit draft')
  assert.ok(['PLANNED', 'DISABLED'].includes(detected.status))
  console.log('Edit draft expected DISABLED, observed', detected.status)
  await writeFile(note, requirements)
  await writeFile(market, original)
  const before = await run('Seller audit before', 1, audit)
  assert.deepEqual(before.requirements.map(r => r.status), ['CONTROL_OBSERVED', 'DISABLED', 'NOT_OBSERVED', 'PLANNED'])
  await page.goto(url)
  await frame(page, '01   Audit the seller view', 'Edit disabled / Publish missing', 'before')
  await page.getByText('Live only').click()
  assert.equal(await page.locator('#item').isVisible(), false)
  await page.getByText('Live only').click()
  assert.ok(await page.locator('#edit').isDisabled())
  assert.equal(await page.getByText('Publish', { exact: true }).count(), 0)
  const request = before.handoff[0]
  assert.equal(request.evidence.length, 2)
  console.log('Simulated owner approval for disposable demo only:', request.question)
  const plan = await run('Simulated approval', 0, [...audit, '--run', before.id, '--approve-gap', request.areaId])
  assert.equal(plan.status, 'PLAN_READY')
  await writeFile(join(out, 'plan.md'), await readFile(join(cwd, '.ultra-qa/runs', plan.id, 'plan.md')))
  // The author supplies this patch. The CLI only generates the plan.
  await writeFile(market, original.replace('// The demo runner inserts the reference implementation here.',
    () => seller))
  const after = await run('Seller audit after', 0, [...audit, '--run', before.id])
  assert.deepEqual(after.requirements.map(r => r.status), ['CONTROL_OBSERVED', 'CONTROL_OBSERVED', 'CONTROL_OBSERVED', 'PLANNED'])
  assert.deepEqual(after.handoff, [])
  await page.reload()
  await frame(page, '02   Retest the reference patch', '3 controls observed', 'after')
  await page.getByText('Edit item').click()
  await page.getByLabel('Title').fill('Pacific coast')
  await page.getByText('Save', { exact: true }).click()
  await page.reload()
  assert.equal(await page.locator('#name').innerText(), 'Pacific coast')
  await frame(page, '03   Edit, save and reload', 'Draft title persisted', 'saved')
  await page.getByText('Publish', { exact: true }).click()
  await page.reload()
  assert.equal(await page.locator('#state').innerText(), 'Live')
  assert.equal(await page.locator('#name').innerText(), 'Pacific coast')
  await frame(page, '04   Publish and reload', '2 live items', 'live')
  gif('step%d.png', 'marketplace', 800)
  const ultra = ['--mode', 'ultra', '--workers', '1']
  await run('Rendered JavaScript on Node HTTP', 0, ['test', '--url', url, ...ultra])
  await writeFile(market, await readFile('demo/component.html'))
  const component = await run('Web component', 0, ['test', '--url', url, ...ultra])
  assert.ok(component.map.pages[0].features.controls > 0)
  const form = ['test', '--project', resolve('example'), '--mode', 'ultra']
  const broken = await run('Suppressed confirmation', 1, form, 'broken')
  assert.deepEqual(broken.stages.flatMap(s => s.evidence.filter(e => e.status === 'FAILED').map(e => e.test)),
    ['signup/confirmation', 'signup/keyboard-submit'])
  await run('Working confirmation', 0, form)
  const auto = ['test', '--auto', '--project', site, '--visual', 'local', ...ultra]
  const narrow = await run('Static discovery and narrow layout', 1, auto)
  assert.ok(narrow.stages.some(s => s.evidence.some(e => e.status === 'FAILED' && e.test.endsWith('/horizontal-fit'))))
  await page.setViewportSize({ width: 375, height: 380 })
  async function capture(i) {
    await page.setContent(await readFile(statement, 'utf8'))
    const data = await page.screenshot()
    await writeFile(join(out, i ? 'fixed.png' : 'overflow.png'), data)
    await writeFile(join(cwd, 'layout' + i + '.png'), data)
  }
  await capture(0)
  const preview = await run('Preview CSS', 0, ['improve', '--project', site, '--preview'])
  assert.equal(preview.status, 'PREVIEW_READY')
  const applied = await run('Apply to disposable copy', 0, ['resume', '--project', site, '--run', preview.id, '--apply'])
  assert.equal(applied.status, 'TARGET_REACHED')
  assert.ok(applied.applied)
  await run('Static retest', 0, auto)
  await capture(1)
  gif('layout%d.png', 'layout', 375)
  await writeFile(join(out, 'evidence.json'), JSON.stringify(reports, null, 2) + '\n')
  const lines = ['# Recorded runs', '', 'Filtered CLI output. Run IDs identify this capture. Each rerun creates fresh IDs.', '',
    '| Scenario | Result | Exit | Flow-round pairs | Run |', '|---|---|---|---|---|',
    ...reports.map(r => '| ' + [r.title, r.status, r.code, r.total ? r.tested + '/' + r.total : '—', r.id].join(' | ') + ' |'),
    '', '## Observed failures and discrepancies', '']
  for (const r of reports) for (const e of r.checks ?? r.claims ?? []) {
    if (['FAILED', 'DISABLED', 'NOT_OBSERVED'].includes(e.status)) lines.push('- ' + [r.title, e.label, e.status, e.id].filter(Boolean).join(' · '))
  }
  await writeFile(join(out, 'runs.md'), lines.join('\n') + '\n')
  console.log('Evidence:', out)
} finally {
  await browser.close()
  server.close()
}
