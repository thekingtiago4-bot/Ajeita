(globalThis.TURBOPACK || (globalThis.TURBOPACK = [])).push([
  'object' == typeof document ? document.currentScript : void 0,
  3351,
  (e) => {
    'use strict';
    var t = e.i(43476),
      a = e.i(71645),
      s = e.i(81368);
    e.s([
      'DemoFrame',
      0,
      function ({ src: e }) {
        let [l, o] = (0, a.useState)(0);
        return (0, t.jsxs)('section', {
          className: s.default.stage,
          'aria-label': 'App Ajeita em execução',
          children: [
            (0, t.jsx)('div', {
              className: s.default.phone,
              children: (0, t.jsx)(
                'iframe',
                {
                  src: e,
                  title: 'App Ajeita — demonstração',
                  className: s.default.screen,
                  allow: 'geolocation',
                },
                l,
              ),
            }),
            (0, t.jsxs)('div', {
              className: s.default.controls,
              children: [
                (0, t.jsx)('button', {
                  type: 'button',
                  className: s.default.btnGhost,
                  onClick: () => o((e) => e + 1),
                  children: 'Recomeçar demonstração',
                }),
                (0, t.jsx)('a', {
                  className: s.default.btn,
                  href: e,
                  target: '_blank',
                  rel: 'noopener',
                  children: 'Abrir em tela cheia',
                }),
              ],
            }),
          ],
        });
      },
    ]);
  },
  81368,
  (e) => {
    e.v({
      back: '_3VpR2q_back',
      btn: '_3VpR2q_btn',
      btnGhost: '_3VpR2q_btnGhost',
      controls: '_3VpR2q_controls',
      eyebrow: '_3VpR2q_eyebrow',
      lead: '_3VpR2q_lead',
      mobileHint: '_3VpR2q_mobileHint',
      n: '_3VpR2q_n',
      phone: '_3VpR2q_phone',
      screen: '_3VpR2q_screen',
      stage: '_3VpR2q_stage',
      steps: '_3VpR2q_steps',
      title: '_3VpR2q_title',
      wrap: '_3VpR2q_wrap',
    });
  },
]);
