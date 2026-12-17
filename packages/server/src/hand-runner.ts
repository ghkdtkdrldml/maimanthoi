import { randomUUID } from "node:crypto";
import {
	type Action,
	applyAction,
	createHand,
	getLegalActions,
	type HandEvent,
	recordRng,
	runOut,
} from "engine";
import { RIT_VOTE_MS } from "shared";
import { BlindBook, handConfig } from "./blinds.ts";
import { cashOut } from "./ledger.ts";
import { type LiveHand, MAX_TIMEOUTS } from "./live-hand.ts";
import type { Member } from "./member.ts";
import type { Room } from "./room.ts";
import { RoomError } from "./room-error.ts";
import { runout, stage } from "./runout.ts";

/** 핸드 시작·진행·타이머·일시정지. 멤버와 설정은 Room 것을 그대로 읽고 쓴다 */
export class HandRunner {
	hand: LiveHand | null = null;
	handsPlayed = 0;
	pausedAt: number | null = null;
	pauseAfterHand = false;
	#room: Room;
	#lastButton: number | null = null;
	#blinds = new BlindBook();
	#turnTimer?: NodeJS.Timeout;
	#nextTimer?: NodeJS.Timeout;
	/** 즉시 정지할 때 남은 차례 시간 */
	#remainingMs: number | undefined;

	constructor(room: Room) {
		this.#room = room;
	}

	get live(): boolean {
		return !!this.hand && this.hand.state.street !== "complete";
	}

	toActId(): string | null {
		const s = this.hand?.state;
		return s && s.toAct !== null ? (s.players[s.toAct]?.id ?? null) : null;
	}

	/** 진행 중 핸드에 카드를 받았다(폴드 포함). 핸드 끝에 스택이 덮어써진다 */
	inHand(playerId: string): boolean {
		return (
			this.live && !!this.hand?.state.players.some((p) => p.id === playerId)
		);
	}

	/** 진행 중 핸드에서 아직 폴드하지 않은 사람. 런잇트와이스 투표자이기도 하다 */
	liveIds(): string[] {
		const players = this.live ? (this.hand?.state.players ?? []) : [];
		return players.filter((p) => !p.folded).map((p) => p.id);
	}

	inLiveHand(playerId: string): boolean {
		return this.liveIds().includes(playerId);
	}

	act(playerId: string, handId: string, action: Action): void {
		const h = this.hand;
		if (!h || h.id !== handId || !this.live) throw new RoomError("STALE_HAND");
		if (this.pausedAt !== null) throw new RoomError("PAUSED");
		if (this.toActId() !== playerId) throw new RoomError("NOT_YOUR_TURN");
		const m = this.#room.members.get(playerId);
		if (m) m.timeouts = 0;
		this.#apply(playerId, action);
	}

	/** 반대 한 명이면 바로 한 번, 전원 동의면 두 번 돌린다 */
	vote(playerId: string, handId: string, agree: boolean): void {
		const h = this.hand;
		if (!h || h.id !== handId || !h.votes) throw new RoomError("STALE_HAND");
		if (this.pausedAt !== null) throw new RoomError("PAUSED");
		const voters = this.liveIds();
		if (!voters.includes(playerId)) throw new RoomError("NOT_IN_HAND");
		h.votes.add(playerId);
		if (!agree) this.#runOut(1);
		else if (voters.every((id) => h.votes?.has(id))) this.#runOut(2);
		else this.#room.broadcast([]);
	}

