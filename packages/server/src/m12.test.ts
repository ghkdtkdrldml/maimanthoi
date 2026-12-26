import type { HandState } from "engine";
import { DEFAULT_SETTINGS } from "shared";
import { expect, it } from "vitest";
import { finishHand, ledgerRows, record } from "./ledger.ts";
import { newMember } from "./member.ts";
import { Room } from "./room.ts";
import { type Bot, bot, settings, setup, until } from "./testkit.ts";

async function headsUp(opts: object = {}, roomSettings: object = {}) {
	const { url, token, roomId } = await setup(
		{ nextHandDelayMs: 0, runoutStepMs: 0, ...opts },
		{ ...settings, ...roomSettings },
	);
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 1 });
	await until(() => a.state?.seats.length === 2);
	return { url, roomId, a, b };
}

/** 차례인 사람이 폴드해 핸드를 끝낸다 */
async function foldHand(a: Bot, b: Bot) {
	await until(
		() => !!a.state?.hand?.toAct && a.state.hand.street !== "complete",
	);
	const h = a.state?.hand;
	const p = h?.toAct === a.id ? a : b;
	const ends = a.handEnds;
	p.socket.emit("player:action", { handId: h?.handId ?? "", type: "fold" });
	await until(() => a.handEnds > ends);
	return h?.handId;
}

it("autoStartHands: 끄면 이번 핸드 뒤 멈추고 호스트가 다음 핸드를 연다. 다시 켜면 이어간다", async () => {
	const { a, b } = await headsUp();
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.hand);
	a.socket.emit("host:updateSettings", { autoStartHands: false });
	await until(() => a.state?.settings.autoStartHands === false);
	const first = await foldHand(a, b);
	await new Promise((r) => setTimeout(r, 100));
	expect(a.state?.hand?.handId).toBe(first);
	expect(a.state?.hand?.street).toBe("complete");

	b.socket.emit("host:startGame");
	await until(() => b.errors.includes("NOT_HOST"));
	a.socket.emit("host:startGame");
	await until(() => a.state?.hand?.handId !== first);
	// 핸드 중에 누르면 거부
	a.socket.emit("host:startGame");
	await until(() => a.errors.includes("ALREADY_STARTED"));

	a.socket.emit("host:updateSettings", { autoStartHands: true });
	const second = await foldHand(a, b);
	await until(() => !!a.state?.hand && a.state.hand.handId !== second);
});

it("showEquity: 핸드 중에 켜도 그 핸드는 승률을 보내지 않는다", async () => {
	const { a, b } = await headsUp({}, { showEquity: false });
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.hand);
	a.socket.emit("host:updateSettings", { showEquity: true });
	await until(() => a.state?.settings.showEquity === true);
	for (const p of [a, b]) {
		await until(() => p.state?.hand?.toAct === p.id);
		const handId = p.state?.hand?.handId ?? "";
		p.socket.emit("player:action", { handId, type: "allIn" });
	}
	await until(() => a.state?.hand?.street === "complete");
	expect(a.state?.hand?.equity).toBeNull();
	expect(b.state?.hand?.equity).toBeNull();
});

it("maxPlayers: 꽉 차면 TABLE_FULL", async () => {
	const { url, roomId } = await headsUp({}, { maxPlayers: 2 });
	const c = await bot(url, roomId, "c");
	c.socket.emit("seat:sit", { seatIndex: 2 });
	await until(() => c.errors.includes("TABLE_FULL"));
});

it("호스트 위임: 예전 호스트는 NOT_HOST, 새 호스트는 호스트 이벤트를 쓴다. 관전자 목록", async () => {
	const { url, roomId, a, b } = await headsUp();
	const c = await bot(url, roomId, "c");
	await until(() => a.state?.spectators.length === 1);
	expect(a.state?.spectators).toEqual([{ playerId: c.id, nickname: "c" }]);

	b.socket.emit("host:transfer", { playerId: c.id });
	await until(() => b.errors.includes("NOT_HOST"));
	a.socket.emit("host:transfer", { playerId: b.id });
	await until(() => c.state?.hostId === b.id);
	a.socket.emit("host:pause", { mode: "now" });
	await until(() => a.errors.includes("NOT_HOST"));
	b.socket.emit("host:pause", { mode: "now" });
	await until(() => a.state?.pausedAt !== null);

	c.socket.disconnect();
	await until(() => a.state?.spectators.length === 0);
});

it("호스트 이어받기: 호스트가 끊기고 시간이 지나야, 앉은 사람만, 먼저 누른 한 명만", async () => {
	const { url, roomId, a, b } = await headsUp({ hostClaimMs: 300 });
	const c = await bot(url, roomId, "c");
	a.socket.emit("host:startGame");
	a.socket.emit("host:pause", { mode: "now" });
	await until(() => !!b.state?.pausedAt);
	expect(b.state?.hostClaimAt).toBeNull();
	b.socket.emit("host:claim");
	await until(() => b.errors.length === 1);

	a.socket.disconnect();
	await until(() => !!b.state?.hostClaimAt);
	b.socket.emit("host:claim");
	await until(() => b.errors.length === 2);
	expect(b.errors).toEqual(["HOST_PRESENT", "HOST_PRESENT"]);

	await new Promise((r) => setTimeout(r, 350));
	c.socket.emit("host:claim");
	await until(() => c.errors.includes("NOT_SEATED"));
	b.socket.emit("host:claim");
	await until(() => c.state?.hostId === b.id && c.chat.length === 1);
	expect(c.state?.hostClaimAt).toBeNull();
	c.socket.emit("seat:sit", { seatIndex: 2 });
	c.socket.emit("host:claim");
	await until(() => c.errors.includes("HOST_PRESENT"));

	b.socket.emit("host:resume");
	await until(() => c.state?.pausedAt === null);
	// 원래 호스트가 돌아와도 권한은 그대로
	const back = await bot(url, roomId, "host", a.token);
	await until(() => back.state?.hostId === b.id);
});

it("바운티는 멤버에 쌓여 원장 줄에 따로 나오고 net에는 이미 들어 있다", () => {
	const room = new Room("r", "a", DEFAULT_SETTINGS, {
		rng: { int: () => 0 },
		runoutStepMs: 0,
	});
	for (const id of ["a", "b", "c"]) {
		room.members.set(id, { ...newMember(id, id), stack: 100 });
		record(room, id, "BUY_IN", 100);
	}
	const s = {
		players: [
			{ id: "a", stack: 120 },
			{ id: "b", stack: 90 },
			{ id: "c", stack: 90 },
		],
	} as unknown as HandState;
	finishHand(room, s, [
		{
			type: "bounty",
			playerId: "a",
			cards: ["7c", "2d"],
			paid: [
				{ playerId: "b", amount: 4 },
				{ playerId: "c", amount: 4 },
			],
		},
	]);
	const rows = ledgerRows(room);
	expect(rows.map((r) => [r.playerId, r.net, r.bounty])).toEqual([
		["a", 20, 8],
		["b", -10, -4],
		["c", -10, -4],
	]);
});
