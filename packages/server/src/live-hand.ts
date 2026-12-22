import type { Card, HandEvent, HandState } from "engine";
import type { Runout } from "./runout.ts";

export interface LiveHand {
	id: string;
	state: HandState;
	deadline: number | null;
	/** 쇼다운이나 올인으로 공개된 카드 */
	revealed: Map<string, Card[]>;
	/** 올인 런아웃 단계별 승률 */
	equity: Runout["equity"];
	/** 런잇트와이스 투표 중이면 지금까지의 동의(전원 동의만 남는다) */
	votes: Set<string> | null;
	/** 방에서 몇 번째 핸드인지(1부터) */
	no: number;
	startedAt: number;
	/** 셔플 난수와 전체 이벤트. 리플레이용으로 저장한다 */
	draws: number[];
	log: HandEvent[];
	/** 핸드 시작 때 설정. 끄면 승률을 계산하지도 보내지도 않는다 */
	showEquity: boolean;
}

/** 연속 시간 초과가 이만큼이면 자리비움 */
export const MAX_TIMEOUTS = 3;
