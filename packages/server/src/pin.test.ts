import { expect, it } from "vitest";
import { bot, setup } from "./testkit.ts";

it("닉네임 잠금: 남은 못 쓰고, PIN으로 다른 기기에서 이어받고, 5번 틀리면 잠긴다", async () => {
	const { app, url, token, roomId } = await setup({});
	const post = (path: string, payload: object, t?: string) =>
		app.inject({
			method: "POST",
			url: path,
			payload,
			headers: t ? { authorization: `Bearer ${t}` } : {},
		});
	const me = (t: string) =>
		app
			.inject({
				url: "/api/me/stats",
				headers: { authorization: `Bearer ${t}` },
			})
			.then((r) => r.json());

	const other = (await post("/api/session", { nickname: "host" })).json().token;
	expect((await post("/api/me/pin", { pin: "12a4" }, token)).statusCode).toBe(
		400,
	);
	expect((await post("/api/me/pin", { pin: "1234" }, token)).statusCode).toBe(
		200,
	);
	const host = await me(token);
	expect(host.lockedName).toBe("host");

	// 남은 같은 닉네임(대소문자 무시)으로 세션도, 입장도 못 한다
	expect((await post("/api/session", { nickname: "HOST" })).json().code).toBe(
		"NICKNAME_LOCKED",
	);
	await expect(bot(url, roomId, "Host")).rejects.toThrow("NICKNAME_LOCKED");
	// 잠그기 전부터 같은 닉네임을 쓰던 사람도 그 닉네임은 잠글 수 없다
	expect((await post("/api/me/pin", { pin: "9999" }, other)).statusCode).toBe(
		409,
	);

	expect(
		(await post("/api/me/login", { nickname: "host", pin: "0000" })).statusCode,
	).toBe(401);
	const login = await post("/api/me/login", { nickname: "HOST", pin: "1234" });
	expect(login.json().playerId).toBe(host.playerId);
	// 새 기기로 같은 플레이어 입장, 예전 기기 토큰도 그대로
	const b = await bot(url, roomId, "host", login.json().token);
	expect(b.id).toBe(host.playerId);
	expect((await me(token)).playerId).toBe(host.playerId);

	for (let i = 0; i < 5; i++)
		await post("/api/me/login", { nickname: "host", pin: "0000" });
	const locked = await post("/api/me/login", { nickname: "host", pin: "1234" });
	expect([locked.statusCode, locked.json().code]).toEqual([429, "PIN_LOCKED"]);
});
