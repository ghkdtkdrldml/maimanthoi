import { existsSync } from "node:fs";
import { type HandEvent, replay } from "engine";
import type {
	HandDetail,
	HandSummary,
	LedgerResponse,
	MeResponse,
	SettlementResponse,
} from "shared";
import { afterAll, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { createDb } from "./db.ts";
import { autoPlay, bot, settings, setup, until } from "./testkit.ts";

// 실제 Postgres가 필요하다. DATABASE_URL이 없으면 건너뛴다
if (existsSync("../../.env")) process.loadEnvFile("../../.env");
const url = process.env.DATABASE_URL;
const db = url ? createDb(url) : undefined;
const created = { rooms: [] as string[], players: [] as string[] };

afterAll(async () => {
	if (!db) return;
	const { rooms, players } = created;
	const hands = { hand: { roomId: { in: rooms } } };
	await db.handEvent.deleteMany({ where: hands });
	await db.handPlayer.deleteMany({ where: hands });
	await db.hand.deleteMany({ where: { roomId: { in: rooms } } });
	await db.ledgerEntry.deleteMany({ where: { roomId: { in: rooms } } });
	await db.room.deleteMany({ where: { id: { in: rooms } } });
	await db.playerStats.deleteMany({ where: { playerId: { in: players } } });
	await db.playerToken.deleteMany({ where: { playerId: { in: players } } });
	await db.player.deleteMany({ where: { id: { in: players } } });
	await db.$disconnect();
});

it.skipIf(!db)(
	"핸드 저장·리플레이·마스킹·원장·정산·통계·복구 코드·재시작 복원",
	{ timeout: 60_000 },
	async () => {
		const opts = { db, nextHandDelayMs: 30, runoutStepMs: 0 };
		const { app, url: base, token, roomId } = await setup(opts, settings);
		created.rooms.push(roomId);
		const a = await bot(base, roomId, "host", token);
		const b = await bot(base, roomId, "b");
		created.players.push(a.id, b.id);
		const get = <T>(path: string, t = a.token) =>
			app
				.inject({ url: path, headers: { authorization: `Bearer ${t}` } })
				.then((r) => ({ status: r.statusCode, body: r.json() as T }));

		a.socket.emit("seat:sit", { seatIndex: 0 });
		b.socket.emit("seat:sit", { seatIndex: 1 });
		await until(() => a.state?.seats.length === 2);
		autoPlay(a);
		autoPlay(b);
		a.socket.emit("host:startGame");
		await until(() => a.handEnds >= 3, 30_000);
		a.socket.emit("host:pause", { mode: "afterHand" });
		await until(() => !!a.state?.pausedAt, 30_000);
		await until(() => a.state?.hand?.street === "complete");

		// 핸드가 비동기로 저장되므로 목록에 다 나올 때까지
		let hands: HandSummary[] = [];
		for (let i = 0; hands.length !== a.handEnds; i++) {
			if (i > 100) throw new Error("hands not saved");
			await new Promise((r) => setTimeout(r, 100));
			hands = (await get<HandSummary[]>(`/api/rooms/${roomId}/hands`)).body;
		}

		for (const s of hands) {
			const saved = await db?.hand.findUniqueOrThrow({
				where: { id: s.id },
				include: { events: { orderBy: { seq: "asc" } } },
			});
			const log =
				saved?.events.map((e) => e.payload as unknown as HandEvent) ?? [];
			const final = replay(saved?.config as never, saved?.draws ?? [], log);
			// 원본: 실시간으로 받은 이벤트의 handEnd 스택과 보드
			const live = a.events
				.filter((e) => e.handId === s.id)
				.map((e) => e.event);
			const end = live.find((e) => e.type === "handEnd");
			expect(
				Object.fromEntries(final.players.map((p) => [p.id, p.stack])),
			).toEqual(end?.type === "handEnd" ? end.stacks : null);
			const board = live.flatMap((e) =>
				e.type === "street" && !e.run ? e.cards : [],
			);
			expect(final.board).toEqual(board);

			// b가 조회하면 a의 dealHole은 빠지고, 셔플 난수는 없다
			const { body } = await get<HandDetail>(`/api/hands/${s.id}`, b.token);
			const deals = body.events.filter((e) => e.type === "dealHole");
			expect(deals.map((e) => e.type === "dealHole" && e.playerId)).toEqual([
				b.id,
			]);
			expect(JSON.stringify(body)).not.toContain("draws");
		}
		const outsider = await bot(base, roomId, "c");
		created.players.push(outsider.id);
		expect(
			(await get(`/api/hands/${hands[0]?.id}`, outsider.token)).status,
		).toBe(404);

		const ledger = await get<LedgerResponse>(`/api/rooms/${roomId}/ledger`);
		expect(ledger.body.rows.map((r) => r.buyIn)).toEqual([1000, 1000]);
		expect(ledger.body.rows.reduce((s, r) => s + r.net, 0)).toBe(0);
		const settlement = await get<SettlementResponse>(
			`/api/rooms/${roomId}/settlement`,
		);
		expect(settlement.body.transfers.length).toBeLessThanOrEqual(1);

		const me = await get<MeResponse>("/api/me/stats");
		expect(me.body.stats?.hands).toBe(hands.length);
		expect(me.body.stats?.netChips).toBe(
			ledger.body.rows.find((r) => r.playerId === a.id)?.net,
		);

		// 다른 기기에서 복구 코드로 이어받으면 예전 토큰은 막힌다
		const code = me.body.recoveryCode.replace(/(.{4})/g, "$1-").toLowerCase();
		const rec = await app.inject({
			method: "POST",
			url: "/api/me/recover",
			payload: { code },
		});
		expect(rec.json().playerId).toBe(a.id);
		expect((await get("/api/me/stats")).status).toBe(401);
		expect((await get("/api/me/stats", rec.json().token)).status).toBe(200);

		// PIN 잠금은 DB에 남는다(아래 재시작 뒤 확인). 실제 사용자와 겹치지 않는 닉네임으로
		const nick = `pin-${Date.now() % 1e6}`;
		const asB = (path: string, payload: object) =>
			app.inject({
				method: "POST",
				url: path,
				payload,
				headers: { authorization: `Bearer ${b.token}` },
			});
		await asB("/api/session", { nickname: nick });
		expect((await asB("/api/me/pin", { pin: "4321" })).statusCode).toBe(200);

		// 서버 재시작: 같은 DB로 새로 띄우면 방, 좌석, 스택, 원장이 돌아온다
		const stacks = a.state?.seats.map((s) => [s.playerId, s.seat, s.stack]);
		await app.close();
		const app2 = buildApp(opts);
		await app2.ready();
		const r2 = await app2.inject({
			url: `/api/rooms/${roomId}/ledger`,
			headers: { authorization: `Bearer ${rec.json().token}` },
		});
		expect(r2.json().rows).toEqual(ledger.body.rows);
		const pinLogin = await app2.inject({
			method: "POST",
			url: "/api/me/login",
			payload: { nickname: nick.toUpperCase(), pin: "4321" },
		});
		expect(pinLogin.json().playerId).toBe(b.id);
		// 새 기기 토큰과 예전 기기 토큰 둘 다 된다
		for (const t of [b.token, pinLogin.json().token])
			expect(
				(
					await app2.inject({
						url: "/api/me/stats",
						headers: { authorization: `Bearer ${t}` },
					})
				).json().lockedName,
			).toBe(nick);
		const taken = await app2.inject({
			method: "POST",
			url: "/api/session",
			payload: { nickname: nick },
		});
		expect(taken.statusCode).toBe(409);
		await app2.listen({ port: 0, host: "127.0.0.1" });
		const addr = app2.server.address();
		const port = typeof addr === "object" && addr ? addr.port : 0;
		const back = await bot(
			`http://127.0.0.1:${port}`,
			roomId,
			"host",
			rec.json().token,
		);
		await until(() => !!back.state);
		expect(back.state?.seats.map((s) => [s.playerId, s.seat, s.stack])).toEqual(
			stacks,
		);
		await app2.close();
	},
);

it.skipIf(!db)(
	"폴드로 끝난 핸드에서 카드 보여주기를 하면 기록에도 공개된다",
	{ timeout: 60_000 },
	async () => {
		const {
			app,
			url: base,
			token,
			roomId,
		} = await setup({ db, nextHandDelayMs: 60_000 }, settings);
		created.rooms.push(roomId);
		const a = await bot(base, roomId, "host", token);
		const b = await bot(base, roomId, "b");
		created.players.push(a.id, b.id);
		a.socket.emit("seat:sit", { seatIndex: 0 });
		b.socket.emit("seat:sit", { seatIndex: 1 });
		await until(() => a.state?.seats.length === 2);
		a.socket.emit("host:startGame");
		await until(() => !!a.state?.hand?.toAct);
		const handId = a.state?.hand?.handId ?? "";
		const folder = a.state?.hand?.toAct === a.id ? a : b;
		const other = folder === a ? b : a;
		folder.socket.emit("player:action", { handId, type: "fold" });
		await until(() => a.state?.hand?.street === "complete");
		folder.socket.emit("hand:show", { handId });

		const detail = (t: string) =>
			app
				.inject({
					url: `/api/hands/${handId}`,
					headers: { authorization: `Bearer ${t}` },
				})
				.then((r) => r.json() as HandDetail);
		let events: HandEvent[] = [];
		for (let i = 0; !events.some((e) => e.type === "reveal"); i++) {
			if (i > 100) throw new Error("show not saved");
			await new Promise((r) => setTimeout(r, 100));
			events = (await detail(other.token)).events ?? [];
		}
		const mine = (await detail(folder.token)).events.find(
			(e) => e.type === "dealHole",
		);
		expect(events.filter((e) => e.type === "reveal")).toEqual([
			{
				type: "reveal",
				hands: [
					{
						playerId: folder.id,
						cards: mine?.type === "dealHole" ? mine.cards : [],
					},
				],
			},
		]);
		// 이긴 쪽은 안 보여줬으니 여전히 안 보인다
		expect(events.some((e) => e.type === "dealHole")).toBe(true);
		expect(
			events
				.filter((e) => e.type === "dealHole")
				.every((e) => e.type === "dealHole" && e.playerId === other.id),
		).toBe(true);
	},
);
