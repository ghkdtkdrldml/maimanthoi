import type { Action, HandEvent, Rng } from "engine";
import {
	type ChatMessage,
	type LedgerEntry,
	type RoomSettings,
	RoomSettingsSchema,
	type UpdateSettingsPayload,
} from "shared";
import { MAX_SEATS } from "./blinds.ts";
import { HandRunner } from "./hand-runner.ts";
import { record } from "./ledger.ts";
import type { LiveHand } from "./live-hand.ts";
import { type GameSocket, type Member, newMember } from "./member.ts";
import { RoomError } from "./room-error.ts";
import type { Store } from "./store.ts";
import { toRoomState } from "./view.ts";

export type { LiveHand } from "./live-hand.ts";
export type { GameSocket, Member } from "./member.ts";
export { RoomError } from "./room-error.ts";
export interface RoomOptions {
	rng: Rng;
	/** 테스트용. 없으면 settings.nextHandSeconds */
	nextHandDelayMs?: number;
	/** 테스트용. 없으면 settings.turnSeconds */
	turnMs?: number;
	/** 올인 런아웃 때 클라이언트가 스트리트마다 쉬는 시간. 다음 핸드를 그만큼 늦춘다 */
	runoutStepMs: number;
	/** 테스트용. 없으면 RIT_VOTE_MS */
	ritVoteMs?: number;
	/** 테스트용. 없으면 HOST_CLAIM_MS */
	hostClaimMs?: number;
	/** DB 저장. 없으면 메모리에만 */
	store?: Store;
}

export { MAX_SEATS } from "./blinds.ts";

/** 호스트가 이만큼 끊겨 있으면 앉은 사람이 이어받을 수 있다 */
const HOST_CLAIM_MS = 2 * 60_000;

export class Room {
	id: string;
	hostId: string;
	settings: RoomSettings;
	started = false;
	/** 호스트가 닫았다. 기록 조회만 되고 입장은 안 된다. 유휴 방 정리 때 메모리에서 지운다 */
	closed = false;
	seq = 0;
	members = new Map<string, Member>();
	banned = new Set<string>();
	chat: ChatMessage[] = [];
	ledger: LedgerEntry[] = [];
	/** 호스트가 한 번도 안 들어온 방의 이어받기 기준 */
	readonly #createdAt = Date.now();
	readonly opts: RoomOptions;
	readonly runner = new HandRunner(this);

	constructor(
		id: string,
		hostId: string,
		settings: RoomSettings,
		opts: RoomOptions,
	) {
		this.id = id;
		this.hostId = hostId;
		this.settings = settings;
		this.opts = opts;
	}

	get hand(): LiveHand | null {
		return this.runner.hand;
	}

