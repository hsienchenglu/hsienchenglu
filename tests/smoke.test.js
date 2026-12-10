/*
 * 整條主要路徑：開啟 → 登入 → 選身分 → 撥號 → 掛斷 → 設定頁。
 *
 * 這支的用途是「有沒有改壞什麼」，不深入單一功能。改動碰到啟動流程時
 * 先跑它——前面幾個畫面只要有一個卡住，後面全部都用不了。
 */
const { launch, openApp, reporter, onScreen, thisMonthPassword } = require('./lib');

(async () => {
  const browser = await launch();
  const { ok, done } = reporter();
  const errs = [];

  // 登入門檻可以開關（REQUIRE_PASSWORD），所以不放行、照設定走哪條路就測哪條
  const page = await openApp(browser, { keepGate: true });
  page.on('pageerror', (e) => errs.push(String(e)));

  const needsPassword = await page.evaluate(() => REQUIRE_PASSWORD);
  console.log(`（目前設定：${needsPassword ? '要密碼' : '不要密碼'}）`);

  if (needsPassword) {
    ok('先停在登入頁', await onScreen(page, 'screenGate'));
    ok('還沒登入就不連線', await page.evaluate(() => !Standby.stream));
    await page.fill('#gatePass', thisMonthPassword());
    await page.click('#btnGate');
    await page.waitForTimeout(600);
  } else {
    ok('關掉密碼時不會停在登入頁', !(await onScreen(page, 'screenGate')));
  }

  // ── 接著問身分，不是丟設定表給使用者填
  ok('一開始就問身分', await onScreen(page, 'screenProfile'));
  await page.locator('.profile-btn', { hasText: 'Boss' }).click();
  await page.waitForTimeout(600);
  ok('選完直接進主畫面', await onScreen(page, 'screenMain'));

  // ── 撥得出去也掛得掉
  await page.click('#btnCall');
  await page.waitForTimeout(500);
  ok('一顆按鈕就撥得出去', await onScreen(page, 'screenCall'));

  await page.evaluate(() => Call.end(false));
  await page.waitForTimeout(400);
  ok('掛得掉', (await page.evaluate(() => Call.active)) === false);
  ok('掛斷後回到主畫面', await onScreen(page, 'screenMain'));

  // ── 設定頁的東西沒有被改動弄不見
  await page.click('#btnSettings');
  await page.waitForTimeout(400);
  const fields = ['setAccount', 'setPeer', 'setDbUrl', 'setRing', 'setRingVol',
                  'setSimple', 'setServerTts', 'setAutoListen', 'setAutoSpeak'];
  for (const id of fields) {
    ok(`設定頁的 ${id} 還在`, (await page.locator('#' + id).count()) === 1);
  }
  ok('字級三個選項都在', (await page.locator('input[name="textsize"]').count()) === 3);
  ok('通話語言三個選項都在', (await page.locator('input[name="lang"]').count()) === 3);
  ok('介面語言三個選項都在', (await page.locator('input[name="uilang"]').count()) === 3);
  ok('版本號有顯示', (await page.locator('#versionLabel').textContent()).trim().length > 0);

  ok('全程沒有 JS 錯誤', errs.length === 0, errs.join(' | '));

  await browser.close();
  process.exit(done() ? 1 : 0);
})();
