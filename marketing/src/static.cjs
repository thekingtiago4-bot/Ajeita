// Static pieces of the launch kit. Each entry: { file, w, h, html } (or pdf: {width,height}).
const { C, wordmark, icon, phone, page, qr } = require('./lib.cjs');

const ANDROID = 'Em breve para Android';

function footer(w, h, { dark = false, pad = 72, size = 44, note = true } = {}) {
  const fg = dark ? C.cream : C.mata;
  const sub = dark ? C.mata200 : C.ink2;
  return `<div class="abs row" style="left:${pad}px;bottom:${pad * 0.8}px;gap:22px">
    ${wordmark(size, fg)}
    <span style="width:2px;height:${size * 0.8}px;background:${dark ? 'rgba(255,255,255,.25)' : C.stone100}"></span>
    <span class="t" style="font-size:${size * 0.56}px;font-weight:600;color:${sub}">${ANDROID}</span></div>
    ${note ? `<div class="abs t" style="left:${pad}px;bottom:${pad * 0.8 - size * 0.62}px;font-size:${size * 0.36}px;color:${sub};opacity:.75">Telas ilustrativas</div>` : ''}`;
}

const kicker = (text, fg, bg) =>
  `<span class="chip" style="font-size:30px;background:${bg};color:${fg};letter-spacing:.02em">${text}</span>`;

const bullets = (items, fg, iconColor, size = 34) =>
  `<div class="col" style="gap:${size * 0.7}px">${items
    .map(
      ([ic, txt]) => `<div class="row" style="gap:${size * 0.55}px">
      <span class="row" style="justify-content:center;width:${size * 1.75}px;height:${size * 1.75}px;border-radius:${size * 0.5}px;background:${iconColor.bg}">${icon(ic, size, iconColor.fg)}</span>
      <span class="t" style="font-size:${size}px;font-weight:600;color:${fg}">${txt}</span></div>`,
    )
    .join('')}</div>`;

/** Feed post 1080×1350: text on the left/top, phone bleeding off the bottom-right. */
function featurePost({
  theme,
  kick,
  title,
  sub,
  items,
  screen,
  rotate = 4,
  offset = 0,
  titleSize = 104,
}) {
  const T = THEMES[theme];
  const body = `
  <div class="diamond" style="width:180px;height:180px;right:-60px;top:-60px;background:${T.deco}"></div>
  <div class="abs col" style="left:72px;top:80px;width:600px;gap:34px">
    ${kicker(kick, T.kickFg, T.kickBg)}
    <div class="h" style="font-size:${titleSize}px;color:${T.title}">${title}</div>
    <div class="t" style="font-size:38px;color:${T.sub}">${sub}</div>
    ${items ? `<div style="margin-top:14px">${bullets(items, T.title, T.icon, 32)}</div>` : ''}
  </div>
  ${phone(screen, { x: 650, y: 470, w: 420, rotate, offset })}
  ${footer(1080, 1350, { dark: T.dark })}`;
  return page(1080, 1350, body, T.bg);
}

const THEMES = {
  mata: {
    bg: C.mata,
    title: C.cream,
    sub: C.mata200,
    kickBg: C.ocre,
    kickFg: C.ink,
    deco: C.ocre,
    dark: true,
    icon: { bg: 'rgba(255,255,255,.1)', fg: C.ocre },
  },
  cream: {
    bg: C.cream,
    title: C.ink,
    sub: C.ink2,
    kickBg: C.mataSoft,
    kickFg: C.mata,
    deco: C.ocre,
    dark: false,
    icon: { bg: C.mataSoft, fg: C.mata },
  },
  ocre: {
    bg: C.ocre50,
    title: C.ink,
    sub: C.ink2,
    kickBg: C.ocre,
    kickFg: C.ink,
    deco: C.mata,
    dark: false,
    icon: { bg: C.ocreSoft, fg: '#A86A12' },
  },
  night: {
    bg: C.mataDark,
    title: C.cream,
    sub: C.mata200,
    kickBg: C.cream,
    kickFg: C.mata,
    deco: C.ocre,
    dark: true,
    icon: { bg: 'rgba(255,255,255,.08)', fg: C.ocre },
  },
};

const CATEGORIES = [
  ['Broom', 'Diarista'],
  ['Wrench', 'Marido de aluguel'],
  ['Lightning', 'Eletricista'],
  ['Drop', 'Encanador'],
  ['Key', 'Chaveiro'],
  ['Truck', 'Guincho'],
  ['Tire', 'Borracheiro'],
  ['Plant', 'Jardineiro'],
  ['PaintRoller', 'Pintor'],
  ['Hammer', 'Pedreiro'],
  ['Sparkle', 'Piscineiro'],
  ['Toolbox', 'Montagem de móveis'],
];

