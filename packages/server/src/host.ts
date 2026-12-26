import {
	AddChipsSchema,
	PauseSchema,
	RebuyDecisionSchema,
	TargetSchema,
	UpdateSettingsSchema,
} from "shared";
import { cashOut } from "./ledger.ts";
import type { GameSocket, Room } from "./room.ts";
import { RoomError } from "./room-error.ts";
import { postChat } from "./social.ts";

/** 입장한 소켓에서만 fn을 부르고, 실패는 error 이벤트로 돌려준다(app.ts) */
export type Handle = (fn: (r: Room, me: string) => void) => void;

export function parse<T>(
	schema: { safeParse(v: unknown): { success: boolean; data?: T } },
	v: unknown,
): T {
	const r = schema.safeParse(v);
	if (!r.success) throw new RoomError("BAD_REQUEST");
	return r.data as T;
}

export function onHostEvents(socket: GameSocket, handle: Handle): void {
	socket.on("host:startGame", () => handle((r, me) => r.start(me)));
	socket.on("host:updateSettings", (p) =>
		handle((r, me) => r.updateSettings(me, parse(UpdateSettingsSchema, p))),
	);
	socket.on("host:addChips", (p) =>
		handle((r, me) => {
			const { playerId, amount } = parse(AddChipsSchema, p);
			r.addChips(me, playerId, amount);
		}),
	);
	socket.on("host:rebuyDecision", (p) =>
		handle((r, me) => {
			const { playerId, approve } = parse(RebuyDecisionSchema, p);
			r.rebuyDecision(me, playerId, approve);
		}),
	);
	socket.on("host:kick", (p) =>
		handle((r, me) => kick(r, me, parse(TargetSchema, p).playerId)),
	);
	socket.on("host:pause", (p) =>
		handle((r, me) => r.pause(me, parse(PauseSchema, p).mode)),
	);
	socket.on("host:resume", () => handle((r, me) => r.resume(me)));
	socket.on("host:closeRoom", () => handle((r, me) => closeRoom(r, me)));
	socket.on("host:claim", () => handle((r, me) => claimHost(r, me)));
	socket.on("host:transfer", (p) =>
		handle((r, me) => transferHost(r, me, parse(TargetSchema, p).playerId)),
	);
}

export function kick(room: Room, hostId: string, playerId: string): void {
	room.assertHost(hostId);
	if (playerId === hostId) throw new RoomError("BAD_REQUEST");
	const m = room.member(playerId);
	room.banned.add(playerId);
	// 폴드했어도 핸드 끝에 스택이 덮어써지므로 캐시아웃은 그때 한다
	if (room.runner.inHand(playerId)) m.leaving = true;
	else {
		m.seat = null;
		cashOut(room, m);
	}
	m.socket?.emit("error", { code: "KICKED", message: "KICKED" });
	m.socket?.disconnect(true);
	Object.assign(m, {
		socket: undefined,
		connected: false,
		offlineSince: Date.now(),
		rebuyRequested: false,
	});
	room.runner.retime(playerId);
	room.broadcast([]);
}

/** 진행 중 핸드는 버린다(칩은 핸드 시작 전으로, 재시작과 같다) */
export function closeRoom(room: Room, hostId: string): void {
	room.assertHost(hostId);
	room.closed = true;
	room.close();
	room.runner.hand = null;
	room.opts.store?.closeRoom(room);
	for (const m of room.members.values()) {
		m.socket?.emit("error", { code: "ROOM_CLOSED", message: "ROOM_CLOSED" });
		m.socket?.disconnect(true);
		Object.assign(m, { socket: undefined, connected: false });
	}
}

/** 방에 들어온 적 있고 강퇴되지 않은 사람에게. 오프라인이어도 된다 */
export function transferHost(room: Room, hostId: string, to: string): void {
	room.assertHost(hostId);
	room.member(to);
	if (to === hostId || room.banned.has(to)) throw new RoomError("BAD_REQUEST");
	setHost(room, to);
}

/** 호스트가 오래 끊겨 있으면 앉은 사람이 이어받는다. 원래 호스트가 돌아와도 자동으로 돌려주지 않는다 */
function claimHost(room: Room, playerId: string): void {
	const m = room.member(playerId);
	if (m.seat === null) throw new RoomError("NOT_SEATED");
	if (room.hostClaimAt === null || Date.now() < room.hostClaimAt)
		throw new RoomError("HOST_PRESENT");
	setHost(room, playerId);
	postChat(room, m, "호스트를 이어받았습니다");
}

function setHost(room: Room, to: string): void {
	room.hostId = to;
	room.opts.store?.saveRoom(room);
	room.broadcast([]);
}
