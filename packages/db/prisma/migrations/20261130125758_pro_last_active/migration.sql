-- AlterTable
ALTER TABLE "professional_profiles" ADD COLUMN     "last_active_at" TIMESTAMPTZ(3);


-- Backfill from the latest session of each professional.
UPDATE "professional_profiles" p SET "last_active_at" = s.last
FROM (SELECT user_id, max(created_at) AS last FROM "sessions" GROUP BY user_id) s
WHERE s.user_id = p.user_id;
