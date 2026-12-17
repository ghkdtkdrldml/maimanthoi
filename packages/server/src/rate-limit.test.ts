import { expect, test } from "vitest";
import { buildApp } from "./app.ts";
import { rateLimiter } from "./rate-limit.ts";

test("창 안에서 max번까지, 창이 지나면 다시", () => {
	const allow = rateLimiter(2, 1000);
	expect([allow("a", 0), allow("a", 10), allow("a", 20)]).toEqual([
		true,
		true,
		false,
	]);
	expect(allow("b", 20)).toBe(true);
	expect(allow("a", 1000)).toBe(true);
});

test("복구 코드 추측은 IP당 10번까지", async () => {
	const app = buildApp();
	const codes = [];
	for (let i = 0; i < 11; i++) {
		const r = await app.inject({
			method: "POST",
			url: "/api/me/recover",
			payload: { code: "AAAAAAAAAAAA" },
		});
		codes.push(r.statusCode);
	}
	expect(codes.at(-2)).not.toBe(429);
	expect(codes.at(-1)).toBe(429);
	await app.close();
});
