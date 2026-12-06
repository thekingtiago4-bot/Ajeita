'use client';

import { useState } from 'react';
import s from './demo.module.css';

/** Phone-sized frame around the demo app, with restart and full-screen controls. */
export function DemoFrame({ src }: { src: string }) {
  const [key, setKey] = useState(0);
  return (
    <section className={s.stage} aria-label="App Ajeita em execução">
      <div className={s.phone}>
        <iframe
          key={key}
          src={src}
          title="App Ajeita — demonstração"
          className={s.screen}
          allow="geolocation"
        />
      </div>
      <div className={s.controls}>
        <button type="button" className={s.btnGhost} onClick={() => setKey((k) => k + 1)}>
          Recomeçar demonstração
        </button>
        <a className={s.btn} href={src} target="_blank" rel="noopener">
          Abrir em tela cheia
        </a>
      </div>
    </section>
  );
}
