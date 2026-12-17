import type { Card } from "./card.ts";
import type { HandCategory } from "./evaluate.ts";

export type Street = "preflop" | "flop" | "turn" | "river" | "complete";
export type ActionType = "fold" | "check" | "call" | "bet" | "raise" | "allIn";
/** bet/raise의 amount는 이번 스트리트에 낼 총액("~까지") */
export type Action =
	| { type: "fold" | "check" | "call" | "allIn" }
	| { type: "bet" | "raise"; amount: number };

export interface HandConfig {
	smallBlind: number;
	bigBlind: number;
	buttonSeat: number;
	/** 켜면 올인으로 베팅이 끝났을 때 runOut(1|2)을 기다린다(동의 투표는 서버 몫) */
	runItTwice?: boolean;
	/** 7-2 바운티 칩. 0이나 없으면 꺼짐 */
	bounty?: number;
}
export interface SeatInput {
	playerId: string;
	seat: number;
	stack: number;
	/** 블라인드를 놓치고 들어온다. SB·BB 자리가 아니면 BB를 라이브로 낸다 */
	postBB?: boolean;
}
export interface PlayerState {
	id: string;
	seat: number;
	stack: number;
	/** 이번 스트리트에 낸 칩 */
	bet: number;
	/** 이번 핸드에 낸 칩 합계 */
	committed: number;
	folded: boolean;
	allIn: boolean;
	/** 이번 스트리트에 마지막으로 행동한 뒤의 currentBet. 아직 행동 안 했으면 null(블라인드는 행동 아님) */
	actedAt: number | null;
	hole: Card[];
}
/** 홀카드와 덱을 포함하므로 서버 밖으로 그대로 보내면 안 된다 */
export interface HandState {
	config: HandConfig;
	street: Street;
	/** 좌석 순서 */
	players: PlayerState[];
	board: Card[];
	/** 런잇트와이스 두 번째 보드(공개돼 있던 앞부분 포함). 아니면 null */
	board2: Card[] | null;
	deck: Card[];
	/** players 인덱스 */
	button: number;
	toAct: number | null;
	currentBet: number;
	minRaise: number;
	/** 이번 스트리트에 마지막으로 벳·레이즈한 players 인덱스. 쇼다운 공개 순서에 쓴다 */
	lastAggressor: number | null;
	/** 베팅이 끝나고 남은 보드를 몇 번 돌릴지(runOut) 기다린다 */
	runoutPending: boolean;
}
export interface LegalActions {
	actions: ActionType[];
	callAmount: number;
	minRaiseTo: number;
	maxRaiseTo: number;
}
/** dealHole은 비공개 이벤트다. 서버가 본인에게만 보낸다. run은 런잇트와이스의 두 번째 보드일 때만 2 */
export type HandEvent =
	| { type: "handStart"; buttonSeat: number; players: SeatInput[] }
	| { type: "postBlind"; playerId: string; blind: "sb" | "bb"; amount: number }
	| { type: "dealHole"; playerId: string; cards: Card[] }
	| {
			type: "action";
			playerId: string;
			action: ActionType;
			to: number;
			allIn: boolean;
	  }
	| { type: "street"; street: Street; cards: Card[]; run?: 2 }
	| { type: "reveal"; hands: { playerId: string; cards: Card[] }[] }
	| {
			type: "showdown";
			/** 공개한 패만. 이길 수 없는 패는 먹(mucked)하고 카드는 보내지 않는다 */
			hands: { playerId: string; cards: Card[]; category: HandCategory }[];
			mucked: string[];
			run?: 2;
	  }
	| {
			type: "potAwarded";
			amount: number;
			winners: { playerId: string; amount: number }[];
			run?: 2;
	  }
	/** 7-2 바운티. 폴드 승리여도 우승자 카드를 공개한다 */
	| {
			type: "bounty";
			playerId: string;
			cards: Card[];
			paid: { playerId: string; amount: number }[];
	  }
	| { type: "handEnd"; stacks: Record<string, number> };
