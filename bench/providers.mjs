import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const provider = process.argv[2];
assert.ok(['claude', 'codex'].includes(provider), 'Specify claude or codex. This sends synthetic data and screenshots.');
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
mkdirSync('.ultra-qa', { recursive: true });
const project = mkdtempSync(join('.ultra-qa', 'ultra-prices-'));
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Print options</title><style>body{font:18px system-ui;color:#163654;margin:24px}label,output{display:block;padding:10px}output{background:#caf0dc}</style>
<h1>Print options</h1>
<label>Size <select><option>Small</option><option>Large</option></select></label>
<label><input type="checkbox">Frame + R$ 5</label><label><input type="checkbox">Wrap + R$ 7</label>
<output aria-live="polite">R$ 10</output>
<script>
document.onchange = () => {
  const [x,y] = [...document.querySelectorAll('input')].map(el => el.checked);
  const base = document.querySelector('select').selectedIndex ? 20 : 10;
  document.querySelector('output').value = 'R$ ' + (base + 5*x + 7*y - (x && y ? 1 : 0));
};
</script></html>`;
for (const mode of ['ultra', 'standard']) {
  const defect = mode === 'ultra';
  writeFileSync(join(project, 'index.html'), defect ? page : page.replace(' - (x && y ? 1 : 0)', ''));
  const result = spawnSync(process.execPath, [cli, 'test', '--project', project, '--auto', '--mode', mode,
    '--agents', provider, '--workers', defect ? '2' : '1', ...(defect ? ['--visual', provider] : [])],
  { encoding: 'utf8', timeout: 330000 });
  const report = JSON.parse(result.stdout);
  const prices = report.stages.flatMap(stage => stage.evidence.filter(item => item.price?.before !== undefined));
  const { id, status, agents, review, visual, tested, total } = report;
  console.log(JSON.stringify({ id, provider, mode, status, tested, total, blockers: agents.map(a => a.blocker),
    scenarios: agents.flatMap(a => a.scenarios ?? []), prices: prices.map(p => p.price), review,
    ratings: visual?.ratings?.length, limitation: visual?.limitation }));
  try {
    assert.equal(report.provider, provider);
    assert.equal(agents.length, defect ? 2 : 1);
    assert.ok(agents.every(a => a.selected.length && !a.blocker));
    assert.equal(tested, total);
    assert.equal(report.stages.length, defect ? 3 : 1);
    assert.ok(prices.length >= report.stages.length);
    assert.ok(prices.every(({ price: p }) => p.restored === p.before && p.expected - p.actual === Number(defect) * 100));
    assert.equal(status, defect ? 'FAILED' : 'PASSED');
    assert.equal(result.status, Number(defect));
    if (defect) {
      assert.equal(review?.reason, 'observed-failure');
      assert.ok(prices.some(p => review.evidence.includes(p.id)));
      assert.equal(visual.mode, provider);
      assert.equal(visual.limitation, undefined);
      assert.equal(visual.ratings.length, 6);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