// ───────────────────────── Feed posts (4:5) ─────────────────────────
const posts = [
  {
    file: 'posts/01-vem-ai.png',
    html: page(
      1080,
      1350,
      `<div class="diamond" style="width:520px;height:520px;right:-180px;top:-150px"></div>
      <div class="diamond" style="width:160px;height:160px;right:120px;bottom:120px;background:${C.mata800}"></div>
      <div class="abs col" style="left:80px;top:300px;gap:40px">
        <div class="t" style="font-size:40px;font-weight:700;color:${C.ocre};letter-spacing:.18em">EM BREVE</div>
        <div class="h" style="font-size:230px;color:${C.cream}">Vem aí.</div>
        <div class="t" style="font-size:46px;color:${C.mata200};max-width:820px">O app que ajeita a sua casa — e te socorre na rua.</div>
      </div>
      <div class="abs" style="left:80px;top:1010px">${wordmark(130, C.cream)}</div>
      <div class="abs t" style="left:84px;bottom:70px;font-size:30px;font-weight:600;color:${C.mata200}">${ANDROID}</div>`,
      C.mata,
    ),
  },
  {
    file: 'posts/02-pneu-furou.png',
    html: featurePost({
      theme: 'cream',
      kick: 'Socorro na hora',
      title: 'Pneu furou às 23h?',
      sub: 'Chama no app. O borracheiro mais perto recebe o seu chamado na hora.',
      items: [
        ['Truck', 'Guincho e borracheiro'],
        ['Key', 'Chaveiro 24 horas'],
        ['MapPin', 'Quem está mais perto'],
      ],
      screen: 'urgente',
    }),
  },
  {
    file: 'posts/03-casa.png',
    html: featurePost({
      theme: 'ocre',
      kick: 'Sua casa em dia',
      title: 'Torneira pingando? Tomada queimada?',
      titleSize: 92,
      sub: 'Diarista, eletricista, encanador e marido de aluguel avaliados, perto de você.',
      items: [
        ['SealCheck', 'Identidade verificada'],
        ['Star', 'Nota de quem contratou'],
        ['Clock', 'Agende no seu horário'],
      ],
      screen: 'home',
    }),
  },
  {
    file: 'posts/04-pagamento-protegido.png',
    html: featurePost({
      theme: 'mata',
      kick: 'Pagamento protegido',
      title: 'Seu dinheiro fica guardado.',
      sub: 'Pague com Pix ou cartão no app. O profissional só recebe quando você confirma que ficou bom.',
      items: [
        ['Lock', 'Valor retido até o fim'],
        ['QrCode', 'Pix ou cartão'],
        ['Handshake', 'Preço combinado antes'],
      ],
      screen: 'pix',
      rotate: -4,
    }),
  },
  {
    file: 'posts/05-nota-de-verdade.png',
    html: featurePost({
      theme: 'cream',
      kick: 'Confiança',
      title: 'Nota de verdade, de quem contratou.',
      titleSize: 96,
      sub: 'Avaliação dos dois lados, número de serviços feitos e identidade conferida.',
      items: [
        ['Star', 'Só quem contratou avalia'],
        ['Eye', 'Avaliação às cegas'],
        ['ShieldCheck', 'Documento e selfie'],
      ],
      screen: 'perfil',
    }),
  },
  {
    file: 'posts/06-propostas.png',
    html: featurePost({
      theme: 'ocre',
      kick: 'Orçamento sem correria',
      title: 'Até 5 propostas. Você escolhe.',
      titleSize: 98,
      sub: 'Descreva o serviço uma vez. Os profissionais mandam preço e horário.',
      items: [
        ['ChatCircle', 'Chat dentro do app'],
        ['CalendarCheck', 'Horário combinado'],
        ['Handshake', 'Sem surpresa no preço'],
      ],
      screen: 'propostas',
      rotate: -3,
    }),
  },
  {
    file: 'posts/07-obra-por-etapas.png',
    html: featurePost({
      theme: 'night',
      kick: 'Obra e pintura',
      title: 'Obra por etapas, sem dor de cabeça.',
      titleSize: 96,
      sub: 'Cada etapa é paga antes de começar e só é liberada quando você aprova.',
      items: [
        ['CalendarCheck', 'Diário de obra'],
        ['Check', 'Aprova etapa por etapa'],
        ['Wallet', 'Aditivo só com seu ok'],
      ],
      screen: 'etapas',
    }),
  },
  {
    file: 'posts/08-ao-vivo.png',
    html: featurePost({
      theme: 'cream',
      kick: 'Tempo real',
      title: 'Veja o guincho chegando.',
      sub: 'Acompanhe o profissional no mapa até ele chegar em você.',
      items: [
        ['MapPin', 'Rastreamento ao vivo'],
        ['Bell', 'Avisos a cada etapa'],
        ['ShieldCheck', 'Preço final aprovado por você'],
      ],
      screen: 'aovivo',
      rotate: -4,
    }),
  },
  {
    file: 'posts/09-categorias.png',
    html: page(
      1080,
      1350,
      `<div class="abs col" style="left:72px;top:80px;gap:26px">
        ${kicker('Tudo num app só', C.mata, C.mataSoft)}
        <div class="h" style="font-size:96px;color:${C.ink};max-width:900px">Do que a sua casa precisa hoje?</div>
      </div>
      <div class="abs" style="left:72px;top:430px;width:936px;display:grid;grid-template-columns:repeat(3,1fr);gap:22px">
        ${CATEGORIES.map(
          ([
            ic,
            n,
          ]) => `<div class="col" style="gap:16px;background:${C.white};border:2px solid ${C.stone100};border-radius:28px;padding:26px 24px;height:176px;justify-content:space-between">
            <span class="row" style="justify-content:center;width:64px;height:64px;border-radius:18px;background:${C.mataSoft}">${icon(ic, 38, C.mata)}</span>
            <span class="t" style="font-size:29px;font-weight:700;color:${C.ink}">${n}</span></div>`,
        ).join('')}
      </div>
      ${footer(1080, 1350, { note: false })}`,
      C.cream,
    ),
  },
  {
    file: 'posts/10-profissionais.png',
    html: featurePost({
      theme: 'mata',
      kick: 'Para profissionais',
      title: 'Bom de serviço? O Ajeita quer você.',
      titleSize: 94,
      sub: 'Receba pedidos perto de você e construa sua reputação com cada serviço bem feito.',
      items: [
        ['MapPin', 'Pedidos na sua região'],
        ['Wallet', 'Pagamento garantido no app'],
        ['TrendUp', 'Sua nota traz mais clientes'],
      ],
      screen: 'oportunidades',
    }),
  },
  {
    file: 'posts/11-chega-de-conhece-alguem.png',
    html: page(
      1080,
      1350,
      `<div class="abs h" style="left:60px;top:40px;font-size:420px;color:${C.ocre};line-height:1">“</div>
      <div class="abs col" style="left:80px;top:330px;gap:46px;width:920px">
        <div class="h" style="font-size:118px;color:${C.ink}">Chega de “conhece alguém?” no grupo da família.</div>
        <div class="t" style="font-size:42px;color:${C.ink2}">Profissional avaliado, preço combinado e pagamento protegido. Tá chegando.</div>
      </div>
      ${footer(1080, 1350, { note: false })}`,
      C.ocre50,
    ),
  },
  {
    file: 'posts/12-marca-quem-precisa.png',
    html: page(
      1080,
      1350,
      `<div class="diamond" style="width:240px;height:240px;left:-80px;bottom:240px;background:${C.mata}"></div>
      <div class="abs col" style="left:80px;top:150px;gap:40px;width:920px">
        ${kicker('Compartilha', C.ink, C.ocre)}
        <div class="h" style="font-size:124px;color:${C.ink}">Marca aqui quem vive precisando de um marido de aluguel.</div>
        <div class="t" style="font-size:42px;color:${C.ink2}">A gente avisa quando o app chegar na sua cidade.</div>
      </div>
      <div class="abs row" style="right:80px;bottom:240px;gap:18px">${icon('Users', 88, C.mata)}${icon('ArrowRight', 70, C.ocre)}${icon('House', 88, C.mata)}</div>
      ${footer(1080, 1350, { note: false })}`,
      C.cream,
    ),
  },
];

