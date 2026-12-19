import type { HandEvent } from "engine";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
	type HandDetail,
	type HandSummary,
	type LedgerResponse,
	type MeResponse,
	PinLoginRequestSchema,
	RecoverRequestSchema,
	SetPinRequestSchema,
	type SettlementResponse,
} from "shared";
import { ledgerRows } from "./ledger.ts";
import type { Room } from "./room.ts";
import type { Sessions } from "./session.ts";
import { settle } from "./settlement.ts";
import type { Store } from "./store.ts";

type Req = FastifyRequest<{ Params: { id: string } }>;

/** 비공개 카드를 뺀다. 상대 홀카드는 reveal·showdown·bounty 이벤트로 공개된 것만 남는다 */
export function maskEvents(events: HandEvent[], viewer: string): HandEvent[] {
	return events.filter((e) => e.type !== "dealHole" || e.playerId === viewer);
}

/** 원장·정산·히스토리·통계·기기 이전 */
export function registerApi(
	app: FastifyInstance,
	rooms: Map<string, Room>,
	sessions: Sessions,
	store: Store | undefined,
): void {
	const auth = async (req: FastifyRequest, reply: FastifyReply) => {
		const s = await sessions.fromHeader(req.headers.authorization);
		if (!s) reply.code(401).send({ code: "UNAUTHORIZED" });
		return s;
	};
	/** 방에 들어온 적 있는 사람만 */
	const member = async (req: Req, reply: FastifyReply) => {
		const s = await auth(req, reply);
		if (!s) return undefined;
		const room = rooms.get(req.params.id);
		if (!room?.members.has(s.playerId)) {
			reply.code(404).send({ code: "ROOM_NOT_FOUND" });
			return undefined;
		}
		return { s, room };
	};

	app.get("/api/rooms/:id/ledger", async (req: Req, reply) => {
		const r = await member(req, reply);
		if (!r) return reply;
		return {
			entries: r.room.ledger,
			rows: ledgerRows(r.room),
			handInProgress: r.room.runner.live,
		} satisfies LedgerResponse;
	});

	app.get("/api/rooms/:id/settlement", async (req: Req, reply) => {
		const r = await member(req, reply);
		if (!r) return reply;
		const rows = ledgerRows(r.room);
		return {
			...settle(Object.fromEntries(rows.map((x) => [x.playerId, x.net]))),
			handInProgress: r.room.runner.live,
		} satisfies SettlementResponse;
	});

	app.get("/api/rooms/:id/hands", async (req: Req, reply) => {
		const r = await member(req, reply);
		if (!r) return reply;
		if (!store) return [];
		const hands = await store.db.hand.findMany({
			where: {
				roomId: r.room.id,
				// 호스트는 전부, 나머지는 참여한 핸드만
				...(r.room.hostId === r.s.playerId
					? {}
					: { players: { some: { playerId: r.s.playerId } } }),
			},
			orderBy: { handNo: "desc" },
			take: 100,
			include: { players: { orderBy: { seat: "asc" } } },
		});
		return hands.map((h) => ({
			id: h.id,
			handNo: h.handNo,
			endedAt: h.endedAt.toISOString(),
			players: h.players.map((p) => ({
				playerId: p.playerId,
				nickname: p.nickname,
				net: p.endStack - p.startStack,
			})),
		})) satisfies HandSummary[];
	});

	app.get("/api/hands/:id", async (req: Req, reply) => {
		const s = await auth(req, reply);
		if (!s) return reply;
		const h = await store?.db.hand.findUnique({
			where: { id: req.params.id },
			include: {
				room: { select: { hostId: true } },
				players: { orderBy: { seat: "asc" } },
				events: { orderBy: { seq: "asc" } },
			},
		});
		const allowed =
			h &&
			(h.room.hostId === s.playerId ||
				h.players.some((p) => p.playerId === s.playerId));
		if (!h || !allowed) return reply.code(404).send({ code: "HAND_NOT_FOUND" });
		return {
			id: h.id,
			roomId: h.roomId,
			handNo: h.handNo,
			config: h.config as unknown as HandDetail["config"],
			players: h.players.map((p) => ({
				playerId: p.playerId,
				nickname: p.nickname,
				seat: p.seat,
			})),
			// draws(셔플 난수)는 덱 전체를 드러내므로 절대 내려주지 않는다
			events: maskEvents(
				h.events.map((e) => e.payload as unknown as HandEvent),
				s.playerId,
			),
		} satisfies HandDetail;
	});

	app.get("/api/me/stats", async (req, reply) => {
		const s = await auth(req, reply);
		if (!s) return reply;
		const stats = store
			? await store.db.playerStats.findUnique({
					where: { playerId: s.playerId },
				})
			: null;
		const { playerId: _, ...rest } = stats ?? { playerId: "", ...EMPTY };
		return {
			playerId: s.playerId,
			recoveryCode: s.recoveryCode,
			lockedName: s.lockedName,
			stats: store ? rest : null,
		} satisfies MeResponse;
	});

	app.post("/api/me/recover", async (req, reply) => {
		const body = RecoverRequestSchema.safeParse(req.body);
		if (!body.success) return reply.code(400).send({ code: "BAD_REQUEST" });
		const r = await sessions.recover(body.data.code);
		if (!r) return reply.code(404).send({ code: "INVALID_CODE" });
		return { token: r.token, playerId: r.session.playerId };
	});

	/** 지금 닉네임을 PIN으로 잠근다(PIN 바꾸기도 같다) */
	app.post("/api/me/pin", async (req, reply) => {
		const s = await auth(req, reply);
		if (!s) return reply;
		const body = SetPinRequestSchema.safeParse(req.body);
		if (!body.success) return reply.code(400).send({ code: "BAD_REQUEST" });
		if (!(await sessions.setPin(s, body.data.pin)))
			return reply.code(409).send({ code: "NICKNAME_LOCKED" });
		return { lockedName: s.lockedName };
	});

	app.post("/api/me/login", async (req, reply) => {
		const body = PinLoginRequestSchema.safeParse(req.body);
		if (!body.success) return reply.code(400).send({ code: "BAD_REQUEST" });
		const r = await sessions.login(body.data.nickname, body.data.pin);
		if (r === "PIN_LOCKED") return reply.code(429).send({ code: r });
		if (r === "WRONG_PIN") return reply.code(401).send({ code: r });
		return { token: r.token, playerId: r.session.playerId };
	});
}

const EMPTY = {
	hands: 0,
	vpipHands: 0,
	pfrHands: 0,
	showdowns: 0,
	showdownWins: 0,
	netChips: 0,
	bountyWon: 0,
	bountyPaid: 0,
};
