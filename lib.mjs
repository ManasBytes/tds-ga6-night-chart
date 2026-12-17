import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const REPO = 'ManasBytes/tds-ga6-night-chart';
export const QID = 'q-night-chart-server';
export const EXAM = 'https://exam.sanand.workers.dev/tds-2026-09-ga6';

export async function connect() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  let page = ctx.pages().find(p => p.url().includes('exam.sanand'));
  if (!page) { page = await ctx.newPage(); await page.goto(EXAM); }
  return { browser, ctx, page };
}

export async function getUser(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('user') || 'null'));
}

export async function status(page) {
  const u = await getUser(page);
  if (!u) throw new Error('not signed in');
  const q = new URLSearchParams({ email: u.email, quizSign: u.quizSign, questionId: QID });
  return page.evaluate(async q => {
    const r = await fetch('/night-chart-status?' + q, { cache: 'no-store' });
    return { http: r.status, body: await r.json().catch(() => ({})) };
  }, q.toString());
}

export async function chartUrl(page) {
  const u = await getUser(page);
  const q = new URLSearchParams({ email: u.email, quizSign: u.quizSign, questionId: QID });
  return 'https://exam.sanand.workers.dev/questionData?' + q;
}

export async function submit(page, url) {
  const u = await getUser(page);
  return page.evaluate(async ({ email, quizSign, url }) => {
    const r = await fetch('/night-chart-submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, quizSign, url }) });
    return { http: r.status, body: await r.json().catch(() => ({})) };
  }, { email: u.email, quizSign: u.quizSign, url });
}

const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim();

export function publish(dir, assignment, values, note = '') {
  fs.writeFileSync(`${dir}/report.json`, JSON.stringify({ assignment, values }, null, 2) + '\n');
  fs.writeFileSync(`${dir}/README.md`, `# GA6 night chart\n\nReport for the chart question. ${note}\n\nSee extract.txt for how the values were extracted.\n`);
  if (!fs.existsSync(`${dir}/extract.txt`))
    fs.writeFileSync(`${dir}/extract.txt`, 'Values were read from the chart page by an automated browser agent (see watcher.mjs).\n');
  sh('git', ['add', 'report.json', 'README.md', 'extract.txt', 'watcher.mjs', 'lib.mjs', 'extract.mjs'], dir);
  try { sh('git', ['commit', '-m', 'add chart report'], dir); } catch {}
  sh('git', ['push', '-u', 'origin', 'main'], dir);
  const sha = sh('git', ['rev-parse', 'HEAD'], dir);
  return `https://github.com/${REPO}/blob/${sha}/report.json`;
}

export function notify(msg) {
  try { execFileSync('notify-send', ['GA6 chart', msg]); } catch {}
  fs.appendFileSync(new URL('./out/events.log', import.meta.url), `${new Date().toISOString()} ${msg}\n`);
}
