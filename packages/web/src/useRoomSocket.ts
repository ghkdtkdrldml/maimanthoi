import type { HandEvent } from "engine";
import { useEffect, useRef } from "react";
import {
	CHAT_HISTORY,
	type ClientToServerEvents,
	type EmoteId,
	type PlayerActionPayload,
	type RoomSettings,
	type ServerToClientEvents,
} from "shared";
import { io, type Socket } from "socket.io-client";
import { EMOTE_FLIGHT_MS } from "./emotes.ts";
import { present } from "./present.ts";
import { loadSession, saveSession, useStore } from "./store.ts";

/** 채팅 말풍선이 떠 있는 시간 */
const CHAT_BUBBLE_MS = 5000;

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** 방 하나에 대한 소켓 연결. nickname이 정해지면 접속하고 끊기면 토큰으로 다시 입장한다 */
export function useRoomSocket(roomId: string, nickname: string | null) {
	const ref = useRef<GameSocket | null>(null);

	useEffect(() => {
		if (!nickname) return;
		const socket: GameSocket = io({ transports: ["websocket"] });
		ref.current = socket;
		const set = useStore.setState;
		// 서버는 한 번에 hand:event들을 보내고 마지막에 room:state를 보낸다
		let pending: HandEvent[] = [];

		socket.on("connect", () => {
			set({ connected: true });
			const { token } = loadSession();
			socket.emit("room:join", { roomId, nickname, token }, (ack) => {
				if (ack.ok) saveSession({ token: ack.token, nickname });
				else set({ error: ack.code });
			});
		});
		socket.on("disconnect", () => set({ connected: false }));
		socket.on("hand:event", (e) => pending.push(e.event));
		socket.on("room:state", (room) => {
			const events = pending;
			pending = [];
			present(room, events);
		});
		socket.on("error", (e) => set({ error: e.code }));
		socket.on("chat:history", (chat) => set({ chat }));
		socket.on("chat:message", (m) => {
			set((s) => ({
				chat: [...s.chat, m].slice(-CHAT_HISTORY),
				bubbles: [...s.bubbles.filter((b) => b.from !== m.from), m],
			}));
			setTimeout(
				() => set((s) => ({ bubbles: s.bubbles.filter((b) => b !== m) })),
				CHAT_BUBBLE_MS,
			);
		});
		let emoteKey = 0;
		socket.on("emote:thrown", (e) => {
			const key = ++emoteKey;
			set((s) => ({ emotes: [...s.emotes, { ...e, key }] }));
			setTimeout(
				() => set((s) => ({ emotes: s.emotes.filter((x) => x.key !== key) })),
				EMOTE_FLIGHT_MS,
			);
		});

		return () => {
			socket.disconnect();
			ref.current = null;
		};
	}, [roomId, nickname]);

	return {
		sit: (seatIndex: number) => ref.current?.emit("seat:sit", { seatIndex }),
		stand: () => ref.current?.emit("seat:stand"),
		start: () => ref.current?.emit("host:startGame"),
		updateSettings: (s: RoomSettings) =>
			ref.current?.emit("host:updateSettings", s),
		show: (handId: string) => ref.current?.emit("hand:show", { handId }),
		act: (p: PlayerActionPayload) => ref.current?.emit("player:action", p),
		sitOut: (out: boolean) =>
			ref.current?.emit(out ? "seat:sitout" : "seat:sitin"),
		rebuy: (cancel = false) => ref.current?.emit("player:rebuy", { cancel }),
		chat: (text: string) => ref.current?.emit("chat:send", { text }),
		addChips: (playerId: string, amount: number) =>
			ref.current?.emit("host:addChips", { playerId, amount }),
		rebuyDecision: (playerId: string, approve: boolean) =>
			ref.current?.emit("host:rebuyDecision", { playerId, approve }),
		kick: (playerId: string) => ref.current?.emit("host:kick", { playerId }),
		transferHost: (playerId: string) =>
			ref.current?.emit("host:transfer", { playerId }),
		claimHost: () => ref.current?.emit("host:claim"),
		pause: (mode: "now" | "afterHand") =>
			ref.current?.emit("host:pause", { mode }),
		resume: () => ref.current?.emit("host:resume"),
		closeRoom: () => ref.current?.emit("host:closeRoom"),
		ritVote: (handId: string, agree: boolean) =>
			ref.current?.emit("player:ritVote", { handId, agree }),
		emote: (targetPlayerId: string, emoteId: EmoteId) =>
			ref.current?.emit("emote:throw", { targetPlayerId, emoteId }),
	};
}

/** 화면이 쓰는 소켓 액션 */
export type RoomActions = ReturnType<typeof useRoomSocket>;
