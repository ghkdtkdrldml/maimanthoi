import { buildApp } from "./app.ts";
import { createDb } from "./db.ts";

const url = process.env.DATABASE_URL;
const app = buildApp({
	logger: true,
	trustProxy: 1,
	db: url ? createDb(url) : undefined,
});
await app.listen({ port: Number(process.env.PORT ?? 3000), host: "0.0.0.0" });
