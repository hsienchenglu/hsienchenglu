/*
 * 測試共用的東西。
 *
 * 重點是別再把瀏覽器路徑寫死：容器換一次版本號就變一次
 * （踩過 chromium-1194 → 1243），寫死的話整組測試一起壞掉。
 * 讓 Playwright 自己解析才是對的。
 */
const { chromium } = require('playwright');

const BASE = process.env.ZHID_TEST_URL || 'http://localhost:8899';

/** 統一的啟動方式，路徑由 Playwright 自己決定 */
async function launch() {
  return chromium.launch({ executablePath: chromium.executablePath() });
}

/**
 * 每個測試都要的假物件。
 *
 * 真的語音辨識、語音合成、SSE 在無頭瀏覽器裡要嘛不存在、要嘛會卡住，
 * 所以一律換掉。另外**先讓每月密碼的門檻放行**——除了登入本身的測試，
 * 其他測試測的都不是登入，不該被擋在門外。
 */
function baseMocks(opts) {
  const o = opts || {};

  window.__streams = 0;
  window.EventSource = function () {
    window.__streams++;
    return { addEventListener() {}, removeEventListener() {}, close() {} };
  };

  class FakeRec {
    start() { this.live = true; window.__rec = this; }
    stop() { this.finish(); }
    abort() { this.live = false; }
    finish() { if (!this.live) return; this.live = false; this.onend && this.onend(); }
  }
  window.SpeechRecognition = FakeRec;
  window.webkitSpeechRecognition = FakeRec;

  const tts = {
    speaking: false, pending: false, paused: false,
    getVoices: () => [{ lang: 'zh-TW' }, { lang: 'id-ID' }, { lang: 'en-US' }],
    cancel() {}, resume() {}, addEventListener() {},
    speak(u) {
      if (!String(u.text).trim()) return;   // 解鎖用的空白句不算
      setTimeout(() => u.onstart && u.onstart(), 5);
      setTimeout(() => u.onend && u.onend(), 30);
    },
  };
  Object.defineProperty(window, 'speechSynthesis', { get: () => tts, configurable: true });
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };

  if (!o.keepGate) {
    const d = new Date();
    localStorage.setItem('zhid.pass', d.getFullYear() + '-' + (d.getMonth() + 1));
  }

  if (o.prefs) {
    // addInitScript 在重新載入時會再跑一次，直接覆蓋會把 App 存的設定洗掉
    if (!localStorage.getItem('zhid.prefs')) {
      localStorage.setItem('zhid.prefs', JSON.stringify(o.prefs));
    }
  }
}

/**
 * Firebase 的標準攔截：讀取（SSE）讓它失敗沒關係，
 * 但**寫入要成功**，否則撥出去會立刻被判定失敗，測到的就不是要測的東西。
 */
async function routeFirebase(page) {
  await page.route(/firebasedatabase\.app\/.*\.json.*/, (r) => (
    r.request().method() === 'GET'
      ? r.abort()
      : r.fulfill({ status: 200, contentType: 'application/json', body: '{"name":"k1"}' })
  ));
}

/** 開一個已經準備好的分頁 */
async function openApp(browser, opts) {
  const o = opts || {};
  const page = await browser.newPage({
    viewport: o.viewport || { width: 390, height: 800 },
    userAgent: o.userAgent,
  });
  await page.addInitScript(baseMocks, { keepGate: o.keepGate, prefs: o.prefs });
  await routeFirebase(page);
  if (o.blockApi !== false) await page.route('**/api/**', (r) => r.abort());
  await page.goto(BASE + '/index.html');
  await page.waitForTimeout(o.settle || 450);
  return page;
}

/** 計分板。回傳的 done() 決定整支測試的結束碼。 */
function reporter() {
  let fail = 0;
  const ok = (label, cond, detail) => {
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? '  → ' + detail : ''}`);
    if (!cond) fail++;
  };
  const done = () => {
    console.log(fail === 0 ? '\n全部通過' : `\n${fail} 項失敗`);
    return fail;
  };
  return { ok, done };
}

/** 某個畫面是不是正在顯示 */
const onScreen = (page, id) =>
  page.locator('#' + id).evaluate((e) => e.classList.contains('active'));

/** 一月到十二月的密碼，給需要通過登入的測試用 */
const PASSWORDS = ['A6B648', '52C6D4', '35D86C', 'F6277A', '74D911', '59EEDA',
                   '139DE5', 'DCCCB5', 'EA10DD', '675FE4', '7D28CD', 'DDA173'];

const thisMonthPassword = () => PASSWORDS[new Date().getMonth()];

module.exports = {
  BASE, launch, baseMocks, routeFirebase, openApp,
  reporter, onScreen, PASSWORDS, thisMonthPassword,
};
