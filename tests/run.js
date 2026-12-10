#!/usr/bin/env node
/*
 * 跑完 tests/ 底下所有的 *.test.js。
 *
 * 自己起一個靜態伺服器再關掉，所以不必先手動開。測試需要 HTTPS 或
 * localhost 才拿得到 crypto.subtle（登入門檻會用到），所以不能用 file://。
 *
 *   node tests/run.js              全部跑
 *   node tests/run.js simple       只跑檔名含 simple 的
 */
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const PORT = Number(process.env.ZHID_TEST_PORT || 8899);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};

function serve() {
  const server = http.createServer((req, res) => {
    // 只服務 web/ 底下的檔案，順便擋掉 ../ 這種路徑
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.join(WEB, rel);
    if (!file.startsWith(WEB)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(PORT, () => resolve(server));
  });
}

const run = (file) => new Promise((resolve) => {
  const p = spawn(process.execPath, [file], { stdio: 'inherit', cwd: ROOT });
  p.on('close', (code) => resolve(code === 0));
});

(async () => {
  const filter = process.argv[2];
  const files = fs.readdirSync(__dirname)
    .filter((f) => f.endsWith('.test.js'))
    .filter((f) => !filter || f.includes(filter))
    .sort();

  if (!files.length) {
    console.log(filter ? `沒有符合「${filter}」的測試` : '找不到任何測試');
    process.exit(1);
  }

  let server;
  try {
    server = await serve();
  } catch (e) {
    console.error(`起不了測試伺服器（port ${PORT}）：${e.message}`);
    console.error('已經有東西佔著這個埠的話，用 ZHID_TEST_PORT 換一個。');
    process.exit(1);
  }

  const failed = [];
  for (const f of files) {
    console.log(`\n━━━ ${f} ━━━`);
    if (!await run(path.join(__dirname, f))) failed.push(f);
  }
  server.close();

  console.log('\n' + '═'.repeat(44));
  if (failed.length) {
    console.log(`${failed.length} / ${files.length} 支測試失敗：${failed.join('、')}`);
    process.exit(1);
  }
  console.log(`${files.length} 支測試全部通過`);
})();
