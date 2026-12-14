import "dotenv/config";
import path from "path";
import { defineConfig } from "prisma/config";
import { PrismaPg } from "@prisma/adapter-pg";

export default defineConfig({
  earlyAccess: true,
  schema: path.join("prisma", "schema.prisma"),
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
  migrations: {
    // @ts-expect-error PrismaPg constructor type accepts PoolConfig/string at runtime
    async adapter(env) {
      return new PrismaPg({
        connectionString: env.DIRECT_URL || env.DATABASE_URL,
      });
    },
  },
});