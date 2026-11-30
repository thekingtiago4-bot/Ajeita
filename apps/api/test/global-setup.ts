import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Applies migrations to the test database once per integration run. */
export default function setup(): void {
  const url =
    process.env.TEST_DATABASE_URL ?? 'postgresql://ajeita:ajeita_dev@localhost:5432/ajeita_test';
  process.env.TEST_DATABASE_URL = url;
  const dbDir = fileURLToPath(new URL('../../../packages/db', import.meta.url));
  execSync('npx prisma migrate deploy', {
    cwd: dbDir,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
