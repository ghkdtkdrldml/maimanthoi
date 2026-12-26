import { randomUUID } from "node:crypto";
import { CHAT_HISTORY, EMOTE_INTERVAL_MS, type EmoteId } from "shared";
import type { Member, Room } from "./room.ts";
import { RoomError } from "./room-error.ts";

const CHAT_INTERVAL_MS = 1000;

export function sendChat(room: Room, playerId: string, text: string): void {
	const m = room.member(playerId);
	if (!room.settings.chatEnabled) throw new RoomError("CHAT_DISABLED");
	const now = Date.now();
	if (now - m.lastChatAt < CHAT_INTERVAL_MS)
		throw new RoomError("RATE_LIMITED");
	m.lastChatAt = now;
	postChat(room, m, text);
}

/** 제한 없이 m의 이름으로 채팅에 남긴다(서버가 알릴 때도 쓴다) */
export function postChat(room: Room, m: Member, text: string): void {
	const msg = {
		id: randomUUID(),
		from: m.id,
		nickname: m.nickname,
		text,
		time: Date.now(),
	};
	room.chat.push(msg);
	if (room.chat.length > CHAT_HISTORY) room.chat.shift();
	for (const o of room.members.values()) o.socket?.emit("chat:message", msg);
}

/** 착석한 다른 사람에게. 상태는 바꾸지 않고 중계만 한다 */
export function emote(
	room: Room,
	playerId: string,
	to: string,
	emoteId: EmoteId,
): void {
	const m = room.member(playerId);
	if (!room.settings.emotesEnabled) throw new RoomError("EMOTES_DISABLED");
	if (to === playerId || room.members.get(to)?.seat == null)
		throw new RoomError("BAD_REQUEST");
	const now = Date.now();
	if (now - m.lastEmoteAt < EMOTE_INTERVAL_MS)
		throw new RoomError("RATE_LIMITED");
	m.lastEmoteAt = now;
	for (const o of room.members.values())
		o.socket?.emit("emote:thrown", { from: playerId, to, emoteId });
}