// ───────────────────────── Carousel "Como funciona" ─────────────────────────
const carouselSlide = (n, total, { title, sub, screen, icon: ic, bg = C.cream, rotate = 0 }) => {
  const dark = bg === C.mata;
  return page(
    1080,
    1350,
    `<div class="abs col" style="left:72px;top:84px;gap:30px;width:560px">
      <div class="row" style="gap:20px">
        <span class="h" style="font-size:120px;color:${C.ocre}">${n}</span>
        <span class="row" style="justify-content:center;width:92px;height:92px;border-radius:26px;background:${dark ? 'rgba(255,255,255,.1)' : C.mataSoft}">${icon(ic, 54, dark ? C.ocre : C.mata)}</span>
      </div>
      <div class="h" style="font-size:96px;color:${dark ? C.cream : C.ink}">${title}</div>
      <div class="t" style="font-size:38px;color:${dark ? C.mata200 : C.ink2}">${sub}</div>
    </div>
    ${phone(screen, { x: 630, y: 330, w: 440, rotate })}
    <div class="abs row" style="left:72px;bottom:160px;gap:12px">${Array.from({ length: total }, (_, i) => `<span style="width:${i + 1 === n + 1 ? 54 : 18}px;height:18px;border-radius:9px;background:${i + 1 === n + 1 ? C.ocre : dark ? 'rgba(255,255,255,.25)' : C.stone100}"></span>`).join('')}</div>
    ${footer(1080, 1350, { dark })}`,
    bg,
  );
};
const carousel = [
  {
    file: 'carrossel-como-funciona/01-capa.png',
    html: page(
      1080,
      1350,
      `<div class="diamond" style="width:420px;height:420px;right:-140px;bottom:-140px"></div>
      <div class="abs col" style="left:80px;top:250px;gap:40px;width:900px">
        ${kicker('Arrasta pro lado', C.ink, C.ocre)}
        <div class="h" style="font-size:168px;color:${C.cream}">Como o Ajeita funciona</div>
        <div class="t" style="font-size:44px;color:${C.mata200}">4 passos. Do pedido ao serviço pronto.</div>
      </div>
      <div class="abs row" style="left:80px;top:1010px;gap:14px">${icon('ArrowRight', 80, C.ocre)}</div>
      ${footer(1080, 1350, { dark: true, note: false })}`,
      C.mata,
    ),
  },
  {
    file: 'carrossel-como-funciona/02-peca.png',
    html: carouselSlide(1, 5, {
      title: 'Peça',
      sub: 'Escolha o serviço e descreva o que precisa. Urgente? Chama na hora.',
      screen: 'home',
      icon: 'ChatCircle',
      rotate: 3,
    }),
  },
  {
    file: 'carrossel-como-funciona/03-compare.png',
    html: carouselSlide(2, 5, {
      title: 'Compare',
      sub: 'Veja propostas, notas e quantos serviços cada um já fez.',
      screen: 'propostas',
      icon: 'Star',
      rotate: -3,
      bg: C.ocre50,
    }),
  },
  {
    file: 'carrossel-como-funciona/04-pague-protegido.png',
    html: carouselSlide(3, 5, {
      title: 'Pague protegido',
      sub: 'Pix ou cartão no app. O valor fica guardado até o fim.',
      screen: 'pix',
      icon: 'Lock',
      rotate: 3,
      bg: C.mata,
    }),
  },
  {
    file: 'carrossel-como-funciona/05-confirme-e-avalie.png',
    html: carouselSlide(4, 5, {
      title: 'Confirme e avalie',
      sub: 'Ficou bom? Confirme, o profissional recebe e vocês se avaliam.',
      screen: 'concluido',
      icon: 'Check',
      rotate: -3,
    }),
  },
];

