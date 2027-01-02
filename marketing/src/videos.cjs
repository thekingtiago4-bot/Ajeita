// Launch videos. Each scene element carries data-in / data-out (seconds) and data-fx; a tiny
// timeline in the page (window.render(t)) drives them frame by frame, so output is deterministic.
const { C, wordmark, icon, phone, page } = require('./lib.cjs');

const BAR = (4 * 60) / 112; // music bar (jingle.py)
const REVEAL = 2 * BAR; // "a-jei-ta" motif
const ANDROID = 'Em breve para Android';

const ENGINE = `<script>
const ease=(x)=>1-Math.pow(1-Math.min(1,Math.max(0,x)),3);
const FX={
  up:(p)=>'translateY('+(1-p)*70+'px)', down:(p)=>'translateY('+(p-1)*70+'px)',
  left:(p)=>'translateX('+(p-1)*120+'px)', right:(p)=>'translateX('+(1-p)*120+'px)',
  pop:(p)=>'scale('+(0.82+0.18*p)+')', rise:(p)=>'translateY('+(1-p)*600+'px)', fade:()=>'', bg:()=>''};
window.render=(t)=>{
  for(const el of document.querySelectorAll('[data-in]')){
    const a=+el.dataset.in, b=el.dataset.out?+el.dataset.out:1e9, d=+(el.dataset.d||0.55);
    const pin=ease((t-a)/d), pout=ease((t-b)/0.35);
    const fx=el.dataset.fx||'up'; const base=el.classList.contains('diamond')?'rotate(45deg)':(el.dataset.base||'');
    if(fx==='bg'){ el.style.clipPath='inset('+(1-pin)*100+'% 0 0 0)'; el.style.opacity=t<b+0.35?1:0; continue; }
    el.style.opacity=(t<a?0:pin)*(1-pout);
    const drift=el.dataset.drift?'translateY('+(-(t-a)*(+el.dataset.drift))+'px)':'';
    el.style.transform=base+' '+FX[fx](pin)+' '+drift+' translateY('+(-pout*30)+'px)';
  }
};
</script>`;

const a = (tin, tout, fx = 'up', extra = '') =>
  `data-in="${tin}" ${tout ? `data-out="${tout}"` : ''} data-fx="${fx}" ${extra}`;
const bgLayer = (tin, tout, color) =>
  `<div class="abs" ${a(tin, tout, 'bg', 'data-d="0.45"')} style="inset:0;background:${color}"></div>`;
const V = (w, h, body, bg = C.cream) => page(w, h, body + ENGINE, bg);

