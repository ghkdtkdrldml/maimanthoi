import {
	type Card,
	evaluate,
	getLegalActions,
	rankValue,
	tablePots,
} from "engine";
import type { HandView, RoomState } from "shared";
import type { LiveHand, Room } from "./room.ts";

/** 받는 사람별 스냅샷. 상대 홀카드는 공개된 경우에만 넣는다 */
export function toRoomState(room: Room, you: string): RoomState {
	return {
		seq: room.seq,
		serverTime: Date.now(),
		roomId: room.id,
		you,
		hostId: room.hostId,
		started: room.started,
		hostOnline: !!room.members.get(room.hostId)?.connected,
		pausedAt: room.runner.pausedAt,
		pauseAfterHand: room.runner.pauseAfterHand,
		settings: room.settings,
		seats: [...room.members.values()]
			.filter((m) => m.seat !== null)
			.map((m) => {
				// 핸드 중 일어남·자리비움은 차례 전 폴드 신호라 본인에게만 알린다
				const visible = m.id === you || !room.runner.inLiveHand(m.id);
				return {
					playerId: m.id,
					nickname: m.nickname,
					seat: m.seat as number,
					stack: m.stack,
					connected: m.connected,
					offlineSince: m.offlineSince,
					leaving: m.id === you && m.leaving,
					sittingOut: visible && m.sittingOut,
					rebuyRequested: m.rebuyRequested,
				};
			}),
		spectators: [...room.members.values()]
			.filter((m) => m.seat === null && m.connected)
			.map((m) => ({ playerId: m.id, nickname: m.nickname })),
		hand: room.hand ? toHandView(room, room.hand, you) : null,
	};
}

function toHandView(room: Room, h: LiveHand, you: string): HandView {
	const s = h.state;
	const toAct = s.toAct === null ? null : (s.players[s.toAct]?.id ?? null);
	const legal = toAct === you ? getLegalActions(s, you) : null;
	const mine = s.players.find((p) => p.id === you);
	// 프리플랍은 5장이 안 되므로 포켓 페어만 본다
	const made = !mine
		? null
		: s.board.length >= 3
			? evaluate([...mine.hole, ...s.board]).category
			: rankValue(mine.hole[0] as Card) === rankValue(mine.hole[1] as Card)
				? "pair"
				: "high-card";
	return {
		handId: h.id,
		street: s.street,
		board: [...s.board],
		board2: s.board2 && [...s.board2],
		pot: s.players.reduce((a, p) => a + p.committed, 0),
		pots: tablePots(s.players),
		buttonSeat: s.config.buttonSeat,
		currentBet: s.currentBet,
		players: s.players.map((p) => ({
			playerId: p.id,
			seat: p.seat,
			stack: p.stack,
			bet: p.bet,
			committed: p.committed,
			folded: p.folded,
			allIn: p.allIn,
			hole: p.id === you ? [...p.hole] : (h.revealed.get(p.id) ?? null),
			shown: h.revealed.has(p.id),
		})),
		toAct,
		deadline: h.votes ? null : h.deadline,
		made,
		equity: h.equity,
		rit: h.votes && {
			deadline: h.deadline,
			pending: room.runner.liveIds().filter((id) => !h.votes?.has(id)),
		},
		legal,
	};
}
