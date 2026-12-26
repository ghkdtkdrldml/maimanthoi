import type { ChatMessage, EmoteThrown, RoomState } from "shared";
import { create } from "zustand";

interface Store {
	/** 서버 room:state. 올인 런아웃 중에는 보드를 일부 가린 사본(present.ts) */
	room: RoomState | null;
	/** 서버 시각 - 내 시각(ms). deadline 표시 보정용 */
	clockOffset: number;
	connected: boolean;
	error: string | null;
	/** 이번 스트리트에 각자 마지막으로 한 액션 문구 */
	lastActions: Record<string, string>;
	/** 지난 핸드에서 팟을 이긴 사람과 핸드 손익(0 이하일 수 있다). 다음 핸드 시작 때 비운다 */
	winners: Record<string, number>;
	/** 런잇트와이스에서 보드별로 이긴 사람과 받은 칩. 아니면 빈 배열 */
	boardResults: { playerId: string; amount: number; hand?: string }[][];
	/** 쇼다운에서 공개된 패 이름 */
	madeHands: Record<string, string>;
	/** 서버가 보관한 최근 채팅 + 이후 받은 것 */
	chat: ChatMessage[];
	/** 방금 온 채팅(사람마다 마지막 것). 잠깐 말풍선으로 띄우고 지운다 */
	bubbles: ChatMessage[];
	/** 지난 핸드의 7-2 바운티. 다음 핸드 시작 때 비운다 */
	bounty: { playerId: string; total: number } | null;
	/** 날아가는 중인 이모티콘. key로 구분해 약 1초 뒤 지운다 */
	emotes: (EmoteThrown & { key: number })[];
	/** 스트리트가 끝나 팟으로 모이는 칩(좌석별). key가 바뀔 때만 연출을 다시 시작한다 */
	sweep: { key: number; chips: { seat: number; amount: number }[] } | null;
}

export const useStore = create<Store>(() => ({
	room: null,
	clockOffset: 0,
	connected: false,
	error: null,
	lastActions: {},
	winners: {},
	boardResults: [],
	madeHands: {},
	chat: [],
	bubbles: [],
	bounty: null,
	emotes: [],
	sweep: null,
}));

const KEY = "poker.session";

export function loadSession(): { token?: string; nickname?: string } {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "{}");
	} catch {
		return {};
	}
}

export function saveSession(s: { token: string; nickname: string }): void {
	localStorage.setItem(KEY, JSON.stringify(s));
}

/** readAt(서버 ms) 뒤에 남이 보낸 채팅 수 */
export const unreadCount = (chat: ChatMessage[], readAt: number, you: string) =>
	chat.filter((m) => m.time > readAt && m.from !== you).length;