// ───────────────────────── Stories / status (9:16) ─────────────────────────
function story({ bg, dark, kick, title, sub, screen, rotate = 0, extra = '', titleSize = 128 }) {
  return page(
    1080,
    1920,
    `<div class="abs row" style="left:80px;top:110px;gap:22px">${wordmark(58, dark ? C.cream : C.mata)}<span class="t" style="font-size:30px;font-weight:600;color:${dark ? C.mata200 : C.ink2}">· ${ANDROID}</span></div>
    <div class="abs col" style="left:80px;top:270px;gap:34px;width:920px">
      ${kick ? kicker(kick, dark ? C.ink : C.mata, dark ? C.ocre : C.mataSoft) : ''}
      <div class="h" style="font-size:${titleSize}px;color:${dark ? C.cream : C.ink}">${title}</div>
      ${sub ? `<div class="t" style="font-size:44px;color:${dark ? C.mata200 : C.ink2}">${sub}</div>` : ''}
    </div>
    ${screen ? phone(screen, { x: 270, y: 1010, w: 540, rotate }) : ''}
    ${extra}`,
    bg,
  );
}
const stories = [
  {
    file: 'stories/01-vem-ai.png',
    html: page(
      1080,
      1920,
      `<div class="diamond" style="width:640px;height:640px;right:-260px;top:-200px"></div>
      <div class="diamond" style="width:180px;height:180px;right:140px;bottom:300px;background:${C.mata800}"></div>
      <div class="abs col" style="left:90px;top:640px;gap:40px">
        <div class="t" style="font-size:44px;font-weight:700;color:${C.ocre};letter-spacing:.18em">EM BREVE</div>
        <div class="h" style="font-size:250px;color:${C.cream}">Vem aí.</div>
        <div class="t" style="font-size:52px;color:${C.mata200};max-width:880px">Gente boa de serviço, perto de você.</div>
      </div>
      <div class="abs" style="left:90px;top:1420px">${wordmark(150, C.cream)}</div>
      <div class="abs t" style="left:94px;bottom:140px;font-size:34px;font-weight:600;color:${C.mata200}">${ANDROID}</div>`,
      C.mata,
    ),
  },
  {
    file: 'stories/02-socorro-na-hora.png',
    html: story({
      bg: C.cream,
      kick: 'Socorro na hora',
      title: 'Pneu furou? Chave ficou dentro?',
      sub: 'O profissional mais perto recebe o seu chamado na hora.',
      screen: 'urgente',
      rotate: 3,
    }),
  },
  {
    file: 'stories/03-pagamento-protegido.png',
    html: story({
      bg: C.mata,
      dark: true,
      kick: 'Pagamento protegido',
      title: 'Só libera quando você aprova.',
      sub: 'Pix ou cartão no app. Seu dinheiro fica guardado até o serviço ficar pronto.',
      screen: 'pix',
      rotate: -3,
    }),
  },
  {
    file: 'stories/04-profissionais.png',
    html: story({
      bg: C.mataDark,
      dark: true,
      kick: 'Para profissionais',
      title: 'Seja um dos primeiros do Ajeita.',
      sub: 'Pedidos perto de você, pagamento garantido e sua nota trabalhando por você.',
      screen: 'oportunidades',
      rotate: 3,
    }),
  },
  {
    file: 'stories/05-enquete.png',
    html: story({
      bg: C.ocre50,
      kick: 'Responde aí',
      title: 'Qual serviço você mais procura?',
      sub: 'Use a enquete do Instagram aqui embaixo.',
      extra: `<div class="abs col" style="left:140px;top:1000px;width:800px;gap:26px">${[
        ['Broom', 'Diarista'],
        ['Wrench', 'Marido de aluguel'],
        ['Lightning', 'Eletricista'],
        ['Truck', 'Guincho'],
      ]
        .map(
          ([ic, n]) =>
            `<div class="row" style="gap:26px;background:${C.white};border-radius:28px;padding:28px 34px;border:2px solid ${C.stone100}">${icon(ic, 52, C.mata)}<span class="t" style="font-size:44px;font-weight:700">${n}</span></div>`,
        )
        .join('')}</div>
        <div class="abs t" style="left:0;right:0;top:1660px;text-align:center;font-size:30px;color:${C.ink2}">[ espaço para o adesivo de enquete ]</div>`,
    }),
  },
  {
    file: 'stories/06-obra.png',
    html: story({
      bg: C.cream,
      kick: 'Obra e pintura',
      title: 'Paga por etapa. Aprova cada uma.',
      sub: 'Diário de obra e aditivo só com o seu ok.',
      screen: 'etapas',
      rotate: -3,
    }),
  },
];

