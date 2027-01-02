// Renders the launch videos frame by frame and muxes the jingle. Usage:
//   node src/build-videos.cjs            → all videos
//   node src/build-videos.cjs --stills   → a few frames per video into build/stills (quick check)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const videos = require('./videos.cjs');
const ROOT = path.join(__dirname, '..');
const FPS = 30;
(async () => {
  const stills = process.argv.includes('--stills');
  const only = process.argv.find((x) => /^\d\d$/.test(x));
  const b = await chromium.launch();
  for (const v of videos.filter((x) => !only || path.basename(x.file).startsWith(only))) {
    const html = path.join(ROOT, 'build/html', path.basename(v.file) + '.html');
    fs.mkdirSync(path.dirname(html), { recursive: true });
    fs.writeFileSync(html, v.html);
    const ctx = await b.newContext({ viewport: { width: v.w, height: v.h } });
    const p = await ctx.newPage();
    await p.goto('file://' + html);
    await p.evaluate(() => document.fonts.ready);
    const name = path.basename(v.file, '.mp4');
    if (stills) {
      const dir = path.join(ROOT, 'build/stills');
      fs.mkdirSync(dir, { recursive: true });
      const n = Math.ceil(v.dur / 1.2);
      for (let i = 0; i < n; i++) {
        const t = Math.min(v.dur - 0.05, 0.9 + i * 1.2);
        await p.evaluate((t) => window.render(t), t);
        await p.screenshot({
          path: path.join(dir, `${name}-${String(i).padStart(2, '0')}.jpg`),
          type: 'jpeg',
          quality: 70,
        });
      }
    } else {
      const dir = path.join(ROOT, 'build/frames', name);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const frames = Math.round(v.dur * FPS);
      for (let i = 0; i < frames; i++) {
        await p.evaluate((t) => window.render(t), i / FPS);
        await p.screenshot({
          path: path.join(dir, `${String(i).padStart(5, '0')}.jpg`),
          type: 'jpeg',
          quality: 92,
        });
      }
      const out = path.join(ROOT, 'kit', v.file);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      execFileSync('ffmpeg', [
        '-loglevel',
        'error',
        '-y',
        '-framerate',
        String(FPS),
        '-i',
        path.join(dir, '%05d.jpg'),
        '-i',
        path.join(ROOT, 'build/audio', v.audio),
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-shortest',
        '-movflags',
        '+faststart',
        out,
      ]);
      fs.rmSync(dir, { recursive: true, force: true });
    }
    await ctx.close();
    console.log('ok', v.file);
  }
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
