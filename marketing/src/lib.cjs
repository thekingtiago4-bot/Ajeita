// Shared building blocks for the launch kit: brand CSS, wordmark, phone mockup, icons.
// Colors and fonts come from @ajeita/tokens / DESIGN_SYSTEM (Mata + Ocre on warm neutrals).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const FONTS = path.join(ROOT, 'node_modules/@expo-google-fonts');
const ASSETS = path.join(__dirname, 'assets');
const ICONS = JSON.parse(fs.readFileSync(path.join(__dirname, 'icons.json'), 'utf8'));

const C = {
  mata: '#0E5A47',
  mataDark: '#063328',
  mata800: '#0A4637',
  mataSoft: '#E8F3EF',
  mata200: '#9CCBB9',
  ocre: '#E8A33D',
  ocreSoft: '#FBEBD2',
  ocre50: '#FDF6EA',
  cream: '#FBFAF8',
  stone: '#F5F3EF',
  stone100: '#EAE6DF',
  ink: '#221F1B',
  ink2: '#6B6458',
  white: '#FFFFFF',
};

const font = (dir, file, family, weight) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url('file://${FONTS}/${dir}/${file}') format('truetype');}`;

const CSS = `
${font('bricolage-grotesque', '600SemiBold/BricolageGrotesque_600SemiBold.ttf', 'Bricolage', 600)}
${font('bricolage-grotesque', '700Bold/BricolageGrotesque_700Bold.ttf', 'Bricolage', 700)}
${font('bricolage-grotesque', '800ExtraBold/BricolageGrotesque_800ExtraBold.ttf', 'Bricolage', 800)}
${font('figtree', '400Regular/Figtree_400Regular.ttf', 'Figtree', 400)}
${font('figtree', '500Medium/Figtree_500Medium.ttf', 'Figtree', 500)}
${font('figtree', '600SemiBold/Figtree_600SemiBold.ttf', 'Figtree', 600)}
${font('figtree', '700Bold/Figtree_700Bold.ttf', 'Figtree', 700)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%}
body{font-family:'Figtree';color:${C.ink};-webkit-font-smoothing:antialiased;overflow:hidden}
.canvas{position:relative;width:var(--w);height:var(--h);overflow:hidden}
.h{font-family:'Bricolage';font-weight:800;letter-spacing:-0.035em;line-height:0.98}
.h7{font-family:'Bricolage';font-weight:700;letter-spacing:-0.03em;line-height:1.04}
.t{font-family:'Figtree';font-weight:500;line-height:1.35}
.row{display:flex;align-items:center}
.col{display:flex;flex-direction:column}
.abs{position:absolute}
.chip{align-self:flex-start;display:inline-flex;align-items:center;gap:.5em;border-radius:999px;padding:.55em 1.05em;font-weight:600}
.phone{position:absolute;border-radius:calc(var(--pw) * 0.13);background:${C.ink};padding:calc(var(--pw) * 0.028);
  box-shadow:0 calc(var(--pw)*0.05) calc(var(--pw)*0.12) rgba(34,31,27,.22)}
.phone .screen{width:100%;height:100%;border-radius:calc(var(--pw) * 0.105);overflow:hidden;background:${C.cream};position:relative}
.phone .screen img{width:100%;display:block}
.phone .notch{position:absolute;top:calc(var(--pw)*0.045);left:50%;transform:translateX(-50%);width:28%;height:calc(var(--pw)*0.055);
  background:${C.ink};border-radius:999px;z-index:2}
.diamond{position:absolute;background:${C.ocre};transform:rotate(45deg);border-radius:12%}
`;

/** Provisional wordmark (DESIGN_SYSTEM §1): "ajeita" with an ochre diamond over the "i". */
function wordmark(size, color = C.mata, dot = C.ocre) {
  const d = size * 0.2;
  return `<span class="wm" style="display:inline-flex;align-items:flex-end;font-family:'Bricolage';font-weight:700;font-size:${size}px;line-height:1.1;letter-spacing:${-size * 0.04}px;color:${color}">
  aje<span style="position:relative;display:inline-block">ı<span style="position:absolute;left:50%;top:${size * 0.09}px;width:${d}px;height:${d}px;margin-left:${-d / 2}px;background:${dot};transform:rotate(45deg);border-radius:${d * 0.18}px"></span></span>ta</span>`;
}

function icon(name, size, color, weight = 1) {
  const paths = ICONS[name];
  if (!paths) throw new Error(`icon ${name}`);
  return `<svg width="${size}" height="${size}" viewBox="0 0 256 256" fill="${color}" style="flex:none;stroke:${color};stroke-width:${weight > 1 ? (weight - 1) * 6 : 0}">${paths
    .map((d) => `<path d="${d}"/>`)
    .join('')}</svg>`;
}

const img = (name) => `file://${ASSETS}/${name}.png`;

/** Phone mockup: own CSS frame (no third-party device art). */
function phone(screen, { x, y, w, rotate = 0, attrs = '', offset = 0 }) {
  const h = w * 2.05;
  return `<div class="phone" ${attrs} style="--pw:${w}px;left:${x}px;top:${y}px;width:${w}px;height:${h}px;transform:rotate(${rotate}deg)">
    <div class="notch"></div><div class="screen"><img src="${img(screen)}" style="margin-top:${-offset}px"></div></div>`;
}

function page(w, h, body, bg = C.cream, extraCss = '') {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${CSS}${extraCss}</style></head>
<body style="--w:${w}px;--h:${h}px;background:${bg}"><div class="canvas" style="background:${bg}">${body}</div></body></html>`;
}

const qr = () =>
  fs
    .readFileSync(path.join(ASSETS, 'qr-demo.svg'), 'utf8')
    .replace(/width="[^"]+" height="[^"]+"/, 'width="100%" height="100%"');

module.exports = { C, CSS, wordmark, icon, phone, page, img, qr, ROOT };