// ───────────────────────── Square cards (WhatsApp / feed 1:1) ─────────────────────────
const square = [
  {
    file: 'cartoes-whatsapp/01-vem-ai.png',
    html: page(
      1080,
      1080,
      `<div class="diamond" style="width:420px;height:420px;right:-150px;top:-130px"></div>
      <div class="abs col" style="left:80px;top:250px;gap:30px">
        <div class="t" style="font-size:36px;font-weight:700;color:${C.ocre};letter-spacing:.18em">EM BREVE</div>
        <div class="h" style="font-size:200px;color:${C.cream}">Vem aí.</div>
        <div class="t" style="font-size:42px;color:${C.mata200};max-width:820px">Diarista, eletricista, guincho e muito mais — num app só.</div>
      </div>
      <div class="abs" style="left:80px;bottom:80px">${wordmark(96, C.cream)}</div>`,
      C.mata,
    ),
  },
  {
    file: 'cartoes-whatsapp/02-convite-profissional.png',
    html: page(
      1080,
      1080,
      `<div class="abs col" style="left:80px;top:90px;gap:30px;width:560px">
        ${kicker('Convite', C.ink, C.ocre)}
        <div class="h" style="font-size:92px;color:${C.ink}">Você é bom de serviço?</div>
        <div class="t" style="font-size:36px;color:${C.ink2}">Entre na primeira turma de profissionais do Ajeita na sua cidade.</div>
        ${bullets(
          [
            ['MapPin', 'Pedidos perto de você'],
            ['Wallet', 'Pagamento garantido'],
            ['Star', 'Reputação que vale'],
          ],
          C.ink,
          { bg: C.mataSoft, fg: C.mata },
          30,
        )}
      </div>
      ${phone('oportunidades', { x: 660, y: 150, w: 380, rotate: 4 })}
      <div class="abs" style="left:80px;bottom:70px">${wordmark(64)}</div>`,
      C.cream,
    ),
  },
  {
    file: 'cartoes-whatsapp/03-pagamento-protegido.png',
    html: page(
      1080,
      1080,
      `<div class="abs col" style="left:80px;top:100px;gap:30px;width:560px">
        ${kicker('Pagamento protegido', C.ink, C.ocre)}
        <div class="h" style="font-size:96px;color:${C.cream}">Só libera quando você aprova.</div>
        <div class="t" style="font-size:36px;color:${C.mata200}">Pix ou cartão no app. O valor fica guardado até o fim.</div>
      </div>
      ${phone('pix', { x: 660, y: 150, w: 380, rotate: -4 })}
      <div class="abs" style="left:80px;bottom:70px">${wordmark(64, C.cream)}</div>`,
      C.mata,
    ),
  },
  {
    file: 'cartoes-whatsapp/04-socorro.png',
    html: page(
      1080,
      1080,
      `<div class="abs col" style="left:80px;top:100px;gap:30px;width:560px">
        ${kicker('Socorro na hora', C.mata, C.mataSoft)}
        <div class="h" style="font-size:96px;color:${C.ink}">Pneu furou? Chama no app.</div>
        <div class="t" style="font-size:36px;color:${C.ink2}">Guincho, borracheiro e chaveiro: quem está mais perto recebe na hora.</div>
      </div>
      ${phone('urgente', { x: 660, y: 150, w: 380, rotate: 4 })}
      <div class="abs" style="left:80px;bottom:70px">${wordmark(64)}</div>`,
      C.ocre50,
    ),
  },
  {
    file: 'perfil/foto-perfil-verde.png',
    w: 1080,
    h: 1080,
    html: page(
      1080,
      1080,
      `<div class="abs row" style="inset:0;justify-content:center">${wordmark(300, C.cream)}</div>`,
      C.mata,
    ),
  },
  {
    file: 'perfil/foto-perfil-clara.png',
    w: 1080,
    h: 1080,
    html: page(
      1080,
      1080,
      `<div class="abs row" style="inset:0;justify-content:center">${wordmark(300, C.mata)}</div>`,
      C.cream,
    ),
  },
];

