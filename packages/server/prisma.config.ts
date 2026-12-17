import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// 운영(Railway)은 환경 변수로 받고, 개발은 저장소 루트 .env
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

export default defineConfig({
	schema: "prisma/schema.prisma",
	datasource: { url: process.env.DATABASE_URL ?? "" },
});
