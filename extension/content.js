// ==UserScript==
// @name         币安官方合约跟单名额抢位助手 (Open-Source Edition)
// @namespace    https://github.com/superByteDance/binance-copy-helper
// @version      2.0.0
// @description  24h 同源监控币安官方合约跟单带单员空位，发现空位自动唤起官方跟单面板、填入金额/止损并快速提交申请。非场外、不碰私钥与 API Secret。
// @author       superByteDance (MIT License)
// @match        https://www.binance.com/*/copy-trading/lead-details/*
// @match        https://www.binance.info/*/copy-trading/lead-details/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const idMatch = location.pathname.match(/lead-details\/(\d{15,22})/);
  if (!idMatch) return;
  const portfolioId = idMatch[1];

  const cfg = {
    mode: 'FIXED_RATIO', // FIXED_RATIO | FIXED_AMOUNT
    amount: '200',
    stopLoss: '',
    intervalMs: 450,
    cooldownSec: 30,
    dryRun: false
  };

  let running = false;
  let checks = 0;
  let timer = null;

  // React 18 controlled input value setter
  function setReactInputValue(inputEl, val) {
    if (!inputEl) return false;
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    inputEl.focus();
    if (nativeSetter) {
      nativeSetter.call(inputEl, String(val));
    } else {
      inputEl.value = String(val);
    }
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      [880, 1175].forEach((f, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.01, ctx.currentTime + idx * 0.22);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + idx * 0.22 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.22 + 0.2);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(ctx.currentTime + idx * 0.22);
        o.stop(ctx.currentTime + idx * 0.22 + 0.21);
      });
    } catch (_) {}
  }

  function findButtonByText(keywords) {
    const btns = Array.from(document.querySelectorAll('button, [role="button"]'));
    return btns.find((b) => {
      const t = (b.innerText || b.textContent || '').trim();
      return keywords.some((k) => t === k || t.includes(k));
    });
  }

  async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function autoFillAndSubmitOfficialModal() {
    logStatus('⚡ 发现空位，正在唤起官方跟单表单...');
    let copyBtn = findButtonByText(['立即跟单', '跟单', 'Copy']);
    if (!copyBtn || copyBtn.disabled) {
      // If page rendered while full (600/600), persist auto-trigger flag across 1 fast reload
      sessionStorage.setItem('__BN_COPY_AUTO_FIRE__', JSON.stringify({ portfolioId, cfg, ts: Date.now() }));
      location.reload();
      return;
    }

    copyBtn.click();
    await sleep(380);

    // Switch 定比 / 定额 tab
    const tabKeywords = cfg.mode === 'FIXED_RATIO' ? ['定比跟单', 'Fixed Ratio'] : ['定额跟单', 'Fixed Amount'];
    const tabEl = Array.from(document.querySelectorAll('[role="tab"], div, span, button')).find((el) => {
      const t = (el.textContent || '').trim();
      return tabKeywords.includes(t);
    });
    if (tabEl) {
      tabEl.click();
      await sleep(160);
    }

    // Fill amount & optional stop-loss
    const numInputs = Array.from(document.querySelectorAll('input[type="text"], input[type="number"], input:not([type])'))
      .filter((el) => el.offsetParent !== null && !el.disabled && !el.readOnly);

    if (numInputs[0]) {
      setReactInputValue(numInputs[0], cfg.amount);
    }
    if (cfg.stopLoss && Number(cfg.stopLoss) > 0 && numInputs[1]) {
      setReactInputValue(numInputs[1], cfg.stopLoss);
    }

    // Ensure official service agreement checkbox is checked
    const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    for (const cb of checkboxes) {
      if (!cb.checked) cb.click();
    }

    await sleep(180);
    if (cfg.dryRun) {
      logStatus('✅ 已完成官网表单预填（干跑模式·未点提交）');
      return;
    }

    const confirmBtn = findButtonByText(['确认', '确认跟单', 'Confirm']);
    if (confirmBtn && !confirmBtn.disabled) {
      confirmBtn.click();
      logStatus('🎉 已自动点击官方「确认」提交跟单申请！');
    } else {
      logStatus('⚠️ 已填好金额，请手动点最后一下确认按钮！');
    }
  }

  async function pollOnce() {
    if (!running) return;
    checks += 1;
    const t0 = performance.now();
    try {
      const res = await fetch(
        `${location.origin}/bapi/futures/v1/friendly/future/copy-trade/lead-portfolio/detail?portfolioId=${portfolioId}`,
        { credentials: 'include' }
      );
      const ms = Math.round(performance.now() - t0);

      if (res.status === 429) {
        logStatus(`HTTP 429 触发限频，自动冷却 ${cfg.cooldownSec}s...`);
        timer = setTimeout(pollOnce, cfg.cooldownSec * 1000);
        return;
      }

      const json = await res.json();
      const d = json?.data || {};
      const max = Number(d.finalEffectiveMaxCopyCount || d.riskControlMaxCopyCount || d.maxCopyCount || 600);
      const cur = Number(d.currentCopyCount ?? max);

      updatePanelCap(d.nickname || portfolioId, cur, max, ms);

      if (cur < max) {
        running = false;
        updateBtnState();
        beep();
        await autoFillAndSubmitOfficialModal();
        return;
      }
    } catch (err) {
      logStatus(`请求抖动: ${err.message}，3s 后重试`);
      timer = setTimeout(pollOnce, 3000);
      return;
    }

    const jitter = Math.floor(Math.random() * 90);
    timer = setTimeout(pollOnce, Math.max(250, Number(cfg.intervalMs) || 450) + jitter);
  }

  // Mount compact floating assistant UI
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;right:18px;bottom:18px;width:320px;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,0.18);padding:14px;z-index:999999;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;font-size:12.5px;';
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <strong style="font-size:14px;color:#1d63dc;">⚡ 币安跟单抢位助手 v2.0</strong>
      <span style="font-size:11px;background:#f0fdf4;color:#16a34a;padding:2px 7px;border-radius:99px;font-weight:700;">免费开源</span>
    </div>
    <div id="bch-cap" style="font-family:monospace;font-size:13px;font-weight:700;margin-bottom:8px;color:#475569;">项目 ${portfolioId.slice(-6)} · 待启动</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
      <div>
        <div style="color:#64748b;margin-bottom:2px;">跟单方式</div>
        <select id="bch-mode" style="width:100%;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:0 6px;">
          <option value="FIXED_RATIO">定比跟单</option>
          <option value="FIXED_AMOUNT">定额跟单</option>
        </select>
      </div>
      <div>
        <div style="color:#64748b;margin-bottom:2px;">金额 (USDT)</div>
        <input id="bch-amt" type="number" value="200" style="width:100%;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:0 8px;" />
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
      <div>
        <div style="color:#64748b;margin-bottom:2px;">止损 (USDT·选填)</div>
        <input id="bch-sl" type="number" placeholder="留空不设" style="width:100%;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:0 8px;" />
      </div>
      <div>
        <div style="color:#64748b;margin-bottom:2px;">轮询间隔 (ms)</div>
        <input id="bch-int" type="number" value="450" style="width:100%;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:0 8px;" />
      </div>
    </div>
    <label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;color:#475569;cursor:pointer;">
      <input id="bch-dry" type="checkbox" /> 仅自动填表·不点最后确认（干跑测试）
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <button id="bch-start" style="height:34px;background:#1d63dc;color:#fff;border:none;border-radius:7px;font-weight:700;cursor:pointer;">启动蹲守</button>
      <button id="bch-stop" disabled style="height:34px;background:#e2e8f0;color:#64748b;border:none;border-radius:7px;font-weight:700;cursor:pointer;">停止</button>
    </div>
    <div id="bch-status" style="margin-top:8px;font-size:11.5px;color:#64748b;line-height:1.4;">就绪：请先确保当前币安网页已登录</div>
  `;
  document.body.appendChild(panel);

  function logStatus(txt) {
    const el = document.getElementById('bch-status');
    if (el) el.textContent = txt;
  }

  function updatePanelCap(name, cur, max, ms) {
    const el = document.getElementById('bch-cap');
    if (el) {
      el.textContent = `${name}｜${cur} / ${max} (#${checks} · ${ms}ms)`;
      el.style.color = cur < max ? '#16a34a' : '#dc2626';
    }
  }

  function updateBtnState() {
    document.getElementById('bch-start').disabled = running;
    document.getElementById('bch-stop').disabled = !running;
  }

  document.getElementById('bch-start').addEventListener('click', () => {
    cfg.mode = document.getElementById('bch-mode').value;
    cfg.amount = document.getElementById('bch-amt').value;
    cfg.stopLoss = document.getElementById('bch-sl').value;
    cfg.intervalMs = Number(document.getElementById('bch-int').value) || 450;
    cfg.dryRun = document.getElementById('bch-dry').checked;
    running = true;
    updateBtnState();
    logStatus('正在高频监控官方跟单名额...');
    pollOnce();
  });

  document.getElementById('bch-stop').addEventListener('click', () => {
    running = false;
    if (timer) clearTimeout(timer);
    updateBtnState();
    logStatus('已手动停止监控');
  });

  // Resume immediate submit if page reloaded right on slot drop
  try {
    const pending = JSON.parse(sessionStorage.getItem('__BN_COPY_AUTO_FIRE__') || 'null');
    if (pending && pending.portfolioId === portfolioId && Date.now() - pending.ts < 15000) {
      sessionStorage.removeItem('__BN_COPY_AUTO_FIRE__');
      Object.assign(cfg, pending.cfg || {});
      setTimeout(() => autoFillAndSubmitOfficialModal(), 1200);
    }
  } catch (_) {}
})();
