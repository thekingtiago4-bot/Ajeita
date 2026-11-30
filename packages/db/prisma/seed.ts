/**
 * Idempotent seed: service catalog (from @ajeita/shared) + a dev admin account.
 * Safe to run repeatedly. Never creates the admin in production.
 */
import { normalizeBrMobile, SERVICE_CATALOG } from '@ajeita/shared';
import { createPrismaClient } from '../src/client.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const prisma = createPrismaClient({ connectionString: url, max: 2 });

async function seedCatalog() {
  let categories = 0;
  for (const [gi, group] of SERVICE_CATALOG.entries()) {
    const g = await prisma.serviceGroup.upsert({
      where: { slug: group.slug },
      create: { slug: group.slug, name: group.name, sortOrder: gi },
      update: { name: group.name, sortOrder: gi },
    });
    for (const [ci, cat] of group.categories.entries()) {
      const data = {
        name: cat.name,
        description: cat.description,
        icon: cat.icon,
        mode: cat.mode,
        requiresBackgroundCheck: cat.requiresBackgroundCheck,
        commissionBps: cat.commissionBps,
        startingPriceCents: cat.startingPriceCents,
        urgentBaseCents: cat.urgent?.baseCents ?? null,
        urgentPerKmCents: cat.urgent?.perKmCents ?? null,
        lateCancelFeeCents: cat.urgent?.lateCancelFeeCents ?? null,
        sortOrder: ci,
        groupId: g.id,
      };
      await prisma.serviceCategory.upsert({
        where: { slug: cat.slug },
        create: { slug: cat.slug, ...data },
        update: data,
      });
      categories++;
    }
  }
  return categories;
}

async function seedDevAdmin() {
  if (process.env.NODE_ENV === 'production') return null;
  const phone = normalizeBrMobile(process.env.SEED_ADMIN_PHONE ?? '11999990000');
  if (!phone) throw new Error('SEED_ADMIN_PHONE invalid');
  await prisma.user.upsert({
    where: { phone },
    create: { phone, name: 'Admin (dev)', roles: ['CLIENT', 'ADMIN'], phoneVerifiedAt: new Date() },
    update: { roles: ['CLIENT', 'ADMIN'] },
  });
  return phone;
}

const categories = await seedCatalog();
const admin = await seedDevAdmin();
console.warn(
  `Seed ok: ${SERVICE_CATALOG.length} groups, ${categories} categories${admin ? `, dev admin ${admin}` : ''}`,
);
await prisma.$disconnect();
