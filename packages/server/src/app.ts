import { randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import {
	AddChipsSchema,
	ChatSendSchema,
	type ClientToServerEvents,
	CreateRoomRequestSchema,
	DEFAULT_SETTINGS,
	EmoteThrowSchema,
	JoinSchema,
	PauseSchema,
	PlayerActionSchema,
	RebuyDecisionSchema,
	RebuySchema,
	RitVoteSchema,
	RUNOUT_STEP_MS,
	type ServerToClientEvents,
	SessionRequestSchema,
	ShowCardsSchema,
	SitSchema,
	TargetSchema,
	UpdateSettingsSchema,
} from "shared";
import { Server } from "socket.io";
import { registerApi } from "./api.ts";
import type { Db } from "./db.ts";
import { restore } from "./ledger.ts";
import { rateLimiter } from "./rate-limit.ts";
import { type GameSocket, Room, RoomError, type RoomOptions } from "./room.ts";
import { Sessions } from "./session.ts";
import { emote, sendChat } from "./social.ts";
import { Store } from "./store.ts";

const MIN = 60_000;
/** 접속한 사람이 없는 방을 메모리에서 치우는 시간. 기록은 DB에 남는다 */
const IDLE_ROOM_MS = 6 * 60 * MIN;

export interface AppOptions {
	nextHandDelayMs?: number;
	turnMs?: number;
	runoutStepMs?: number;
	ritVoteMs?: number;
	logger?: boolean;
	/** 앞단 프록시 홉 수(Railway는 1). X-Forwarded-For로 IP 레이트 리밋 키를 정한다 */
	trustProxy?: number;
	/** 없으면 저장하지 않는다(테스트). 방과 세션은 메모리에만 */
	db?: Db;
}

export function buildApp(opts: AppOptions = {}) {
	const app = Fastify({
		logger: opts.logger ?? false,
		trustProxy: (_addr: string, hop: number) => hop < (opts.trustProxy ?? 0),
	});
	// 끊김을 20초 안에 알아채되 백그라운드 탭을 끊김으로 오판하지 않을 만큼
	const io = new Server<ClientToServerEvents, ServerToClientEvents>(
		app.server,
		{ pingInterval: 10_000, pingTimeout: 10_000 },
	);
	const sessions = new Sessions(opts.db);
	const store = opts.db && new Store(opts.db, (e) => app.log.error(e));
	const rooms = new Map<string, Room>();
	const roomOpts: RoomOptions = {
		rng: { int: (max) => randomInt(max) },
		nextHandDelayMs: opts.nextHandDelayMs,
		turnMs: opts.turnMs,
		ritVoteMs: opts.ritVoteMs,
		runoutStepMs: opts.runoutStepMs ?? RUNOUT_STEP_MS,
		store,
	};
	// 접속자 없는 방 정리. 처음 비어 보인 때부터 IDLE_ROOM_MS가 지나면 닫는다
	const idleSince = new Map<string, number>();
	const sweep = setInterval(() => {
		const now = Date.now();
		for (const [id, r] of rooms) {
			if ([...r.members.values()].some((m) => m.connected)) {
				idleSince.delete(id);
			} else if (now - (idleSince.get(id) ?? now) >= IDLE_ROOM_MS) {
				r.close();
				rooms.delete(id);
				idleSince.delete(id);
			} else if (!idleSince.has(id)) idleSince.set(id, now);
		}
	}, 10 * MIN);
	sweep.unref();

	// IP별 HTTP 생성 요청 제한. 복구 코드 추측도 막는다
	const httpLimits: Record<string, (key: string) => boolean> = {
		"/api/session": rateLimiter(30, 60 * MIN),
		"/api/rooms": rateLimiter(20, 60 * MIN),
		"/api/me/recover": rateLimiter(10, 10 * MIN),
		"/api/me/login": rateLimiter(20, 10 * MIN),
	};
	app.addHook("onRequest", async (req, reply) => {
		const allow =
			req.method === "POST" && httpLimits[req.routeOptions.url ?? ""];
		if (allow && !allow(req.ip))
			return reply.code(429).send({ code: "RATE_LIMITED" });
	});
	// 소켓당 모든 이벤트 합계. 넘치면 버리고 경고한다(채팅·이모티콘은 social.ts에 따로)
	// 테스트 봇이 초당 30번 넘게 보내므로 사람이 닿지 않을 만큼 넉넉히. 무한 루프·도배만 막는다
	const allowEvent = rateLimiter(100, 1000);

	app.addHook("onReady", async () => {
		for (const saved of (await store?.loadRooms()) ?? []) {
			const room = new Room(saved.id, saved.hostId, saved.settings, roomOpts);
			restore(room, saved);
			rooms.set(room.id, room);
		}
	});
	// preClose: HTTP 서버가 열린 웹소켓을 기다리며 멈추지 않도록 먼저 끊는다
	app.addHook("preClose", async () => {
		clearInterval(sweep);
		for (const r of rooms.values()) r.close();
		await io.close();
		await store?.flush();
	});

	app.get("/healthz", async () => ({ ok: true }));

	// 빌드된 웹이 있으면 같이 서빙. /r/:id 같은 화면 경로는 index.html로 돌린다
	const webDist = join(import.meta.dirname, "../../web/dist");
	if (existsSync(webDist)) {
		app.register(fastifyStatic, { root: webDist });
		app.setNotFoundHandler((req, reply) =>
			req.method === "GET" && !req.url.startsWith("/api/")
				? reply.sendFile("index.html")
				: reply.code(404).send({ code: "NOT_FOUND" }),
		);
	}

	app.post("/api/session", async (req, reply) => {
		const body = SessionRequestSchema.safeParse(req.body);
		if (!body.success) return reply.code(400).send({ code: "BAD_REQUEST" });
		const existing = await sessions.fromHeader(req.headers.authorization);
		if (await sessions.lockedByOther(body.data.nickname, existing?.playerId))
			return reply.code(409).send({ code: "NICKNAME_LOCKED" });
		if (existing) {
			await sessions.rename(existing, body.data.nickname);
			const token = req.headers.authorization?.slice(7) as string;
			return { token, playerId: existing.playerId };
		}
		const { token, session } = await sessions.create(body.data.nickname);
		return { token, playerId: session.playerId };
	});

	app.post("/api/rooms", async (req, reply) => {
		const session = await sessions.fromHeader(req.headers.authorization);
		if (!session) return reply.code(401).send({ code: "UNAUTHORIZED" });
		const body = CreateRoomRequestSchema.safeParse(req.body ?? {});
		if (!body.success) return reply.code(400).send({ code: "BAD_REQUEST" });
		const id = randomBytes(6).toString("base64url");
		const settings = body.data.settings ?? DEFAULT_SETTINGS;
		const room = new Room(id, session.playerId, settings, roomOpts);
		await store?.createRoom(room);
		rooms.set(id, room);
		return { roomId: id };
	});

	app.get<{ Params: { id: string } }>("/api/rooms/:id", async (req, reply) => {
		const room = rooms.get(req.params.id);
		if (!room || room.closed)
			return reply.code(404).send({ code: "ROOM_NOT_FOUND" });
		return {
			id: room.id,
			players: [...room.members.values()].filter((m) => m.seat !== null).length,
			smallBlind: room.settings.smallBlind,
			bigBlind: room.settings.bigBlind,
		};
	});

	registerApi(app, rooms, sessions, store);

	io.on("connection", (socket: GameSocket) => {
		socket.use((_packet, next) => {
			if (allowEvent(socket.id)) return next();
			socket.emit("error", {
				code: "RATE_LIMITED",
				message: "too many events",
			});
		});
		let room: Room | undefined;
		let playerId = "";
		/** 입장한 소켓만, 검증 실패와 규칙 위반은 error 이벤트로 돌려준다 */
		const handle = (fn: (r: Room) => void) => {
			try {
				if (!room) throw new RoomError("NOT_JOINED");
				fn(room);
			} catch (e) {
				const err = e instanceof RoomError ? e : new RoomError("INTERNAL");
				socket.emit("error", { code: err.code, message: err.message });
			}
		};
		const parse = <T>(
			schema: { safeParse(v: unknown): { success: boolean; data?: T } },
			v: unknown,
		): T => {
			const r = schema.safeParse(v);
			if (!r.success) throw new RoomError("BAD_REQUEST");
			return r.data as T;
		};

		socket.on("room:join", async (payload, ack) => {
			const reply = typeof ack === "function" ? ack : () => {};
			const p = JoinSchema.safeParse(payload);
			if (!p.success) return reply({ ok: false, code: "BAD_REQUEST" });
			if (room) return reply({ ok: false, code: "ALREADY_JOINED" });
			const target = rooms.get(p.data.roomId);
			if (!target) return reply({ ok: false, code: "ROOM_NOT_FOUND" });
			let token = p.data.token ?? "";
			let session = await sessions.get(token);
			if (await sessions.lockedByOther(p.data.nickname, session?.playerId))
				return reply({ ok: false, code: "NICKNAME_LOCKED" });
			if (!session)
				({ token, session } = await sessions.create(p.data.nickname));
			// 기다리는 동안 같은 소켓으로 두 번 들어오는 것을 막는다. 아래 검사부터 join까지는 기다리지 않는다
			if (room) return reply({ ok: false, code: "ALREADY_JOINED" });
			if (target.closed) return reply({ ok: false, code: "ROOM_CLOSED" });
			if (target.banned.has(session.playerId))
				return reply({ ok: false, code: "KICKED" });
			// 다른 사람이 같은 닉네임(대소문자 무시)을 쓰면 거부
			const nick = p.data.nickname.toLowerCase();
			for (const m of target.members.values())
				if (m.id !== session.playerId && m.nickname.toLowerCase() === nick)
					return reply({ ok: false, code: "NICKNAME_TAKEN" });
			room = target;
			playerId = session.playerId;
			reply({ ok: true, playerId, token });
			target.join(playerId, p.data.nickname, socket);
			await sessions.rename(session, p.data.nickname);
		});
		socket.on("seat:sit", (p) =>
			handle((r) => r.sit(playerId, parse(SitSchema, p).seatIndex)),
		);
		socket.on("seat:stand", () => handle((r) => r.stand(playerId)));
		socket.on("host:startGame", () => handle((r) => r.start(playerId)));
		socket.on("host:updateSettings", (p) =>
			handle((r) => r.updateSettings(playerId, parse(UpdateSettingsSchema, p))),
		);
		socket.on("hand:show", (p) =>
			handle((r) => r.show(playerId, parse(ShowCardsSchema, p).handId)),
		);
		socket.on("player:action", (p) =>
			handle((r) => {
				const { handId, ...action } = parse(PlayerActionSchema, p);
				r.act(playerId, handId, action);
			}),
		);
		socket.on("seat:sitout", () =>
			handle((r) => r.setSittingOut(playerId, true)),
		);
		socket.on("seat:sitin", () =>
			handle((r) => r.setSittingOut(playerId, false)),
		);
		socket.on("player:rebuy", (p) =>
			handle((r) => r.rebuy(playerId, parse(RebuySchema, p ?? {}).cancel)),
		);
		socket.on("chat:send", (p) =>
			handle((r) => sendChat(r, playerId, parse(ChatSendSchema, p).text)),
		);
		socket.on("host:addChips", (p) =>
			handle((r) => {
				const { playerId: target, amount } = parse(AddChipsSchema, p);
				r.addChips(playerId, target, amount);
			}),
		);
		socket.on("host:rebuyDecision", (p) =>
			handle((r) => {
				const { playerId: target, approve } = parse(RebuyDecisionSchema, p);
				r.rebuyDecision(playerId, target, approve);
			}),
		);
		socket.on("host:kick", (p) =>
			handle((r) => r.kick(playerId, parse(TargetSchema, p).playerId)),
		);
		socket.on("host:pause", (p) =>
			handle((r) => r.pause(playerId, parse(PauseSchema, p).mode)),
		);
		socket.on("host:resume", () => handle((r) => r.resume(playerId)));
		socket.on("host:closeRoom", () => handle((r) => r.closeByHost(playerId)));
		socket.on("player:ritVote", (p) =>
			handle((r) => {
				const { handId, agree } = parse(RitVoteSchema, p);
				r.runner.vote(playerId, handId, agree);
			}),
		);
		socket.on("emote:throw", (p) =>
			handle((r) => {
				const { targetPlayerId, emoteId } = parse(EmoteThrowSchema, p);
				emote(r, playerId, targetPlayerId, emoteId);
			}),
		);
		socket.on("disconnect", () => room?.disconnect(playerId, socket));
	});

	return app;
}
