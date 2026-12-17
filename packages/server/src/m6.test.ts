import { expect, it } from "vitest";
import { autoPlay, type Bot, bot, settings, setup, until } from "./testkit.ts";

const seatOf = (b: Bot, id: string) =>
	b.state?.seats.find((s) => s.playerId === id);

it("새로고침(재접속)해도 같은 좌석과 칩, 진행 중 핸드의 내 카드로 복귀", async () => {
	const { url, token, roomId } = await setup({ nextHandDelayMs: 60_000 });
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 4 });
	await until(() => a.state?.seats.length === 2);
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.hand);
	const before = seatOf(a, b.id);
	const myHole = b.state?.hand?.players.find((p) => p.playerId === b.id)?.hole;

	b.socket.disconnect();
	await until(() => seatOf(a, b.id)?.connected === false);
	expect(seatOf(a, b.id)?.offlineSince).toBeTypeOf("number");

	const b2 = await bot(url, roomId, "b", b.token);
	expect(b2.id).toBe(b.id);
	await until(() => !!b2.state);
	expect(seatOf(b2, b.id)).toMatchObject({
		seat: 4,
		stack: before?.stack,
		connected: true,
		offlineSince: null,
	});
	const hole = b2.state?.hand?.players.find((p) => p.playerId === b.id)?.hole;
	expect(hole).toEqual(myHole);
	expect(hole).toHaveLength(2);
});

it("연속 3번 시간 초과면 자리비움, 복귀하면 다시 핸드", async () => {
	const { url, token, roomId } = await setup({
		nextHandDelayMs: 5,
		turnMs: 20,
	});
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 1 });
	await until(() => a.state?.seats.length === 2);
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.seats.some((s) => s.sittingOut));
	const out = a.state?.seats.find((s) => s.sittingOut);
	await until(() => a.state?.hand?.street === "complete");
	const ends = a.handEnds;
	await new Promise((r) => setTimeout(r, 100));
	expect(a.handEnds).toBe(ends); // 1명만 남아 핸드가 멈춘다

	const who = out?.playerId === a.id ? a : b;
	who.socket.emit("seat:sitin");
	await until(() => a.handEnds > ends);
});

it("일어났다 앉아도 칩을 새로 받지 않고, 칩이 0이면 승인 리바이", async () => {
	const { url, token, roomId } = await setup(
		{ nextHandDelayMs: 5, runoutStepMs: 0 },
		{ ...settings, buyIn: 2, rebuyMode: "approval" },
	);
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 1 });
	await until(() => a.state?.seats.length === 2);
	// 칩이 남아 있으면 리바이 불가
	b.socket.emit("player:rebuy", {});
	await until(() => b.errors.includes("NOT_BUSTED"));

	// 바이인 2 = BB라 매 핸드 올인. 누군가 0이 될 때까지
	autoPlay(a);
	autoPlay(b);
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.seats.some((s) => s.stack === 0));
	const busted = a.state?.seats.find((s) => s.stack === 0)?.playerId;
	const loser = busted === a.id ? a : b;

	loser.socket.emit("seat:stand");
	await until(() => !seatOf(a, loser.id));
	loser.socket.emit("seat:sit", { seatIndex: 5 });
	await until(() => seatOf(a, loser.id)?.seat === 5);
	expect(seatOf(a, loser.id)?.stack).toBe(0);

	loser.socket.emit("player:rebuy", {});
	await until(() => seatOf(a, loser.id)?.rebuyRequested === true);
	if (loser !== b) {
		b.socket.emit("host:rebuyDecision", { playerId: a.id, approve: true });
		await until(() => b.errors.includes("NOT_HOST"));
	}
	a.socket.emit("host:rebuyDecision", { playerId: loser.id, approve: true });
	await until(() => (seatOf(a, loser.id)?.stack ?? 0) > 0);
	expect(seatOf(a, loser.id)?.rebuyRequested).toBe(false);
});

it("일어났다 다시 앉고 BB가 그 자리를 지나갔으면 첫 핸드에 블라인드를 낸다", async () => {
	const { url, token, roomId } = await setup({
		nextHandDelayMs: 5,
		runoutStepMs: 0,
	});
	const bots = [
		await bot(url, roomId, "host", token),
		await bot(url, roomId, "b"),
		await bot(url, roomId, "c"),
	];
	bots.forEach(autoPlay);
	for (const [i, b] of bots.entries())
		b.socket.emit("seat:sit", { seatIndex: i });
	await until(() => bots[0]?.state?.seats.length === 3);
	const [a, , c] = bots as [Bot, Bot, Bot];
	a.socket.emit("host:startGame");
	await until(() => a.handEnds >= 2);
	c.socket.emit("seat:stand");
	const ends = a.handEnds;
	await until(() => !seatOf(a, c.id));
	// 서 있는 동안 헤즈업 두 핸드가 끝나면 BB가 2번 자리를 지나간다
	await until(() => a.handEnds >= ends + 3);
	c.events.length = 0;
	c.socket.emit("seat:sit", { seatIndex: 2 });
	await until(() =>
		c.events.some(
			(e) => e.event.type === "dealHole" && e.event.playerId === c.id,
		),
	);
	const handId = c.events.find((e) => e.event.type === "dealHole")?.handId;
	const posted = c.events.filter(
		(e) =>
			e.handId === handId &&
			e.event.type === "postBlind" &&
			e.event.playerId === c.id,
	);
	expect(posted).toHaveLength(1);
});

it("호스트: 일시정지·재개, 칩 추가, 강퇴", async () => {
	const { url, token, roomId } = await setup({ nextHandDelayMs: 60_000 });
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	const c = await bot(url, roomId, "c");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 1 });
	c.socket.emit("seat:sit", { seatIndex: 2 });
	await until(() => a.state?.seats.length === 3);
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.hand?.deadline);

	b.socket.emit("host:pause", { mode: "now" });
	await until(() => b.errors.includes("NOT_HOST"));
	a.socket.emit("host:pause", { mode: "now" });
	await until(() => a.state?.pausedAt !== null);
	expect(a.state?.hand?.deadline).toBeNull();
	const hand = a.state?.hand;
	const actor = [a, b, c].find((x) => x.id === hand?.toAct) as Bot;
	actor.socket.emit("player:action", {
		handId: hand?.handId ?? "",
		type: "fold",
	});
	await until(() => actor.errors.includes("PAUSED"));
	a.socket.emit("host:resume");
	await until(() => a.state?.pausedAt === null && !!a.state?.hand?.deadline);

	a.socket.emit("host:addChips", { playerId: b.id, amount: 50 });
	a.socket.emit("host:kick", { playerId: c.id });
	await until(() => c.errors.includes("KICKED"));
	await expect(bot(url, roomId, "c", c.token)).rejects.toThrow("KICKED");
});

it("채팅: 방송, 200자 제한, 1초에 1번, 입장 때 기록", async () => {
	const { url, token, roomId } = await setup({});
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	a.socket.emit("chat:send", { text: "<b>안녕</b>" });
	await until(() => b.chat.length === 1);
	expect(b.chat[0]).toMatchObject({ from: a.id, text: "<b>안녕</b>" });
	a.socket.emit("chat:send", { text: "또" });
	await until(() => a.errors.includes("RATE_LIMITED"));
	b.socket.emit("chat:send", { text: "x".repeat(201) });
	await until(() => b.errors.includes("BAD_REQUEST"));
	const c = await bot(url, roomId, "c");
	await until(() => c.chat.length === 1);
});
