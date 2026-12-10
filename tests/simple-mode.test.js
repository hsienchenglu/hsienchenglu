/*
 * 簡單模式與固定身分。
 *
 * 需求是「印傭不會用」。真正的解法不是把設定頁做得更好懂，
 * 是讓她根本不需要進設定頁——所以測的重點是：
 *   1 選一次身分，帳號語言全設好，使用者一個字都不用打
 *   2 畫面上只剩一顆按鈕，其餘可按的東西都收起來
 *   3 兩支手機的帳號互相對得上（差一個字母就永遠接不通）
 */
const { launch, openApp, reporter, onScreen } = require('./lib');

(async () => {
  const browser = await launch();
  const { ok, done } = reporter();
  const visible = (page, sel) => page.locator(sel).isVisible();

  /** 開啟並選好身分 */
  const asProfile = async (name) => {
    const page = await openApp(browser);
    await page.locator('.profile-btn', { hasText: name }).click();
    await page.waitForTimeout(550);
    return page;
  };

  // ── 第一次開啟：問一次身分，不是丟一張設定表
  {
    const page = await openApp(browser);
    ok('第一次開啟停在選身分', await onScreen(page, 'screenProfile'));
    ok('兩個身分都列出來', (await page.locator('.profile-btn').count()) === 2);
    const txt = await page.locator('#profileList').textContent();
    ok('看得到是誰、說什麼語言',
      txt.includes('Boss') && txt.includes('Widiya'), txt.trim());
    await page.close();
  }

  // ── 選了 Widiya：帳號、對方、語言一次設好
  {
    const page = await asProfile('Widiya');
    const p = await page.evaluate(() => ({
      account: prefs.account, peer: prefs.peer,
      lang: prefs.lang, uiLang: prefs.uiLang, simple: prefs.simple,
    }));
    ok('帳號設成 widiya', p.account === 'widiya', JSON.stringify(p));
    ok('對方是 boss', p.peer === 'boss');
    ok('講印尼文、介面也是印尼文', p.lang === 'id' && p.uiLang === 'id');
    ok('自動開啟簡單模式', p.simple === true);
    ok('直接進主畫面，不經過設定頁', await onScreen(page, 'screenMain'));
    await page.close();
  }

  // ── 畫面上只剩一顆按鈕
  {
    const page = await asProfile('Widiya');
    ok('沒有撥號輸入框', !(await visible(page, '#inputPeer')));
    ok('沒有通話紀錄', !(await visible(page, '#noHistory')));
    ok('沒有語言切換鍵', !(await visible(page, '#btnUiLang')));
    ok('撥號按鈕還在', await visible(page, '#btnCall'));

    const label = (await page.locator('#btnCall').textContent()).trim();
    ok('按鈕直接寫出要打給誰', label.includes('boss'), label);
    ok('按鈕是印尼文', label.toLowerCase().includes('telepon'), label);
    await page.close();
  }

  // ── 按一下就撥出去，不用先打對方帳號
  {
    const page = await asProfile('Widiya');
    await page.click('#btnCall');
    await page.waitForTimeout(450);
    ok('按一下就進到通話畫面', await onScreen(page, 'screenCall'));
    ok('打給的是 boss',
      (await page.locator('#callPeer').textContent()).trim() === 'boss');
    await page.close();
  }

  // ── Boss 那一支是對稱的
  {
    const page = await asProfile('Boss');
    const p = await page.evaluate(() => ({
      account: prefs.account, peer: prefs.peer, lang: prefs.lang, uiLang: prefs.uiLang,
    }));
    ok('Boss 的帳號與語言都相反',
      p.account === 'boss' && p.peer === 'widiya' && p.lang === 'zh' && p.uiLang === 'zh',
      JSON.stringify(p));
    const label = (await page.locator('#btnCall').textContent()).trim();
    ok('按鈕寫中文、打給 widiya',
      label.includes('撥給') && label.includes('widiya'), label);
    await page.close();
  }

  // ── 帳號必須互相對得上，差一個字母就永遠接不通
  {
    const page = await openApp(browser);
    ok('兩邊互相指得到對方', await page.evaluate(() =>
      PROFILES.boss.peer === PROFILES.widiya.account
      && PROFILES.widiya.peer === PROFILES.boss.account));
    ok('兩邊帳號不一樣', await page.evaluate(() =>
      PROFILES.boss.account !== PROFILES.widiya.account));
    ok('帳號都是小寫（比對前會轉小寫，大寫寫在這裡只會誤導）',
      await page.evaluate(() => Object.values(PROFILES)
        .every((p) => p.account === p.account.toLowerCase()
          && p.peer === p.peer.toLowerCase())));
    await page.close();
  }

  // ── 選過就不再問
  {
    const page = await asProfile('Widiya');
    await page.reload();
    await page.waitForTimeout(650);
    ok('重開不會再問身分', !(await onScreen(page, 'screenProfile')));
    ok('重開直接到主畫面', await onScreen(page, 'screenMain'));
    await page.close();
  }

  // ── 老闆要完整畫面時關得掉
  {
    const page = await asProfile('Boss');
    await page.click('#btnSettings');
    await page.waitForTimeout(350);
    ok('設定頁的勾選反映現況', await page.locator('#setSimple').isChecked());

    await page.uncheck('#setSimple');
    await page.waitForTimeout(300);
    await page.click('#btnSettingsBack');
    await page.waitForTimeout(350);
    ok('關掉之後輸入框回來了', await visible(page, '#inputPeer'));
    ok('通話紀錄那一區也回來了', await visible(page, '#noHistory'));
    await page.close();
  }

  // ── 手機換人用
  {
    const page = await asProfile('Boss');
    await page.click('#btnSettings');
    await page.waitForTimeout(350);
    ok('設定頁寫出目前是誰',
      (await page.locator('#profileLabel').textContent()).includes('Boss'));

    await page.click('#btnChangeProfile');
    await page.waitForTimeout(350);
    ok('可以重新選身分', await onScreen(page, 'screenProfile'));

    await page.locator('.profile-btn', { hasText: 'Widiya' }).click();
    await page.waitForTimeout(550);
    ok('換人之後帳號跟著換',
      (await page.evaluate(() => prefs.account)) === 'widiya');
    ok('語言也跟著換',
      (await page.evaluate(() => prefs.lang)) === 'id');
    await page.close();
  }

  await browser.close();
  process.exit(done() ? 1 : 0);
})();
