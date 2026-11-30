import "dotenv/config";
import { defineConfig } from "prisma/config";

// The Prisma CLI (migrations) should talk to Postgres directly, not through
// Neon's connection pooler. The app itself uses the pooled DATABASE_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
  },
});