	#runOut(times: 1 | 2): void {
		const h = this.hand as LiveHand;
		h.votes = null;
		const r = runOut(h.state, times);
		h.state = r.state;
		this.#afterEvents(r.events);
	}

	/** 끝난 핸드의 내 카드를 공개한다. 다음 핸드가 시작되면 handId가 달라 거부된다 */
	show(playerId: string, handId: string): void {
		const h = this.hand;
		if (!h || h.id !== handId) throw new RoomError("STALE_HAND");
		if (this.live) throw new RoomError("HAND_NOT_OVER");
		const p = h.state.players.find((x) => x.id === playerId);
		if (!p) throw new RoomError("NOT_IN_HAND");
		if (h.revealed.has(playerId)) return;
		h.revealed.set(playerId, [...p.hole]);
		this.#room.broadcast([]);
	}

	/** 일어남·자리비움·강퇴로 차례나 투표가 자동 처리돼야 하면 타이머를 다시 건다 */
	retime(playerId: string): void {
		const voting = !!this.hand?.votes && this.inLiveHand(playerId);
		if (voting || (this.live && this.toActId() === playerId))
			this.#startTurnTimer();
	}

	pause(mode: "now" | "afterHand"): void {
		if (this.pausedAt !== null) return;
		if (mode === "afterHand" && this.live) {
			this.pauseAfterHand = true;
			return;
		}
		this.pauseAfterHand = false;
		this.pausedAt = Date.now();
		clearTimeout(this.#nextTimer);
		this.#nextTimer = undefined;
		const h = this.hand;
		if (this.live && h?.deadline != null) {
			clearTimeout(this.#turnTimer);
			this.#remainingMs = Math.max(0, h.deadline - Date.now());
			h.deadline = null;
		}
	}

	resume(): void {
		this.pauseAfterHand = false;
		if (this.pausedAt === null) return;
		this.pausedAt = null;
		if (this.live) this.#startTurnTimer(this.#remainingMs);
		else this.schedule();
		this.#remainingMs = undefined;
	}

	/** 조건이 안 되면 false. 아무것도 바꾸지 않는다 */
	startHand(): boolean {
		const room = this.#room;
		if (!room.started || this.pausedAt !== null || this.live) return false;
		for (const m of room.members.values()) {
			m.stack += m.addOn;
			m.addOn = 0;
		}
		const seated = [...room.members.values()]
			.filter((m) => m.seat !== null)
			.sort((a, b) => (a.seat as number) - (b.seat as number));
		const dealt = seated.filter(
			(m) => m.stack > 0 && !m.leaving && !m.sittingOut,
		);
		if (dealt.length < 2) return false;
		this.#blinds.update(seated, dealt);
		const rec = recordRng(room.opts.rng);
		const last = this.#lastButton ?? -1;
		const button = (dealt.find((m) => (m.seat as number) > last) ??
			dealt[0]) as Member;
		this.#lastButton = button.seat;
		const { state, events } = createHand(
			handConfig(room.settings, button.seat as number),
			dealt.map((m) => ({
				playerId: m.id,
				seat: m.seat as number,
				stack: m.stack,
				postBB: m.owesBB,
			})),
			rec.rng,
		);
		for (const m of dealt) m.owesBB = false;
		this.#blinds.record(state, events);
		this.handsPlayed++;
		this.hand = {
			id: randomUUID(),
			state,
			deadline: null,
			revealed: new Map(),
			equity: null,
			votes: null,
			no: this.handsPlayed,
			startedAt: Date.now(),
			draws: rec.draws,
			log: [],
		};
		this.#afterEvents(events);
		return true;
	}

	schedule(extraMs = 0): void {
		if (this.#nextTimer || !this.#room.started || this.pausedAt !== null)
			return;
		const ms =
			this.#room.opts.nextHandDelayMs ??
			this.#room.settings.nextHandSeconds * 1000;
		this.#nextTimer = setTimeout(() => {
			this.#nextTimer = undefined;
			this.startHand();
		}, ms + extraMs);
	}

	close(): void {
		clearTimeout(this.#turnTimer);
		clearTimeout(this.#nextTimer);
	}

	#apply(playerId: string, action: Action): void {
		const h = this.hand as LiveHand;
		let result: ReturnType<typeof applyAction>;
		try {
			result = applyAction(h.state, playerId, action);
		} catch (e) {
			throw new RoomError("ILLEGAL_ACTION", (e as Error).message);
		}
		h.state = result.state;
		this.#afterEvents(result.events);
	}

	#afterEvents(events: HandEvent[]): void {
		const room = this.#room;
		const h = this.hand as LiveHand;
		h.log.push(...events);
		for (const e of events) {
			if (e.type === "reveal" || e.type === "showdown")
				for (const { playerId, cards } of e.hands)
					h.revealed.set(playerId, cards);
			// 바운티는 폴드 승리여도 근거로 카드를 공개한다
			if (e.type === "bounty") h.revealed.set(e.playerId, e.cards);
		}
		if (h.state.street === "complete") {
			clearTimeout(this.#turnTimer);
			h.deadline = null;
			for (const p of h.state.players) {
				const m = room.members.get(p.id);
				if (m) m.stack = p.stack;
			}
			for (const m of room.members.values())
				if (m.leaving) {
					m.away ??= { seat: m.seat as number, hand: this.handsPlayed };
					Object.assign(m, { leaving: false, seat: null });
					if (room.banned.has(m.id)) cashOut(room, m);
				}
			room.opts.store?.saveHand(room, h);
			// 클라이언트가 런아웃을 3-1-1로 천천히 보여주는 만큼 다음 핸드를 늦춘다
			const r = runout(events, h.state, room.opts.rng);
			h.equity = r.equity;
			if (this.pauseAfterHand) this.pause("now");
			else this.schedule(r.steps * room.opts.runoutStepMs);
		} else {
			if (h.state.runoutPending && !h.votes) {
				h.votes = new Set();
				// 투표하는 동안 지금 보드의 승률을 보여준다
				h.equity = [stage(h.state, 1, h.state.board, room.opts.rng)];
			}
			this.#startTurnTimer();
		}
		room.broadcast(events);
	}

	/** 자리를 떠서 스스로 행동할 수 없다 */
	#gone(id: string): boolean {
		const m = this.#room.members.get(id);
		return !m || m.leaving || m.sittingOut;
	}

	/** 차례 타이머. 런잇트와이스 투표 중이면 투표 마감(무응답은 반대) */
	#startTurnTimer(ms?: number): void {
		const h = this.hand as LiveHand;
		clearTimeout(this.#turnTimer);
		if (h.votes) {
			// 자리를 뜬 사람은 투표할 수 없으니 바로 한 번만 돌린다
			const away = this.liveIds().some((id) => this.#gone(id));
			const full = this.#room.opts.ritVoteMs ?? RIT_VOTE_MS;
			this.#arm(away ? 0 : (ms ?? full), () => this.#runOut(1));
			return;
		}
		const id = this.toActId() as string;
		const m = this.#room.members.get(id);
		const auto = this.#gone(id);
		const full =
			this.#room.opts.turnMs ?? this.#room.settings.turnSeconds * 1000;
		this.#arm(auto ? 0 : (ms ?? full), () => {
			if (m && !auto && ++m.timeouts >= MAX_TIMEOUTS) m.sittingOut = true;
			const check = getLegalActions(h.state, id).actions.includes("check");
			this.#apply(id, { type: check ? "check" : "fold" });
		});
	}

	#arm(wait: number, fire: () => void): void {
		const h = this.hand as LiveHand;
		if (this.pausedAt !== null) {
			this.#remainingMs = wait;
			h.deadline = null;
			return;
		}
		h.deadline = Date.now() + wait;
		this.#turnTimer = setTimeout(fire, wait);
	}
}
