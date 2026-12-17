import type { AddressInfo } from "node:net";
import {
	type ChatMessage,
	type ClientToServerEvents,
	type HandEventPayload,
	type RoomState,
	RoomStateSchema,
	type ServerToClientEvents,
} from "shared";
import { io, type Socket } from "socket.io-client";
import { afterEach } from "vitest";
import { type AppOptions, buildApp } from "./app.ts";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
export const settings = {
	smallBlind: 1,
	bigBlind: 2,
	buyIn: 1000,
	turnSeconds: 30,
};
export const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});

export async function setup(opts: AppOptions, roomSettings: object = settings) {
	const app = buildApp(opts);
	await app.listen({ port: 0, host: "127.0.0.1" });
	cleanup.push(() => app.close());
	const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
	const session = await app.inject({
		method: "POST",
		url: "/api/session",
		payload: { nickname: "host" },
	});
	const { token } = session.json();
	const created = await app.inject({
		method: "POST",
		url: "/api/rooms",
		headers: { authorization: `Bearer ${token}` },
		payload: { settings: roomSettings },
	});
	return {
		app,
		url,
		token: token as string,
		roomId: created.json().roomId as string,
	};
}

export interface Bot {
	token: string;
	events: HandEventPayload[];
	chat: ChatMessage[];
	socket: Client;
	id: string;
	state?: RoomState;
	errors: string[];
	handEnds: number;
	leaks: string[];
}

export async function bot(
	url: string,
	roomId: string,
	nickname: string,
	token?: string,
): Promise<Bot> {
	const socket: Client = io(url, { transports: ["websocket"], forceNew: true });
	cleanup.push(() => {
		socket.disconnect();
	});
	const b: Bot = {
		socket,
		id: "",
		token: "",
		errors: [],
		handEnds: 0,
		leaks: [],
		events: [],
		chat: [],
	};
	socket.on("chat:history", (m) => b.chat.push(...m));
	socket.on("chat:message", (m) => b.chat.push(m));
	const revealedHands = new Set<string>();
	socket.on("error", (e) => b.errors.push(e.code));
	socket.on("hand:event", (p: HandEventPayload) => {
		const { handId, event } = p;
		b.events.push(p);
		if (event.type === "dealHole" && event.playerId !== b.id)
			b.leaks.push(`dealHole ${event.playerId}`);
		if (event.type === "reveal" || event.type === "showdown")
			revealedHands.add(handId);
		if (event.type === "handEnd") b.handEnds++;
	});
	socket.on("room:state", (raw) => {
		const s = RoomStateSchema.parse(raw);
		if (b.state && s.seq <= b.state.seq) throw new Error("seq not increasing");
		b.state = s;
		for (const p of s.hand?.players ?? [])
			if (
				p.playerId !== b.id &&
				p.hole &&
				!revealedHands.has(s.hand?.handId ?? "")
			)
				b.leaks.push(`hole ${p.playerId} on ${s.hand?.street}`);
	});
	const ack = await socket.emitWithAck("room:join", {
		roomId,
		nickname,
		token,
	});
	if (!ack.ok) throw new Error(ack.code);
	b.id = ack.playerId;
	b.token = ack.token;
	return b;
}

export function until(cond: () => boolean, ms = 10_000): Promise<void> {
	const end = Date.now() + ms;
	return new Promise((resolve, reject) => {
		const tick = () => {
			if (cond()) resolve();
			else if (Date.now() > end) reject(new Error("timeout"));
			else setTimeout(tick, 5);
		};
		tick();
	});
}

/** 차례가 오면 체크 > 콜 순으로, 가끔 레이즈나 폴드 */
export function autoPlay(b: Bot) {
	let n = 0;
	let lastSeq = -1;
	b.socket.on("room:state", () => {
		const h = b.state?.hand;
		if (!h?.legal || h.toAct !== b.id || b.state?.seq === lastSeq) return;
		lastSeq = b.state?.seq ?? -1;
		const { actions, minRaiseTo } = h.legal;
		n++;
		const raise = actions.find((a) => a === "bet" || a === "raise");
		if (raise && n % 5 === 0)
			b.socket.emit("player:action", {
				handId: h.handId,
				type: raise,
				amount: minRaiseTo,
			});
		else if (actions.includes("check"))
			b.socket.emit("player:action", { handId: h.handId, type: "check" });
		else if (n % 7 === 0 || !actions.includes("call"))
			b.socket.emit("player:action", { handId: h.handId, type: "fold" });
		else b.socket.emit("player:action", { handId: h.handId, type: "call" });
	});
}
