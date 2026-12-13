import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PROFILE_DIR = path.join(os.homedir(), '.binance-copy-helper-chromium');
const PORT = Number(process.env.PORT || 17888);

let browserContext = null;
let activePage = null;

async function ensureBrowser(targetUrl = 'https://www.binance.com/zh-CN/copy-trading') {
  if (!browserContext) {
    browserContext = await chromium.launchPersistentContext(PROFILE_DIR, {
      headless: false,
      viewport: { width: 1360, height: 860 },
      args: ['--disable-blink-features=AutomationControlled']
    });
  }
  if (!activePage || activePage.isClosed()) {
    activePage = browserContext.pages()[0] || (await browserContext.newPage());
    await activePage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  }
  return activePage;
}

function sendJson(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return sendJson(res, 200, { ok: true });
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);

  if (u.pathname === '/api/ping') {
    return sendJson(res, 200, { ok: true, engine: 'playwright-local-v2' });
  }

  if (u.pathname === '/api/open-login') {
    const targetUrl = u.searchParams.get('url') || 'https://www.binance.com/zh-CN/copy-trading';
    await ensureBrowser(targetUrl);
    return sendJson(res, 200, { ok: true });
  }

  if (u.pathname === '/api/lead-detail') {
    const portfolioId = u.searchParams.get('portfolioId');
    const origin = u.searchParams.get('origin') || 'https://www.binance.com';
    try {
      const apiUrl = `${origin}/bapi/futures/v1/friendly/future/copy-trade/lead-portfolio/detail?portfolioId=${encodeURIComponent(portfolioId)}`;
      const r = await fetch(apiUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36' }
      });
      const json = await r.json();
      return sendJson(res, 200, json);
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (u.pathname === '/api/snipe-submit' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    const pageUrl = `https://www.binance.com/zh-CN/copy-trading/lead-details/${body.portfolioId}`;
    const page = await ensureBrowser(pageUrl);
    if (!page.url().includes(String(body.portfolioId))) {
      await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });
    }
    await page.bringToFront();

    const copyBtn = page.locator('button:has-text("跟单"), button:has-text("立即跟单"), button:has-text("Copy")').first();
    await copyBtn.click({ timeout: 5000 });

    const tabText = body.copyMode === 'FIXED_RATIO' ? '定比跟单' : '定额跟单';
    const tab = page.locator(`text=${tabText}`).first();
    if (await tab.isVisible().catch(() => false)) await tab.click();

    const inputs = page.locator('input:visible');
    if ((await inputs.count()) > 0) {
      await inputs.nth(0).fill(String(body.amount || '200'));
    }
    if (body.stopLoss && Number(body.stopLoss) > 0 && (await inputs.count()) > 1) {
      await inputs.nth(1).fill(String(body.stopLoss));
    }

    const cb = page.locator('input[type="checkbox"]').first();
    if ((await cb.isVisible().catch(() => false)) && !(await cb.isChecked().catch(() => true))) {
      await cb.check();
    }

    if (!body.dryRun) {
      const confirmBtn = page.locator('button:has-text("确认"), button:has-text("Confirm")').first();
      await confirmBtn.click({ timeout: 4000 });
    }

    return sendJson(res, 200, {
      ok: true,
      message: body.dryRun ? '已在持久化浏览器完成填表预览（未点提交）' : '🎉 已通过本地持久化浏览器完成官方跟单提交！'
    });
  }

  // Serve static web UI
  const filePath = u.pathname === '/' ? path.join(ROOT_DIR, 'index.html') : path.join(ROOT_DIR, u.pathname);
  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath);
    const ct = ext === '.js' ? 'application/javascript; charset=utf-8' : 'text/html; charset=utf-8';
    res.writeHead(200, { 'Content-Type': ct });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n⚡ 币安跟单助手本地工作台已启动: http://127.0.0.1:${PORT}\n`);
});
