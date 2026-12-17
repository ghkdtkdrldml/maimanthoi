import type { EmoteThrown } from "shared";
import { expect, it } from "vitest";
import { type Bot, bot, settings, setup, until } from "./testkit.ts";

/** 헤즈업 둘 다 프리플랍 올인 → 런잇트와이스 투표 대기 */
async function allInHeadsUp(ritVoteMs = 60_000) {
	const { url, token, roomId } = await setup(
		{ nextHandDelayMs: 60_000, runoutStepMs: 0, ritVoteMs },
		{ ...settings, runItTwice: true },
	);
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 1 });
	await until(() => a.state?.seats.length === 2);
	a.socket.emit("host:startGame");
	for (const p of [a, b]) {
		await until(() => p.state?.hand?.toAct === p.id);
		const handId = p.state?.hand?.handId ?? "";
		p.socket.emit("player:action", { handId, type: "allIn" });
	}
	await until(() => !!a.state?.hand?.rit && !!b.state?.hand?.rit);
	return { a, b, handId: a.state?.hand?.handId ?? "" };
}
const done = (p: Bot) => p.state?.hand?.street === "complete";

it("런잇트와이스: 전원 동의하면 보드 두 개, 투표 중엔 승률과 남은 투표자", async () => {
	const { a, b, handId } = await allInHeadsUp();
	const h = a.state?.hand;
	expect(h?.rit?.pending.toSorted()).toEqual([a.id, b.id].toSorted());
	expect(h?.equity?.[0]?.board).toBe(0);
	expect(h?.toAct).toBeNull();
	a.socket.emit("player:ritVote", { handId, agree: true });
	await until(() => b.state?.hand?.rit?.pending.length === 1);
	expect(b.state?.hand?.rit?.pending).toEqual([b.id]);
	b.socket.emit("player:ritVote", { handId, agree: true });
	await until(() => done(a));
	expect(a.state?.hand?.board).toHaveLength(5);
	expect(a.state?.hand?.board2).toHaveLength(5);
	expect(a.state?.hand?.equity?.some((e) => e.run === 2)).toBe(true);
	const total = a.state?.seats.reduce((n, s) => n + s.stack, 0);
	expect(total).toBe(2000);
	expect([...a.leaks, ...b.leaks]).toEqual([]);
});

it("런잇트와이스: 한 명이 반대하거나 시간이 지나면 한 번만", async () => {
	const r1 = await allInHeadsUp();
	r1.b.socket.emit("player:ritVote", { handId: r1.handId, agree: false });
	await until(() => done(r1.a));
	expect(r1.a.state?.hand?.board2).toBeNull();

	const r2 = await allInHeadsUp(50);
	r2.a.socket.emit("player:ritVote", { handId: r2.handId, agree: true });
	await until(() => done(r2.a));
	expect(r2.a.state?.hand?.board2).toBeNull();
	expect(r2.a.state?.hand?.board).toHaveLength(5);
});

it("이모티콘: 착석한 다른 사람에게만, 2초에 1번, 호스트가 끌 수 있다", async () => {
	const { url, token, roomId } = await setup({ runoutStepMs: 0 });
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	const got: EmoteThrown[] = [];
	b.socket.on("emote:thrown", (e) => got.push(e));
	a.socket.emit("emote:throw", { targetPlayerId: b.id, emoteId: "heart" });
	await until(() => a.errors.length === 1);
	expect(a.errors).toEqual(["BAD_REQUEST"]); // b가 아직 안 앉음
	b.socket.emit("seat:sit", { seatIndex: 1 });
	await until(() => a.state?.seats.length === 1);
	a.socket.emit("emote:throw", { targetPlayerId: b.id, emoteId: "tomato" });
	a.socket.emit("emote:throw", { targetPlayerId: b.id, emoteId: "tomato" });
	b.socket.emit("emote:throw", { targetPlayerId: b.id, emoteId: "poop" });
	// biome-ignore lint/suspicious/noExplicitAny: 목록에 없는 ID 거부 확인
	b.socket.emit("emote:throw", { targetPlayerId: a.id, emoteId: "x" as any });
	await until(() => got.length === 1 && b.errors.length === 2);
	expect(got[0]).toEqual({ from: a.id, to: b.id, emoteId: "tomato" });
	await until(() => a.errors.length === 2);
	expect(a.errors[1]).toBe("RATE_LIMITED");
	expect(b.errors).toEqual(["BAD_REQUEST", "BAD_REQUEST"]);
	a.socket.emit("host:updateSettings", { emotesEnabled: false });
	await until(() => b.state?.settings.emotesEnabled === false);
	b.socket.emit("seat:stand");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	await until(() => b.state?.seats[0]?.playerId === a.id);
	b.socket.emit("emote:throw", { targetPlayerId: a.id, emoteId: "heart" });
	await until(() => b.errors.length === 3);
	expect(b.errors[2]).toBe("EMOTES_DISABLED");
});