// ───────────────────────── Covers ─────────────────────────
const cover = (w, h, { size, sub = true, phones = true }) =>
  page(
    w,
    h,
    `<div class="diamond" style="width:${h * 0.9}px;height:${h * 0.9}px;right:${-h * 0.2}px;top:${-h * 0.45}px"></div>
    <div class="abs col" style="left:${h * 0.16}px;top:50%;transform:translateY(-50%);gap:${h * 0.05}px">
      ${wordmark(size, C.cream)}
      ${sub ? `<div class="t" style="font-size:${size * 0.3}px;color:${C.mata200};max-width:${phones ? w - h * 1.45 : w}px">Gente boa de serviço, perto de você. <b style="color:${C.ocre}">Em breve.</b></div>` : ''}
    </div>
    ${phones ? phone('home', { x: w - h * 1.2, y: h * 0.2, w: h * 0.48, rotate: -6 }) + phone('pix', { x: w - h * 0.66, y: h * 0.1, w: h * 0.48, rotate: 6 }) : ''}`,
    C.mata,
  );
const covers = [
  {
    file: 'capas/capa-facebook-1640x624.png',
    w: 1640,
    h: 624,
    html: cover(1640, 624, { size: 150 }),
  },
  {
    file: 'capas/capa-linkedin-1584x396.png',
    w: 1584,
    h: 396,
    html: cover(1584, 396, { size: 110, phones: false }),
  },
  {
    file: 'capas/capa-youtube-2560x1440.png',
    w: 2560,
    h: 1440,
    html: page(
      2560,
      1440,
      `<div class="abs col" style="left:0;right:0;top:50%;transform:translateY(-50%);align-items:center;gap:30px">${wordmark(220, C.cream)}<div class="t" style="font-size:60px;color:${C.mata200}">Gente boa de serviço, perto de você. <b style="color:${C.ocre}">Em breve.</b></div></div>`,
      C.mata,
    ),
  },
];

