import { findCategory, formatBRL, SERVICE_CATALOG, URGENT_SHORTCUTS } from '@ajeita/shared';
import { ArrowRight, Check, LockKey, SealCheck, Star } from '@phosphor-icons/react/ssr';
import { CategoryIcon } from '@/components/CategoryIcon';
import { Wordmark } from '@/components/Wordmark';
import s from './page.module.css';

const steps = [
  {
    n: '1',
    title: 'Conte o que precisa',
    body: 'Fotos e algumas perguntas rápidas. Leva menos de dois minutos.',
  },
  {
    n: '2',
    title: 'Compare até 5 propostas',
    body: 'Preço, nota, quantos serviços já fez e a que distância está.',
  },
  {
    n: '3',
    title: 'Pague pelo app',
    body: 'O dinheiro fica guardado e só vai para o profissional quando você confirmar.',
  },
];

const trust = [
  {
    icon: SealCheck,
    title: 'Profissionais verificados',
    body: 'Documento, selfie e, para serviços dentro de casa, certidão de antecedentes.',
  },
  {
    icon: LockKey,
    title: 'Pagamento protegido',
    body: 'Pix ou cartão. Se algo der errado, nossa equipe media e você recebe de volta.',
  },
  {
    icon: Star,
    title: 'Avaliação de verdade',
    body: 'Só quem contratou avalia, e ninguém vê a nota do outro antes de enviar a sua.',
  },
];

const faq = [
  [
    'Quanto custa usar?',
    'Pedir orçamentos é grátis. Ao contratar, há uma taxa de serviço de 5% (mínimo de R$ 2,99), que cobre o pagamento protegido e a garantia.',
  ],
  [
    'E se o profissional não aparecer?',
    'Você recebe o valor integral de volta e um crédito para o próximo pedido.',
  ],
  [
    'Atende minha cidade?',
    'Começamos por uma cidade-piloto e vamos abrir novas regiões aos poucos. Deixe seu contato no app para saber quando chegarmos.',
  ],
  [
    'Sou profissional. Pago para enviar proposta?',
    'Não. Você só paga uma comissão quando é contratado e o serviço é concluído.',
  ],
];

const pro = {
  name: 'Josué Andrade',
  craft: 'Marido de aluguel',
  rating: '4,9',
  reviews: 132,
  jobs: 318,
  distance: '1,8 km',
  price: formatBRL(9000),
};

