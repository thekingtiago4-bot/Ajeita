import type { Metadata } from 'next';
import { Wordmark } from '@/components/Wordmark';
import { DemoFrame } from './DemoFrame';
import s from './demo.module.css';

export const metadata: Metadata = {
  title: 'Demonstração',
  description:
    'Experimente o app Ajeita: pedir orçamento, comparar propostas, contratar e acompanhar o serviço.',
};

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

const steps: Array<{ title: string; body: string }> = [
  {
    title: 'Entre com qualquer celular',
    body: 'Use um número com DDD. O código de acesso da demonstração é 123456.',
  },
  {
    title: 'Veja quem atende perto',
    body: 'A tela Início mostra profissionais perto da Av. Paulista, ordenados pelo ranking do app (perfis fictícios).',
  },
  {
    title: 'Peça orçamentos',
    body: 'Toque em “Jardineiro” → “Pedir orçamentos”, descreva e envie.',
  },
  {
    title: 'Compare as propostas',
    body: 'Em segundos chegam propostas dos profissionais da região, com preço, nota, nº de serviços e horário. Contrate uma.',
  },
  {
    title: 'Pague e acompanhe',
    body: 'O pagamento é simulado. O profissional sai, inicia e conclui — a linha do tempo atualiza sozinha.',
  },
  {
    title: 'Confirme a conclusão',
    body: 'O valor só seria liberado ao profissional depois da sua confirmação.',
  },
  {
    title: 'Veja o lado do profissional',
    body: 'Perfil → “Modo profissional” → Pedidos: envie uma proposta. O cliente aceita e o serviço entra na Agenda.',
  },
];

export default function DemoPage() {
  const appUrl = `${base}/app/`;
  return (
    <main className={s.wrap}>
      <section className={s.side}>
        <a href={`${base}/`} className={s.back} aria-label="Voltar ao site">
          <Wordmark size={26} />
        </a>
        <p className={s.eyebrow}>Demonstração interativa</p>
        <h1 className={s.title}>Do pedido ao serviço pronto, em 2 minutos.</h1>
        <p className={s.lead}>
          Este é o app Android rodando no navegador, com dados fictícios e pagamentos simulados.
          Nenhuma cobrança é feita e nada é enviado a terceiros.
        </p>
        <ol className={s.steps}>
          {steps.map((st, i) => (
            <li key={st.title}>
              <span className={s.n}>{i + 1}</span>
              <div>
                <strong>{st.title}</strong>
                <p>{st.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className={s.mobileHint}>
          No celular? <a href={appUrl}>Abra o app em tela cheia</a>.
        </p>
      </section>
      <DemoFrame src={appUrl} />
    </main>
  );
}