// ───────────────────────── Print (PDF) ─────────────────────────
const mm = (v) => `${v}mm`;
const flyer = ({ title, sub, items, screen, audience }) =>
  page(
    559,
    794,
    `<div class="abs" style="left:0;top:0;right:0;height:420px;background:${C.mata}"></div>
    <div class="diamond" style="width:200px;height:200px;right:-70px;top:-70px"></div>
    <div class="abs col" style="left:40px;top:44px;gap:16px;width:300px">
      ${wordmark(44, C.cream)}
      <div class="t" style="font-size:12px;font-weight:700;color:${C.ocre};letter-spacing:.16em">${audience}</div>
      <div class="h" style="font-size:44px;color:${C.cream}">${title}</div>
      <div class="t" style="font-size:15px;color:${C.mata200}">${sub}</div>
    </div>
    ${phone(screen, { x: 360, y: 60, w: 170, rotate: 4 })}
    <div class="abs col" style="left:40px;top:438px;width:480px;gap:12px">
      ${bullets(items, C.ink, { bg: C.mataSoft, fg: C.mata }, 14.5)}
    </div>
    <div class="abs row" style="left:40px;right:40px;bottom:40px;gap:20px;background:${C.stone};border-radius:16px;padding:16px">
      <div style="width:88px;height:88px;background:#fff;padding:6px;border-radius:8px">${qr()}</div>
      <div class="col" style="gap:4px"><span class="h7" style="font-size:20px">Veja a prévia do app</span>
      <span class="t" style="font-size:12px;color:${C.ink2}">Aponte a câmera. ${ANDROID}. Telas ilustrativas.</span></div>
    </div>`,
    C.cream,
    `@page{size:148mm 210mm;margin:0}`,
  );
const sec = (title, body) =>
  `<div class="col" style="gap:8px"><div class="h7" style="font-size:17px;color:${C.mata}">${title}</div>${body}</div>`;
const li = (items) =>
  `<div class="col" style="gap:5px">${items.map((t) => `<div class="row t" style="gap:8px;font-size:11.5px;align-items:flex-start"><span style="flex:none;margin-top:5px;width:6px;height:6px;background:${C.ocre};transform:rotate(45deg)"></span><span>${t}</span></div>`).join('')}</div>`;
