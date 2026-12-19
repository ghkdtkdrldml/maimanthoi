import type { HandConfig, HandEvent, HandState } from "engine";
import type { RoomSettings } from "shared";
import type { Member } from "./member.ts";

/** 좌석 번호 0..MAX_SEATS-1 */
export const MAX_SEATS = 10;

/**
 * 자리를 비운 동안 BB가 그 좌석을 지나갔는지.
 * bbSeats는 핸드별 BB 좌석, from은 비우고 처음 거른 핸드 번호.
 * BB가 a에서 b로 옮길 때 seat이 (a, b] 사이(시계 방향)면 지나간 것이다.
 */
export function bbPassed(
	bbSeats: number[],
	seat: number,
	from: number,
): boolean {
	let prev = bbSeats[from - 1];
	for (let k = from; k < bbSeats.length; k++) {
		const cur = bbSeats[k] as number;
		if (prev !== undefined) {
			const d = (x: number) => (x - (prev as number) + MAX_SEATS) % MAX_SEATS;
			// 같은 좌석에 다시 오면 한 바퀴 돈 것
			if (d(seat) > 0 && d(seat) <= (d(cur) || MAX_SEATS)) return true;
		}
		prev = cur;
	}
	return false;
}

type Debt = Pick<Member, "owesBB" | "away">;

/** 핸드별 BB 좌석을 기억해 블라인드 회피를 막는다. 버튼 위치도 여기 둔다 */
export class BlindBook {
	bbSeats: number[] = [];
	/** 지난 핸드의 버튼 좌석 */
	button: number | null = null;
	/** 마지막 핸드가 시작되기 전 값. 재시작하면 진행 중 핸드를 버리므로 이걸 저장한다 */
	#pre: { button: number | null; debts: Map<string, Debt> } | null = null;

	/** 핸드를 거른 사람은 좌석과 핸드 번호를 기억하고, 돌아온 사람은 BB가 그 자리를 지나갔으면 BB를 낸다 */
	update(seated: Member[], dealt: Member[]): void {
		this.#pre = {
			button: this.button,
			debts: new Map(
				seated.map((m) => [m.id, { owesBB: m.owesBB, away: m.away }]),
			),
		};
		const hand = this.bbSeats.length;
		for (const m of seated)
			if (!dealt.includes(m)) m.away ??= { seat: m.seat as number, hand };
			else if (m.away) {
				m.owesBB ||= bbPassed(this.bbSeats, m.away.seat, m.away.hand);
				m.away = null;
			}
	}

	/** 저장할 값. live면 진행 중 핸드 시작 전으로 되돌린 값(그 사이 앉은 사람은 지금 값) */
	saved(live: boolean, hands: number) {
		const pre = live ? this.#pre : null;
		return {
			button: pre ? pre.button : this.button,
			bbSeats: this.bbSeats.slice(0, hands),
			debt: (m: Member): Debt =>
				pre?.debts.get(m.id) ?? { owesBB: m.owesBB, away: m.away },
		};
	}

	record(state: HandState, events: HandEvent[]): void {
		// 첫 bb가 진짜 BB. 뒤의 bb는 놓친 블라인드를 낸 사람
		const bb = events.find((e) => e.type === "postBlind" && e.blind === "bb");
		const id = bb?.type === "postBlind" ? bb.playerId : "";
		this.bbSeats.push(state.players.find((p) => p.id === id)?.seat ?? -1);
	}
}

export function handConfig(
	settings: RoomSettings,
	buttonSeat: number,
): HandConfig {
	const { smallBlind, bigBlind, runItTwice, bountyEnabled, bountyAmount } =
		settings;
	return {
		smallBlind,
		bigBlind,
		buttonSeat,
		runItTwice,
		bounty: bountyEnabled ? bountyAmount * bigBlind : 0,
	};
}