	/** 호스트가 접속 중이면 null */
	get hostClaimAt(): number | null {
		const host = this.members.get(this.hostId);
		if (host?.connected) return null;
		return (
			(host?.offlineSince ?? this.#createdAt) +
			(this.opts.hostClaimMs ?? HOST_CLAIM_MS)
		);
	}

	join(playerId: string, nickname: string, socket: GameSocket): void {
		if (this.banned.has(playerId)) throw new RoomError("KICKED");
		const m = this.members.get(playerId);
		if (m) {
			// 같은 토큰으로 다시 들어오면 기존 연결은 끊는다
			if (m.socket && m.socket !== socket) {
				m.socket.emit("error", { code: "REPLACED", message: "REPLACED" });
				m.socket.disconnect(true);
			}
			Object.assign(m, {
				nickname,
				socket,
				connected: true,
				offlineSince: null,
			});
		} else {
			this.members.set(playerId, newMember(playerId, nickname, socket));
		}
		socket.emit("chat:history", this.chat);
		this.broadcast([]);
	}

	disconnect(playerId: string, socket: GameSocket): void {
		const m = this.members.get(playerId);
		if (!m || m.socket !== socket) return;
		Object.assign(m, {
			socket: undefined,
			connected: false,
			offlineSince: Date.now(),
		});
		this.broadcast([]);
	}

	sit(playerId: string, seat: number): void {
		const m = this.member(playerId);
		if (m.seat !== null) throw new RoomError("ALREADY_SEATED");
		if (seat >= MAX_SEATS) throw new RoomError("INVALID_SEAT");
		const seated = [...this.members.values()].filter((o) => o.seat !== null);
		if (seated.some((o) => o.seat === seat)) throw new RoomError("SEAT_TAKEN");
		if (seated.length >= this.settings.maxPlayers)
			throw new RoomError("TABLE_FULL");
		m.seat = seat;
		// 첫 착석만 바이인. 칩은 멤버에 남으니 일어났다 앉아도 새로 생기지 않는다
		if (!m.boughtIn) {
			Object.assign(m, { boughtIn: true, stack: this.settings.buyIn });
			record(this, m.id, "BUY_IN", m.stack);
		}
		// 게임 중 처음 앉으면 BB를 내고 들어온다. 다시 앉으면 BB가 비운 자리를 지나갔을 때만(BlindBook)
		if (!m.away) m.owesBB = this.runner.handsPlayed > 0;
		this.runner.schedule();
		this.broadcast([]);
	}

	stand(playerId: string): void {
		const m = this.member(playerId);
		if (m.seat === null) throw new RoomError("NOT_SEATED");
		if (this.runner.inLiveHand(m.id)) {
			m.leaving = true;
			this.runner.retime(m.id);
		} else {
			m.away ??= { seat: m.seat, hand: this.runner.handsPlayed };
			m.seat = null;
		}
		this.broadcast([]);
	}

	setSittingOut(playerId: string, out: boolean): void {
		const m = this.member(playerId);
		if (m.seat === null) throw new RoomError("NOT_SEATED");
		Object.assign(m, { sittingOut: out, timeouts: 0 });
		if (out) this.runner.retime(m.id);
		else this.runner.schedule();
		this.broadcast([]);
	}

	/** auto면 바로 바이인 금액을 주고, approval이면 호스트에게 요청한다 */
	rebuy(playerId: string, cancel = false): void {
		const m = this.member(playerId);
		if (cancel) m.rebuyRequested = false;
		else {
			this.#assertBusted(m);
			if (this.settings.rebuyMode === "auto") this.#grantBuyIn(m);
			else m.rebuyRequested = true;
		}
		this.broadcast([]);
	}

	rebuyDecision(hostId: string, playerId: string, approve: boolean): void {
		this.assertHost(hostId);
		const m = this.member(playerId);
		if (!m.rebuyRequested) throw new RoomError("NO_REBUY_REQUEST");
		m.rebuyRequested = false;
		if (approve) {
			this.#assertBusted(m);
			this.#grantBuyIn(m);
		} else
			m.socket?.emit("error", {
				code: "REBUY_DENIED",
				message: "REBUY_DENIED",
			});
		this.broadcast([]);
	}

	addChips(hostId: string, playerId: string, amount: number): void {
		this.assertHost(hostId);
		this.member(playerId).addOn += amount;
		record(this, playerId, "ADD_ON", amount);
		this.runner.schedule();
		this.broadcast([]);
	}

	pause(hostId: string, mode: "now" | "afterHand"): void {
		this.assertHost(hostId);
		this.runner.pause(mode);
		this.broadcast([]);
	}

	resume(hostId: string): void {
		this.assertHost(hostId);
		this.runner.resume();
		this.broadcast([]);
	}

	start(playerId: string): void {
		this.assertHost(playerId);
		// 자동 시작을 끄면 핸드 사이마다 호스트가 다시 누른다
		if (this.runner.live || (this.started && this.settings.autoStartHands))
			throw new RoomError("ALREADY_STARTED");
		this.started = true;
		if (!this.runner.startHand()) this.broadcast([]);
	}

	act(playerId: string, handId: string, action: Action): void {
		this.runner.act(playerId, handId, action);
	}

	/** 공개한 카드는 핸드 기록에도 reveal 이벤트로 덧붙인다 */
	show(playerId: string, handId: string): void {
		const before = this.hand?.revealed.has(playerId);
		this.runner.show(playerId, handId);
		const cards = this.hand?.revealed.get(playerId);
		if (!before && cards)
			this.opts.store?.show(this.id, handId, {
				type: "reveal",
				hands: [{ playerId, cards }],
			});
	}

	/** 블라인드·바이인은 핸드를 만들 때, 시간은 타이머를 걸 때 읽으므로 자연히 다음부터 적용된다 */
	updateSettings(playerId: string, patch: UpdateSettingsPayload): void {
		this.assertHost(playerId);
		const next = RoomSettingsSchema.safeParse({ ...this.settings, ...patch });
		if (!next.success) throw new RoomError("BAD_REQUEST");
		this.settings = next.data;
		this.opts.store?.saveRoom(this);
		// 자동 시작을 다시 켰을 때 멈춰 있던 방을 이어간다
		this.runner.schedule();
		this.broadcast([]);
	}

	close(): void {
		this.runner.close();
	}

	broadcast(events: HandEvent[]): void {
		this.seq++;
		const handId = this.hand?.id ?? "";
		for (const m of this.members.values()) {
			if (!m.socket) continue;
			for (const event of events)
				if (event.type !== "dealHole" || event.playerId === m.id)
					m.socket.emit("hand:event", { handId, event });
			m.socket.emit("room:state", toRoomState(this, m.id));
		}
	}

	member(playerId: string): Member {
		const m = this.members.get(playerId);
		if (!m) throw new RoomError("NOT_IN_ROOM");
		return m;
	}

	assertHost(playerId: string): void {
		if (playerId !== this.hostId) throw new RoomError("NOT_HOST");
	}

	/** 칩이 0이고 진행 중 핸드에 없을 때만(올인 중이면 핸드 끝에 스택이 덮어써진다) */
	#assertBusted(m: Member): void {
		if (m.seat === null) throw new RoomError("NOT_SEATED");
		if (m.stack + m.addOn > 0 || this.runner.inHand(m.id))
			throw new RoomError("NOT_BUSTED");
	}

	#grantBuyIn(m: Member): void {
		m.stack = this.settings.buyIn;
		record(this, m.id, "ADD_ON", m.stack);
		this.runner.schedule();
	}
}