export default function Home() {
  const urgent = URGENT_SHORTCUTS.map((slug) => findCategory(slug)).filter((c) => c !== undefined);

  return (
    <>
      <header className={s.header}>
        <div className={s.container + ' ' + s.headerInner}>
          <Wordmark size={30} />
          <nav className={s.nav} aria-label="Principal">
            <a href="#como-funciona">Como funciona</a>
            <a href="#servicos">Serviços</a>
            <a href="#profissionais">Para profissionais</a>
            <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/demo/`}>Demonstração</a>
          </nav>
        </div>
      </header>

      <main>
        <section className={s.hero}>
          <div className={s.container + ' ' + s.heroGrid}>
            <div>
              <p className={s.eyebrow}>Em breve no Android</p>
              <h1 className={s.heroTitle}>
                Gente boa de serviço,
                <br />
                <span className={s.heroAccent}>perto de você.</span>
              </h1>
              <p className={s.lead}>
                Diarista, eletricista, piscineiro, guincho às duas da manhã. Profissionais avaliados
                por quem contratou, com preço combinado antes e pagamento que só é liberado quando o
                serviço fica pronto.
              </p>
              <div className={s.ctaRow}>
                <a
                  className={s.ctaPrimary}
                  href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/demo/`}
                >
                  Ver o app funcionando <ArrowRight size={18} weight="bold" aria-hidden />
                </a>
                <a className={s.ctaGhost} href="#profissionais">
                  Sou profissional
                </a>
              </div>
            </div>

            <div className={s.preview} aria-label="Prévia do aplicativo">
              <div className={s.phone}>
                <p className={s.phoneLabel}>Propostas para “Trocar 3 tomadas e um chuveiro”</p>
                <article className={s.proCard}>
                  <div className={s.avatar} aria-hidden>
                    JA
                  </div>
                  <div className={s.proBody}>
                    <div className={s.proTop}>
                      <strong>{pro.name}</strong>
                      <span className={s.verified}>
                        <SealCheck size={16} weight="fill" aria-hidden /> Verificado
                      </span>
                    </div>
                    <p className={s.muted}>
                      {pro.craft} · {pro.distance}
                    </p>
                    <p className={s.rating}>
                      <Star size={14} weight="fill" aria-hidden className={s.star} /> {pro.rating}
                      <span className={s.muted}>
                        {' '}
                        · {pro.reviews} avaliações · {pro.jobs} serviços
                      </span>
                    </p>
                  </div>
                  <div className={s.proPrice}>
                    <span className={s.muted}>proposta</span>
                    <strong>R$ 160</strong>
                  </div>
                </article>
                <article className={s.proCard + ' ' + s.proCardDim}>
                  <div className={s.avatar + ' ' + s.avatarAlt} aria-hidden>
                    MR
                  </div>
                  <div className={s.proBody}>
                    <strong>Márcia Ribeiro</strong>
                    <p className={s.muted}>Eletricista · 3,2 km</p>
                    <p className={s.rating}>
                      <Star size={14} weight="fill" aria-hidden className={s.star} /> 4,8
                      <span className={s.muted}> · 87 avaliações</span>
                    </p>
                  </div>
                  <div className={s.proPrice}>
                    <span className={s.muted}>proposta</span>
                    <strong>R$ 185</strong>
                  </div>
                </article>
                <div className={s.escrow}>
                  <LockKey size={18} aria-hidden />
                  <span>
                    Você paga pelo app. O valor só é liberado quando você confirmar o serviço.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className={s.urgent} aria-labelledby="urgente">
          <div className={s.container}>
            <h2 id="urgente" className={s.sectionTitleSm}>
              Precisa agora?
            </h2>
            <ul className={s.urgentList}>
              {urgent.map((cat) => (
                <li key={cat.slug} className={s.urgentItem}>
                  <span className={s.iconBox}>
                    <CategoryIcon name={cat.icon} />
                  </span>
                  <span>
                    <strong>{cat.name}</strong>
                    <span className={s.muted}>
                      {' '}
                      · a partir de {formatBRL(cat.startingPriceCents)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="como-funciona" className={s.section}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>Do pedido ao serviço pronto</h2>
            <ol className={s.steps}>
              {steps.map((st) => (
                <li key={st.n} className={s.step}>
                  <span className={s.stepN}>{st.n}</span>
                  <h3>{st.title}</h3>
                  <p className={s.muted}>{st.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="servicos" className={s.section + ' ' + s.sectionAlt}>
          <div className={s.container}>
            <h2 className={s.sectionTitle}>O que dá para resolver</h2>
            <div className={s.groups}>
              {SERVICE_CATALOG.map((g) => (
                <div key={g.slug} className={s.group}>
                  <h3 className={s.groupTitle}>{g.name}</h3>
                  <ul className={s.catList}>
                    {g.categories.map((cat) => (
                      <li key={cat.slug}>
                        <CategoryIcon name={cat.icon} size={20} />
                        <span>{cat.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={s.section}>
          <div className={s.container + ' ' + s.trustGrid}>
            {trust.map(({ icon: Icon, title, body }) => (
              <div key={title} className={s.trustItem}>
                <Icon size={28} aria-hidden className={s.trustIcon} />
                <h3>{title}</h3>
                <p className={s.muted}>{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="profissionais" className={s.proSection}>
          <div className={s.container + ' ' + s.proGrid}>
            <div>
              <p className={s.eyebrowInverse}>Para profissionais</p>
              <h2 className={s.proTitle}>
                Clientes perto de casa. Sem pagar para mandar proposta.
              </h2>
            </div>
            <ul className={s.proList}>
              {[
                'Você escolhe a área que atende e os horários que trabalha.',
                'Comissão só quando o serviço é concluído — de 12% a 18%, conforme a categoria.',
                'Recebimento garantido pelo app, sem calote.',
                'Suas avaliações e seu número de serviços viram sua vitrine.',
              ].map((t) => (
                <li key={t}>
                  <Check size={20} weight="bold" aria-hidden /> {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={s.section}>
          <div className={s.container + ' ' + s.faqWrap}>
            <h2 className={s.sectionTitle}>Perguntas frequentes</h2>
            <div>
              {faq.map(([q, a]) => (
                <details key={q} className={s.faq}>
                  <summary>{q}</summary>
                  <p className={s.muted}>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="lista" className={s.section + ' ' + s.sectionAlt}>
          <div className={s.container + ' ' + s.listCta}>
            <h2 className={s.sectionTitle}>O app chega primeiro ao Android.</h2>
            <p className={s.muted}>Lista de espera abre em breve.</p>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={s.container + ' ' + s.footerInner}>
          <Wordmark size={22} />
          <p className={s.muted}>
            O Ajeita conecta clientes e profissionais independentes. © {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </>
  );
}
