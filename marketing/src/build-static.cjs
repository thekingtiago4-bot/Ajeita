// Renders every static piece into kit/. Usage: node src/build-static.cjs [filter]
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const items = require('./static.cjs');
const OUT = path.join(__dirname, '../kit');
const TMP = path.join(__dirname, '../build/html');
(async () => {
  const filter = process.argv[2];
  fs.mkdirSync(TMP, { recursive: true });
  const b = await chromium.launch();
  for (const it of items.filter((i) => !filter || i.file.includes(filter))) {
    const out = path.join(OUT, it.file);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const html = path.join(TMP, it.file.replace(/[\/.]/g, '_') + '.html');
    fs.writeFileSync(html, it.html);
    const ctx = await b.newContext({
      viewport: { width: it.w, height: it.h },
      deviceScaleFactor: it.pdf ? 1 : 1,
    });
    const p = await ctx.newPage();
    await p.goto('file://' + html, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(150);
    if (it.pdf)
      await p.pdf({
        path: out,
        width: it.pdf.width,
        height: it.pdf.height,
        printBackground: true,
        pageRanges: '',
      });
    else await p.screenshot({ path: out });
    await ctx.close();
    console.log('ok', it.file);
  }
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