// ───────────────────────── Teaser (vertical or horizontal) ─────────────────────────
function teaser(w, h) {
  const vert = h > w;
  const u = Math.min(w, h) / 1080; // scale unit
  const cx = (inner, top, t0, t1, fx = 'up', style = '') =>
    `<div class="abs col" ${a(t0, t1, fx)} style="left:0;right:0;top:${top}px;align-items:center;text-align:center;gap:${30 * u}px;${style}">${inner}</div>`;
  const question = (ic, text, t0, t1, bg) =>
    `${bgLayer(t0, t1, bg)}${cx(`<span class="row" style="justify-content:center;width:${170 * u}px;height:${170 * u}px;border-radius:${46 * u}px;background:${C.mataSoft}">${icon(ic, 100 * u, C.mata)}</span><div class="h" style="font-size:${150 * u}px;color:${C.ink};max-width:${w * 0.86}px">${text}</div>`, h / 2 - (vert ? 300 : 240) * u, t0 + 0.05, t1)}`;
  const chips = [
    ['SealCheck', 'Profissionais avaliados'],
    ['Handshake', 'Preço combinado antes'],
    ['Lock', 'Pagamento protegido'],
  ];
  const phoneW = (vert ? 520 : 400) * u;
  return V(
    w,
    h,
    `${question('Tire', 'Pneu furou?', 0, 1.4, C.cream)}
    ${question('Drop', 'Torneira pingando?', 1.4, 2.8, C.ocre50)}
    ${question('Broom', 'Casa pra limpar?', 2.8, 4.2, C.cream)}
    ${bgLayer(4.2, 8.45, C.mata)}
    <div class="diamond" ${a(4.35, 8.45, 'pop')} style="width:${520 * u}px;height:${520 * u}px;right:${-180 * u}px;top:${-160 * u}px"></div>
    ${cx(wordmark(230 * u, C.cream), h / 2 - 190 * u, REVEAL, 8.45, 'pop', '')}
    ${cx(`<div class="t" style="font-size:${56 * u}px;color:${C.mata200};max-width:${w * 0.8}px">Gente boa de serviço, perto de você.</div>`, h / 2 + 80 * u, REVEAL + 0.7, 8.45)}
    ${bgLayer(8.45, 12.85, C.cream)}
    <div ${a(8.55, 12.85, 'rise', `data-d="0.8" data-drift="14"`)} class="abs" style="left:${vert ? (w - phoneW) / 2 : w * 0.6}px;top:${vert ? h * 0.42 : h * 0.12}px;width:${phoneW}px">${phone('home', { x: 0, y: 0, w: phoneW, rotate: -3 })}</div>
    <div class="abs col" style="left:${vert ? 80 * u : w * 0.1}px;top:${vert ? 200 * u : h * 0.24}px;gap:${26 * u}px">
      <div class="h" ${a(8.7, 12.85)} style="font-size:${110 * u}px;color:${C.ink};max-width:${vert ? w * 0.85 : w * 0.45}px">Resolve a casa num app só.</div>
      ${chips
        .map(
          ([ic, txt], i) =>
            `<div class="row" ${a(9.3 + i * 0.7, 12.85, 'left')} style="gap:${20 * u}px;align-self:flex-start;background:${C.white};border:${2 * u}px solid ${C.stone100};border-radius:${999}px;padding:${18 * u}px ${30 * u}px">${icon(ic, 46 * u, C.mata)}<span class="t" style="font-size:${40 * u}px;font-weight:700">${txt}</span></div>`,
        )
        .join('')}
    </div>
    ${bgLayer(12.85, null, C.mata)}
    ${cx(`<div class="t" style="font-size:${46 * u}px;font-weight:700;color:${C.ocre};letter-spacing:.18em">EM BREVE</div><div class="h" style="font-size:${210 * u}px;color:${C.cream}">Vem aí.</div>`, h / 2 - 280 * u, 12.95, null, 'pop')}
    ${cx(`${wordmark(120 * u, C.cream)}<div class="t" style="font-size:${40 * u}px;font-weight:600;color:${C.mata200}">${ANDROID}</div>`, h / 2 + 120 * u, 13.4, null)}`,
    C.cream,
  );
}

