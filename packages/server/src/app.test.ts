import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { autoPlay, bot, cleanup, setup, until } from "./testkit.ts";

it("봇 3명이 소켓으로 풀 핸드를 연속 진행하고 상대 카드는 새지 않는다", async () => {
	const { url, token, roomId } = await setup({
		nextHandDelayMs: 5,
		runoutStepMs: 0,
	});
	const bots = [
		await bot(url, roomId, "host", token),
		await bot(url, roomId, "b1"),
		await bot(url, roomId, "b2"),
	];
	bots.forEach(autoPlay);
	for (const [i, b] of bots.entries())
		b.socket.emit("seat:sit", { seatIndex: i * 3 });
	await until(() => bots.every((b) => b.state?.seats.length === 3));
	bots[1]?.socket.emit("host:startGame");
	await until(() => bots[1]?.errors.includes("NOT_HOST") ?? false);
	bots[0]?.socket.emit("host:startGame");
	await until(() => bots.every((b) => b.handEnds >= 20), 20_000);

	for (const b of bots) {
		expect(b.leaks).toEqual([]);
		expect(b.errors).toEqual(b === bots[1] ? ["NOT_HOST"] : []);
	}
	// 좌석 스택은 핸드가 끝날 때만 갱신되므로 언제 봐도 합계가 보존된다
	const seats = bots[0]?.state?.seats ?? [];
	expect(seats.reduce((a, s) => a + s.stack, 0)).toBe(3000);
}, 30_000);

it("차례가 아닌 액션과 잘못된 페이로드는 거부, 시간이 지나면 자동 체크/폴드", async () => {
	const { url, token, roomId } = await setup({
		nextHandDelayMs: 60_000,
		turnMs: 50,
	});
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 1 });
	await until(() => a.state?.seats.length === 2);
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.hand);
	const h = a.state?.hand;
	const waiting = h?.toAct === a.id ? b : a;
	waiting.socket.emit("player:action", {
		handId: h?.handId ?? "",
		type: "check",
	});
	waiting.socket.emit("player:action", {
		handId: h?.handId ?? "",
		type: "raise",
		amount: 1.5,
	} as never);
	waiting.socket.emit("seat:sit", { seatIndex: 99 });
	await until(() => waiting.errors.length === 3);
	expect(waiting.errors).toEqual([
		"NOT_YOUR_TURN",
		"BAD_REQUEST",
		"BAD_REQUEST",
	]);
	// 아무도 행동하지 않아도 타이머가 핸드를 끝낸다
	await until(() => a.state?.hand?.street === "complete", 5_000);
	expect(a.handEnds).toBe(1);

	// 끝난 핸드는 카드 보여주기로 공개할 수 있다(폴드한 사람도)
	const handId = a.state?.hand?.handId ?? "";
	const theirs = () => b.state?.hand?.players.find((p) => p.playerId === a.id);
	expect(theirs()?.hole).toBeNull();
	a.socket.emit("hand:show", { handId });
	await until(() => !!theirs()?.hole);
	expect(theirs()?.shown).toBe(true);
	expect(theirs()?.hole).toHaveLength(2);
	const before = b.errors.length;
	b.socket.emit("hand:show", { handId: "nope" });
	await until(() => b.errors.length > before);
	expect(b.errors.at(-1)).toBe("STALE_HAND");

	// 설정 변경: 호스트만, 합친 결과가 규칙에 맞아야 한다
	b.socket.emit("host:updateSettings", { nextHandSeconds: 10 });
	await until(() => b.errors.at(-1) === "NOT_HOST");
	a.socket.emit("host:updateSettings", { bigBlind: 99_999 });
	await until(() => a.errors.at(-1) === "BAD_REQUEST");
	a.socket.emit("host:updateSettings", { nextHandSeconds: 10, bigBlind: 4 });
	await until(() => b.state?.settings.nextHandSeconds === 10);
	expect(b.state?.settings).toMatchObject({ smallBlind: 1, bigBlind: 4 });
});

const webBuilt = existsSync(join(import.meta.dirname, "../../web/dist"));
it.skipIf(!webBuilt)(
	"빌드된 웹을 서빙하고 화면 경로는 index.html로",
	async () => {
		const app = buildApp();
		cleanup.push(() => app.close());
		const page = await app.inject({ url: "/r/abc123" });
		expect(page.statusCode).toBe(200);
		expect(page.body).toContain('<div id="root">');
		const api = await app.inject({ url: "/api/nope" });
		expect(api.statusCode).toBe(404);
		expect(api.json()).toEqual({ code: "NOT_FOUND" });
	},
);