const onePager = page(
  794,
  1123,
  `<div class="abs" style="left:0;top:0;right:0;height:290px;background:${C.mata}"></div>
  <div class="diamond" style="width:230px;height:230px;right:-80px;top:-80px"></div>
  <div class="abs col" style="left:48px;top:44px;gap:14px;width:600px">
    ${wordmark(52, C.cream)}
    <div class="t" style="font-size:12px;font-weight:700;color:${C.ocre};letter-spacing:.16em">APRESENTAÇÃO PARA SÓCIOS E PARCEIROS · PRÉ-LANÇAMENTO</div>
    <div class="h" style="font-size:38px;color:${C.cream}">Gente boa de serviço, perto de você.</div>
    <div class="t" style="font-size:13.5px;color:${C.mata200}">Marketplace de serviços residenciais e de socorro: conecta clientes a profissionais avaliados, com preço combinado antes e pagamento protegido dentro do app.</div>
  </div>
  <div class="abs" style="left:48px;right:48px;top:325px;display:grid;grid-template-columns:1fr 1fr;gap:26px 36px">
    ${sec('O problema', li(['Achar profissional de confiança ainda depende de indicação no grupo da família.', 'Preço combinado de boca, sem garantia para nenhum dos lados.', 'No socorro (pneu, guincho, chaveiro) não dá para ficar pesquisando.']))}
    ${sec('A solução', li(['<b>Agendado:</b> o cliente descreve o serviço e recebe até 5 propostas, ou contrata um pacote com preço fixo.', '<b>Urgente:</b> o chamado vai para o profissional mais perto, com acompanhamento ao vivo.', '<b>Confiança:</b> identidade verificada, avaliação dos dois lados e nº de serviços feitos.', '<b>Pagamento protegido:</b> fica retido e só é liberado quando o cliente confirma.']))}
    ${sec('Como ganhamos dinheiro', li(['Comissão do profissional: 15% (12% a 18% conforme a categoria).', 'Taxa de serviço do cliente: 5% (mín. R$ 2,99, máx. R$ 19,90).', 'Ajeita Pro para profissionais: R$ 39,90/mês.', 'Destaque patrocinado e repasse antecipado.', 'Exemplo: faxina de R$ 180 → cliente paga R$ 189, profissional recebe R$ 153, plataforma fica com R$ 36.']))}
    ${sec('O que já está pronto', li(['App Android único, com modo cliente e modo profissional (prévia navegável).', 'Cadastro por celular, verificação de identidade do profissional e busca por proximidade.', 'Pedidos, propostas, agendamento, chat e notificações em tempo real.', 'Chamado urgente com rastreamento, plano recorrente e obras por etapas.', 'Núcleo de pagamentos com valor retido e liberação na confirmação (ambiente de testes).']))}
    ${sec('Próximos passos', li(['Repasses ao profissional, cartão salvo e chave Pix de recebimento.', 'Integração com o provedor de pagamentos (Pix e cartão reais).', 'Painel de administração e mediação de disputas.', 'Cidade-piloto, primeira turma de profissionais e publicação na loja.']))}
    ${sec('Metas da cidade-piloto', li(['70% dos pedidos respondidos em até 15 min (urgente: 3 min).', 'Nota média ≥ 4,6 e menos de 2% de disputas.', '35% dos clientes contratando de novo em 90 dias.', 'Take rate líquido de 12% a 18% sobre o volume transacionado.']))}
  </div>
  <div class="abs row" style="left:48px;right:48px;bottom:44px;gap:20px;background:${C.stone};border-radius:16px;padding:16px">
    <div style="width:84px;height:84px;background:#fff;padding:6px;border-radius:8px;flex:none">${qr()}</div>
    <div class="col" style="gap:4px"><span class="h7" style="font-size:18px">Veja a prévia do app</span>
    <span class="t" style="font-size:11.5px;color:${C.ink2}">Aponte a câmera ou acesse thekingtiago4-bot.github.io/Ajeita. Dados e telas da prévia são fictícios. Nome "Ajeita" provisório, sujeito à busca de marca.</span></div>
  </div>`,
  C.cream,
  `@page{size:210mm 297mm;margin:0}`,
);
const print = [
  {
    file: 'impressos/apresentacao-socios-A4.pdf',
    pdf: { width: mm(210), height: mm(297) },
    w: 794,
    h: 1123,
    html: onePager,
  },
  {
    file: 'impressos/panfleto-clientes-A5.pdf',
    pdf: { width: mm(148), height: mm(210) },
    html: flyer({
      audience: 'EM BREVE NA SUA CIDADE',
      title: 'Sua casa ajeitada, sem dor de cabeça.',
      sub: 'Profissionais avaliados, preço combinado antes e pagamento protegido no app.',
      screen: 'home',
      items: [
        ['SealCheck', 'Profissionais com identidade verificada'],
        ['Star', 'Nota e número de serviços feitos'],
        ['Lock', 'Pagamento liberado só quando você confirma'],
        ['Lightning', 'Guincho, borracheiro e chaveiro na hora'],
        ['CalendarCheck', 'Diarista, eletricista, encanador e mais'],
      ],
    }),
  },
  {
    file: 'impressos/panfleto-profissionais-A5.pdf',
    pdf: { width: mm(148), height: mm(210) },
    html: flyer({
      audience: 'PARA PROFISSIONAIS',
      title: 'Bom de serviço? O Ajeita quer você.',
      sub: 'Entre na primeira turma da sua cidade e receba pedidos perto de você.',
      screen: 'oportunidades',
      items: [
        ['MapPin', 'Pedidos na sua região, no seu horário'],
        ['Wallet', 'Pagamento garantido dentro do app'],
        ['TrendUp', 'Cada serviço bem feito vira nota e mais clientes'],
        ['Users', 'Você escolhe os pedidos que quer atender'],
        ['ShieldCheck', 'Clientes identificados e avaliados também'],
      ],
    }),
  },
  {
    file: 'impressos/cartao-de-visita-90x50.pdf',
    pdf: { width: mm(90), height: mm(50) },
    html: `<!doctype html><html><head><meta charset="utf-8"><style>${require('./lib.cjs').CSS}@page{size:90mm 50mm;margin:0}
      .card{width:90mm;height:50mm;position:relative;overflow:hidden;page-break-after:always}</style></head><body>
      <div class="card" style="background:${C.mata}"><div class="diamond" style="width:28mm;height:28mm;right:-10mm;top:-10mm"></div>
        <div class="abs col" style="left:7mm;bottom:7mm;gap:2mm">${wordmark(40, C.cream)}<span class="t" style="font-size:9pt;color:${C.mata200}">Gente boa de serviço, perto de você.</span></div></div>
      <div class="card" style="background:${C.cream}"><div class="abs col" style="left:7mm;top:7mm;gap:1.6mm">
        <span class="h7" style="font-size:13pt">Seu nome</span><span class="t" style="font-size:8pt;color:${C.ink2}">Cargo · Ajeita</span>
        <span class="t" style="font-size:8pt;margin-top:3mm">(00) 00000-0000</span><span class="t" style="font-size:8pt">seu@email.com</span></div>
        <div class="abs" style="right:7mm;bottom:7mm;width:17mm;height:17mm">${qr()}</div>
        <div class="abs t" style="left:7mm;bottom:6mm;font-size:6.5pt;color:${C.ink2}">${ANDROID}</div></div>
      </body></html>`,
  },
];

module.exports = [
  ...posts.map((p) => ({ w: 1080, h: 1350, ...p })),
  ...carousel.map((p) => ({ w: 1080, h: 1350, ...p })),
  ...stories.map((p) => ({ w: 1080, h: 1920, ...p })),
  ...square.map((p) => ({ w: 1080, h: 1080, ...p })),
  ...covers,
  ...print.map((p) => ({ w: 559, h: 794, ...p, ...(p.w ? { w: p.w, h: p.h } : {}) })),
];
