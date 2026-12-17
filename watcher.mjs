import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { connect, status, chartUrl, submit, publish, notify } from './lib.mjs';
import { extractFromText } from './extract.mjs';
import { checkChat } from './chat.mjs';

const DIR = new URL('.', import.meta.url).pathname;
fs.mkdirSync(`${DIR}out`, { recursive: true });
let busy = false, lastAgent = 0;

async function onOpen(page, ctx, st) {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const out = `${DIR}out/${ts}`; fs.mkdirSync(out, { recursive: true });
  notify('Chart OPEN, deadline ' + st.body.deadline);
  const tab = await ctx.newPage();
  const net = [];
  tab.on('response', async r => { try { net.push({ url: r.url().replace(/quizSign=[^&]+/, 'quizSign=X'), status: r.status() }); } catch {} });
  await tab.goto(await chartUrl(page), { waitUntil: 'networkidle' }).catch(() => {});
  const html = await tab.content();
  const bodyText = await tab.evaluate(() => document.body.innerText).catch(() => '');
  fs.writeFileSync(`${out}/page.html`, html);
  fs.writeFileSync(`${out}/text.txt`, bodyText);
  fs.writeFileSync(`${out}/network.json`, JSON.stringify(net, null, 1));
  await tab.screenshot({ path: `${out}/shot.png`, fullPage: true }).catch(() => {});
  fs.writeFileSync(`${DIR}out/LATEST`, out);
  const hit = extractFromText(html) || extractFromText(bodyText);
  if (hit) {
    notify('Heuristic extracted ' + Object.keys(hit.values).length + ' values, publishing');
    const link = publish(DIR, hit.assignment, hit.values, 'Extracted by tier-0 heuristic.');
    const res = await submit(page, link);
    notify('Submit result ' + JSON.stringify(res.body));
    if (res.body.score >= 1) return true;
  }
  if (Date.now() - lastAgent > 120000) {
    lastAgent = Date.now();
    notify('Starting claude agent');
    const runbook = fs.readFileSync(`${DIR}RUNBOOK.md`, 'utf8').replaceAll('{{OUT}}', out);
    const log = fs.openSync(`${DIR}out/agent-${ts}.log`, 'w');
    spawn('claude', ['-p', runbook, '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash,Read,Write,Edit'],
      { cwd: DIR, stdio: ['ignore', log, log], detached: true }).unref();
  }
  return false;
}

let { ctx, page } = await connect();
let errStreak = 0;
async function fresh() {
  try { if (page.isClosed()) throw 0; await page.evaluate(() => 1); return; } catch {}
  ({ ctx, page } = await connect());
}
notify('watcher started');
setInterval(async () => {
  if (busy) return; busy = true;
  try {
    await fresh();
    const st = await status(page);
    errStreak = 0;
    if (st.http !== 200) { notify('status http ' + st.http + ' ' + JSON.stringify(st.body)); await page.reload().catch(() => {}); }
    else if (st.body.active) { if (st.body.score < 1) await onOpen(page, ctx, st); }
  } catch (e) { if (errStreak++ === 0) notify('error ' + e.message.split('\n')[0]); else fs.appendFileSync(`${DIR}out/events.log`, `${new Date().toISOString()} error(repeat) ${e.message.split('\n')[0]}\n`); }
  finally { busy = false; }
}, 30000);

let chatBusy = false;
setInterval(async () => {
  if (chatBusy) return; chatBusy = true;
  try { await checkChat(ctx); } catch (e) { notify('chat error ' + e.message); }
  finally { chatBusy = false; }
}, 60000);
