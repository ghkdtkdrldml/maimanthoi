import type { HandEvent } from "engine";

/** 아무도 맞추지 않아 돌려받는 칩. 가장 많이 낸 사람이 둘째로 많이 낸 사람(폴드 포함)보다 더 낸 만큼 */
export function refundOf(
	committed: Map<string, number>,
): { playerId: string; amount: number } | null {
	const [top, next] = [...committed].sort((a, b) => b[1] - a[1]);
	const amount = top ? top[1] - (next?.[1] ?? 0) : 0;
	return top && amount > 0 ? { playerId: top[0], amount } : null;
}

/** 보드별로 이겨서 받은 칩(돌려받은 칩 제외). 런잇트와이스가 아니면 첫 칸만 찬다 */
export function boardWins(
	events: HandEvent[],
	committed: Map<string, number>,
): Map<string, number>[] {
	const first = new Map<string, number>();
	const second = new Map<string, number>();
	for (const e of events)
		if (e.type === "potAwarded")
			for (const w of e.winners) {
				const m = e.run === 2 ? second : first;
				m.set(w.playerId, (m.get(w.playerId) ?? 0) + w.amount);
			}
	const refund = refundOf(committed);
	if (refund) {
		// 돌려받는 층은 둘로 나누지 않아 첫 보드 쪽에 들어 있다
		const left = (first.get(refund.playerId) ?? 0) - refund.amount;
		if (left > 0) first.set(refund.playerId, left);
		else first.delete(refund.playerId);
	}
	return [first, second];
}

/** 부호를 붙인 손익 */
export const signed = (n: number) =>
	n === 0 ? "±0" : `${n > 0 ? "+" : ""}${n.toLocaleString()}`;