// ───────────────────────── "Como funciona" (vertical, 30 s) ─────────────────────────
function howItWorks() {
  const w = 1080;
  const h = 1920;
  const steps = [
    {
      n: 1,
      title: 'Peça',
      sub: 'Escolha o serviço e conte o que precisa. Urgente? Chama na hora.',
      screen: 'home',
      bg: C.cream,
      ic: 'ChatCircle',
    },
    {
      n: 2,
      title: 'Compare',
      sub: 'Propostas com preço, nota e número de serviços feitos.',
      screen: 'propostas',
      bg: C.ocre50,
      ic: 'Star',
    },
    {
      n: 3,
      title: 'Pague protegido',
      sub: 'Pix ou cartão no app. O valor fica guardado até o fim.',
      screen: 'pix',
      bg: C.mataSoft,
      ic: 'Lock',
    },
    {
      n: 4,
      title: 'Acompanhe',
      sub: 'Veja quem está a caminho e cada etapa do serviço.',
      screen: 'aovivo',
      bg: C.cream,
      ic: 'MapPin',
    },
    {
      n: 5,
      title: 'Confirme e avalie',
      sub: 'Ficou bom? Confirme: o profissional recebe e vocês se avaliam.',
      screen: 'concluido',
      bg: C.ocre50,
      ic: 'Check',
    },
  ];
  const t0 = 6.45;
  const len = (27.85 - t0) / steps.length;
  const stepHtml = steps
    .map((s, i) => {
      const a0 = t0 + i * len;
      const a1 = a0 + len;
      return `${bgLayer(a0, a1, s.bg)}
      <div class="abs col" style="left:80px;top:180px;gap:28px;width:920px">
        <div class="row" ${a(a0 + 0.1, a1, 'left')} style="gap:24px"><span class="h" style="font-size:150px;color:${C.ocre}">${s.n}</span>
          <span class="row" style="justify-content:center;width:110px;height:110px;border-radius:30px;background:${C.white}">${icon(s.ic, 64, C.mata)}</span></div>
        <div class="h" ${a(a0 + 0.25, a1)} style="font-size:120px;color:${C.ink}">${s.title}</div>
        <div class="t" ${a(a0 + 0.45, a1)} style="font-size:46px;color:${C.ink2}">${s.sub}</div>
      </div>
      <div class="abs" ${a(a0 + 0.3, a1, 'rise', 'data-d="0.8" data-drift="10"')} style="left:270px;top:900px;width:540px">${phone(s.screen, { x: 0, y: 0, w: 540, rotate: i % 2 ? 3 : -3 })}</div>`;
    })
    .join('');
  return V(
    w,
    h,
    `${bgLayer(0, 4.2, C.mata)}
    <div class="abs col" style="left:80px;top:620px;gap:40px;width:920px">
      <div class="t" ${a(0.2, 4.2)} style="font-size:44px;font-weight:700;color:${C.ocre};letter-spacing:.16em">EM 5 PASSOS</div>
      <div class="h" ${a(0.5, 4.2)} style="font-size:170px;color:${C.cream}">Resolver a casa ficou simples.</div>
    </div>
    ${bgLayer(4.2, 6.45, C.mata)}
    <div class="abs row" ${a(REVEAL, 6.45, 'pop')} style="left:0;right:0;top:800px;justify-content:center">${wordmark(230, C.cream)}</div>
    <div class="abs t" ${a(REVEAL + 0.6, 6.45)} style="left:0;right:0;top:1100px;text-align:center;font-size:52px;color:${C.mata200}">Como funciona</div>
    ${stepHtml}
    ${bgLayer(27.85, null, C.mata)}
    <div class="diamond" ${a(27.9, null, 'pop')} style="width:560px;height:560px;right:-200px;top:-180px"></div>
    <div class="abs col" ${a(27.95, null, 'pop')} style="left:0;right:0;top:640px;align-items:center;gap:30px">
      <div class="t" style="font-size:46px;font-weight:700;color:${C.ocre};letter-spacing:.18em">EM BREVE</div>
      <div class="h" style="font-size:210px;color:${C.cream}">Vem aí.</div></div>
    <div class="abs col" ${a(28.4, null)} style="left:0;right:0;top:1120px;align-items:center;gap:26px">${wordmark(120, C.cream)}
      <div class="t" style="font-size:40px;font-weight:600;color:${C.mata200}">${ANDROID}</div></div>`,
    C.mata,
  );
}

