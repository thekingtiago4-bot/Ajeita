/**
 * Canonical launch catalog (PRODUCT.md §3). Source for the DB seed; the database is
 * the runtime source of truth (admins can toggle per city).
 * `icon` is a Phosphor icon name (PascalCase) available in both phosphor-react-native and @phosphor-icons/react.
 */
export type CategoryMode = 'SCHEDULED' | 'URGENT' | 'BOTH';

export interface CatalogCategory {
  slug: string;
  name: string;
  description: string;
  icon: string;
  mode: CategoryMode;
  requiresBackgroundCheck: boolean;
  commissionBps: number;
  /** "a partir de" reference shown before proposals, in cents. */
  startingPriceCents: number;
  urgent?: { baseCents: number; perKmCents: number; lateCancelFeeCents: number };
}

export interface CatalogGroup {
  slug: string;
  name: string;
  categories: CatalogCategory[];
}

const c = (
  slug: string,
  name: string,
  description: string,
  icon: string,
  startingPriceCents: number,
  opts: Partial<
    Pick<CatalogCategory, 'mode' | 'requiresBackgroundCheck' | 'commissionBps' | 'urgent'>
  > = {},
): CatalogCategory => ({
  slug,
  name,
  description,
  icon,
  startingPriceCents,
  mode: opts.mode ?? 'SCHEDULED',
  requiresBackgroundCheck: opts.requiresBackgroundCheck ?? false,
  commissionBps: opts.commissionBps ?? 1500,
  ...(opts.urgent ? { urgent: opts.urgent } : {}),
});

const inHome = { requiresBackgroundCheck: true } as const;

