import type { ClientToServerEvents, ServerToClientEvents } from "shared";
import type { Socket } from "socket.io";

export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export interface Member {
	id: string;
	nickname: string;
	seat: number | null;
	stack: number;
	connected: boolean;
	offlineSince: number | null;
	/** 핸드 중에 일어났거나 강퇴됐다. 차례가 오면 자동 폴드, 핸드가 끝나면 좌석을 비운다 */
	leaving: boolean;
	/** 자리비움. 좌석과 칩은 그대로, 다음 핸드부터 카드를 받지 않는다 */
	sittingOut: boolean;
	/** 연속 시간 초과 횟수 */
	timeouts: number;
	/** 첫 바이인을 받았다. 다시 앉아도 칩을 새로 주지 않는다 */
	boughtIn: boolean;
	/** 다음 핸드에 BB를 낸다(게임 중 처음 앉았거나, 비운 동안 BB가 자리를 지나갔다) */
	owesBB: boolean;
	/** 핸드를 거르기 시작한 좌석과 핸드 번호. 돌아올 때 BB를 낼지 판단한다 */
	away: { seat: number; hand: number } | null;
	lastEmoteAt: number;
	/** 호스트가 준 칩. 다음 핸드 시작 때 스택에 더한다 */
	addOn: number;
	rebuyRequested: boolean;
	lastChatAt: number;
	/** 이 방에서 바운티로 받은 칩 − 낸 칩. 스택에 이미 들어 있다 */
	bounty: number;
	socket?: GameSocket;
}

export function newMember(
	id: string,
	nickname: string,
	socket?: GameSocket,
): Member {
	return {
		id,
		nickname,
		seat: null,
		stack: 0,
		connected: true,
		offlineSince: null,
		leaving: false,
		sittingOut: false,
		timeouts: 0,
		boughtIn: false,
		owesBB: false,
		away: null,
		lastEmoteAt: 0,
		addOn: 0,
		rebuyRequested: false,
		lastChatAt: 0,
		bounty: 0,
		socket,
	};
}
