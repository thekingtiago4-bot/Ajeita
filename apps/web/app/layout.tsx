import '@ajeita/tokens/css';
import './globals.css';
import { brand } from '@ajeita/tokens';
import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Figtree } from 'next/font/google';
import type { ReactNode } from 'react';

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display-loaded',
});
const body = Figtree({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body-loaded',
});

export const metadata: Metadata = {
  title: {
    default: `${brand.name} — serviços para casa e socorro automotivo`,
    template: `%s · ${brand.name}`,
  },
  description:
    'Diarista, marido de aluguel, eletricista, piscineiro, guincho e borracheiro avaliados, perto de você. Pagamento protegido pelo app.',
  applicationName: brand.name,
};

export const viewport: Viewport = { themeColor: '#0E5A47', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