export const SERVICE_CATALOG: CatalogGroup[] = [
  {
    slug: 'limpeza',
    name: 'Limpeza',
    categories: [
      c(
        'faxina',
        'Diarista',
        'Faxina completa ou de manutenção, avulsa ou recorrente.',
        'Broom',
        15000,
        { ...inHome, commissionBps: 1200 },
      ),
      c('passadoria', 'Passadoria', 'Roupas passadas e dobradas na sua casa.', 'TShirt', 9000, {
        ...inHome,
        commissionBps: 1200,
      }),
      c(
        'limpeza-pos-obra',
        'Limpeza pós-obra',
        'Remoção de pó, tinta e resíduos depois da reforma.',
        'Sparkle',
        35000,
        inHome,
      ),
      c(
        'estofados',
        'Limpeza de estofados',
        'Sofás, colchões e tapetes higienizados.',
        'Couch',
        18000,
        inHome,
      ),
    ],
  },
  {
    slug: 'reparos',
    name: 'Reparos',
    categories: [
      c(
        'marido-de-aluguel',
        'Marido de aluguel',
        'Pequenos consertos, instalações e ajustes em geral.',
        'Wrench',
        9000,
        inHome,
      ),
      c(
        'eletricista',
        'Eletricista',
        'Tomadas, chuveiro, disjuntores e instalações.',
        'Lightning',
        12000,
        inHome,
      ),
      c(
        'encanador',
        'Encanador',
        'Vazamentos, torneiras, registros e instalações.',
        'Drop',
        12000,
        inHome,
      ),
      c(
        'montagem-moveis',
        'Montagem de móveis',
        'Montagem e desmontagem de móveis.',
        'Hammer',
        10000,
        inHome,
      ),
      c(
        'pedreiro',
        'Pedreiro',
        'Alvenaria, reboco, pisos e pequenas obras.',
        'Wall',
        20000,
        inHome,
      ),
      c('gesso-drywall', 'Gesso e drywall', 'Forros, sancas e divisórias.', 'Ruler', 25000, inHome),
      c(
        'vidraceiro',
        'Vidraceiro',
        'Box, espelhos, janelas e vidros sob medida.',
        'Square',
        15000,
        inHome,
      ),
      c('serralheiro', 'Serralheiro', 'Portões, grades e estruturas metálicas.', 'GearSix', 20000),
    ],
  },
  {
    slug: 'urgente',
    name: 'Urgente em casa',
    categories: [
      c('chaveiro', 'Chaveiro', 'Abertura de portas, troca de fechaduras e cópias.', 'Key', 9000, {
        mode: 'BOTH',
        commissionBps: 1800,
        urgent: { baseCents: 9000, perKmCents: 200, lateCancelFeeCents: 2000 },
      }),
      c(
        'desentupimento',
        'Desentupidora',
        'Pias, ralos, vasos e caixas de gordura.',
        'Pipe',
        15000,
        {
          mode: 'BOTH',
          commissionBps: 1800,
          urgent: { baseCents: 15000, perKmCents: 250, lateCancelFeeCents: 3000 },
        },
      ),
    ],
  },
  {
    slug: 'automotivo',
    name: 'Socorro automotivo',
    categories: [
      c('borracheiro', 'Borracheiro', 'Troca e reparo de pneu onde você estiver.', 'Tire', 8000, {
        mode: 'URGENT',
        commissionBps: 1800,
        urgent: { baseCents: 8000, perKmCents: 250, lateCancelFeeCents: 2000 },
      }),
      c('guincho', 'Guincho', 'Reboque de carros e motos.', 'Truck', 15000, {
        mode: 'URGENT',
        commissionBps: 1800,
        urgent: { baseCents: 15000, perKmCents: 400, lateCancelFeeCents: 4000 },
      }),
      c(
        'bateria-auto',
        'Bateria e carga',
        'Carga, chupeta e troca de bateria.',
        'BatteryCharging',
        8000,
        {
          mode: 'URGENT',
          commissionBps: 1800,
          urgent: { baseCents: 8000, perKmCents: 200, lateCancelFeeCents: 2000 },
        },
      ),
      c(
        'chaveiro-auto',
        'Chaveiro automotivo',
        'Abertura de veículos e cópia de chaves.',
        'Car',
        12000,
        {
          mode: 'URGENT',
          commissionBps: 1800,
          urgent: { baseCents: 12000, perKmCents: 250, lateCancelFeeCents: 2500 },
        },
      ),
    ],
  },
  {
    slug: 'area-externa',
    name: 'Área externa',
    categories: [
      c(
        'piscina',
        'Piscineiro',
        'Limpeza, tratamento da água e manutenção.',
        'SwimmingPool',
        12000,
        { commissionBps: 1200 },
      ),
      c(
        'jardinagem',
        'Jardineiro',
        'Corte de grama, poda leve e manutenção de jardins.',
        'Plant',
        10000,
        { commissionBps: 1200 },
      ),
      c('poda', 'Poda de árvores', 'Poda e remoção de galhos com segurança.', 'Tree', 25000),
      c(
        'caixa-dagua',
        "Limpeza de caixa d'água",
        'Limpeza e higienização com laudo.',
        'Cylinder',
        18000,
      ),
    ],
  },
  {
    slug: 'reforma',
    name: 'Reforma e instalação',
    categories: [
      c('pintura', 'Pintor', 'Pintura interna, externa e textura.', 'PaintRoller', 30000, inHome),
      c(
        'ar-condicionado',
        'Ar-condicionado',
        'Instalação, limpeza e manutenção.',
        'Snowflake',
        25000,
        inHome,
      ),
      c(
        'dedetizacao',
        'Dedetização',
        'Controle de pragas com produtos certificados.',
        'Bug',
        20000,
        inHome,
      ),
    ],
  },
  {
    slug: 'mudancas',
    name: 'Mudanças',
    categories: [
      c('frete', 'Frete e mudança', 'Pequenas mudanças e transporte de itens.', 'Package', 15000),
    ],
  },
];

export const ALL_CATEGORIES: CatalogCategory[] = SERVICE_CATALOG.flatMap((g) => g.categories);

export function findCategory(slug: string): CatalogCategory | undefined {
  return ALL_CATEGORIES.find((cat) => cat.slug === slug);
}

export const URGENT_SHORTCUTS = ['guincho', 'borracheiro', 'chaveiro', 'bateria-auto'] as const;
