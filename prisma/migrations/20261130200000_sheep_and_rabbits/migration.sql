-- AlterEnum: add sheep and rabbits as animal types.
-- Needs PostgreSQL 12 or later to add two values in one migration (Neon is newer).
ALTER TYPE "AnimalType" ADD VALUE 'SHEEP';
ALTER TYPE "AnimalType" ADD VALUE 'RABBIT';