// ───────────────────────── Professionals (vertical, 9 bars ≈ 19 s) ─────────────────────────
function professionals() {
  const END = 8 * BAR;
  const items = [
    ['MapPin', 'Pedidos perto de você'],
    ['Wallet', 'Pagamento garantido no app'],
    ['Star', 'Sua nota trabalha por você'],
    ['Users', 'Você escolhe o que atender'],
  ];
  return V(
    1080,
    1920,
    `${bgLayer(0, 4.2, C.mataDark)}
    <div class="abs col" style="left:80px;top:560px;gap:40px;width:920px">
      <div class="t" ${a(0.2, 4.2)} style="font-size:44px;font-weight:700;color:${C.ocre};letter-spacing:.16em">PARA PROFISSIONAIS</div>
      <div class="h" ${a(0.5, 4.2)} style="font-size:176px;color:${C.cream}">Bom de serviço?</div>
      <div class="t" ${a(1.6, 4.2)} style="font-size:56px;color:${C.mata200}">Tem cliente procurando você.</div>
    </div>
    ${bgLayer(4.2, 6.45, C.mata)}
    <div class="abs col" ${a(REVEAL, 6.45, 'pop')} style="left:0;right:0;top:780px;align-items:center;gap:30px">${wordmark(230, C.cream)}</div>
    <div class="abs t" ${a(REVEAL + 0.6, 6.45)} style="left:0;right:0;top:1090px;text-align:center;font-size:52px;color:${C.mata200}">quer você na primeira turma</div>
    ${bgLayer(6.45, END, C.cream)}
    <div class="abs h" ${a(6.6, END)} style="left:80px;top:180px;width:920px;font-size:112px;color:${C.ink}">Trabalhe do seu jeito.</div>
    <div class="abs col" style="left:80px;top:470px;gap:30px">
      ${items.map(([ic, t], i) => `<div class="row" ${a(7.2 + i * 0.8, END, 'left')} style="gap:26px"><span class="row" style="justify-content:center;width:96px;height:96px;border-radius:28px;background:${C.mataSoft}">${icon(ic, 56, C.mata)}</span><span class="t" style="font-size:50px;font-weight:700">${t}</span></div>`).join('')}
    </div>
    <div class="abs" ${a(6.9, END, 'rise', 'data-d="0.9" data-drift="10"')} style="left:300px;top:1130px;width:480px">${phone('oportunidades', { x: 0, y: 0, w: 480, rotate: 3 })}</div>
    ${bgLayer(END, null, C.mata)}
    <div class="diamond" ${a(END + 0.05, null, 'pop')} style="width:520px;height:520px;right:-190px;top:-170px"></div>
    <div class="abs col" ${a(END + 0.1, null, 'pop')} style="left:80px;right:80px;top:620px;align-items:center;text-align:center;gap:34px">
      <div class="h" style="font-size:130px;color:${C.cream}">Seja um dos primeiros.</div>
      <div class="t" style="font-size:46px;color:${C.mata200}">Cadastro de profissionais em breve, no app.</div></div>
    <div class="abs col" ${a(END + 0.6, null)} style="left:0;right:0;top:1240px;align-items:center;gap:26px">${wordmark(110, C.cream)}
      <div class="t" style="font-size:38px;font-weight:600;color:${C.mata200}">${ANDROID}</div></div>`,
    C.mata,
  );
}

// ───────────────────────── Sonic logo (square, 3.2 s) ─────────────────────────
function sonicLogo() {
  return V(
    1080,
    1080,
    `<div class="diamond" ${a(0.44, null, 'pop', 'data-d="0.5"')} style="width:420px;height:420px;right:-150px;top:-140px"></div>
    <div class="abs row" ${a(0.1, null, 'pop', 'data-d="0.6"')} style="inset:0;justify-content:center">${wordmark(250, C.cream)}</div>
    <div class="abs t" ${a(1.0, null)} style="left:0;right:0;top:700px;text-align:center;font-size:48px;color:${C.mata200}">Gente boa de serviço, perto de você.</div>`,
    C.mata,
  );
}

module.exports = [
  {
    file: 'videos/01-teaser-vem-ai-vertical-15s.mp4',
    w: 1080,
    h: 1920,
    dur: 7 * BAR,
    audio: 'ajeita-trilha-15s.n.wav',
    html: teaser(1080, 1920),
  },
  {
    file: 'videos/02-teaser-vem-ai-horizontal-15s.mp4',
    w: 1920,
    h: 1080,
    dur: 7 * BAR,
    audio: 'ajeita-trilha-15s.n.wav',
    html: teaser(1920, 1080),
  },
  {
    file: 'videos/03-como-funciona-vertical-30s.mp4',
    w: 1080,
    h: 1920,
    dur: 14 * BAR,
    audio: 'ajeita-trilha-30s.n.wav',
    html: howItWorks(),
  },
  {
    file: 'videos/04-profissionais-vertical-19s.mp4',
    w: 1080,
    h: 1920,
    dur: 9 * BAR,
    audio: 'ajeita-trilha-19s.n.wav',
    html: professionals(),
  },
  {
    file: 'videos/05-vinheta-quadrada-3s.mp4',
    w: 1080,
    h: 1080,
    dur: 3.2,
    audio: 'ajeita-vinheta-3s.n.wav',
    html: sonicLogo(),
  },
];
