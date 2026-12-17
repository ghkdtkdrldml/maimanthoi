export interface Transfer {
	from: string;
	to: string;
	amount: number;
}

/** 이보다 많으면 2^n DP 대신 한 그룹 짝짓기만 한다 */
export const MAX_EXACT = 20;

/**
 * 순잔액(합 0)을 가장 적은 송금으로 맞춘다. 합이 0인 그룹을 최대한 많이 나누면 송금은 n − 그룹 수.
 * optimal이 false면 사람이 많아 최소가 아닐 수 있다.
 */
export function settle(balances: Record<string, number>): {
	transfers: Transfer[];
	optimal: boolean;
} {
	const ids = Object.keys(balances).filter((id) => balances[id] !== 0);
	const v = ids.map((id) => balances[id] as number);
	if (v.reduce((a, b) => a + b, 0) !== 0)
		throw new Error("balances must sum to 0");
	const n = ids.length;
	if (n > MAX_EXACT) return { transfers: pair(ids, v), optimal: false };
	const full = (1 << n) - 1;
	const sum = new Int32Array(full + 1);
	const dp = new Int8Array(full + 1);
	for (let mask = 1; mask <= full; mask++) {
		const low = 31 - Math.clz32(mask & -mask);
		sum[mask] = (sum[mask & (mask - 1)] as number) + (v[low] as number);
		let best = 0;
		for (let i = 0; i < n; i++)
			if (mask & (1 << i)) best = Math.max(best, dp[mask ^ (1 << i)] as number);
		dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
	}
	// 최적 경로를 따라 한 명씩 빼면서 합이 0이 되는 지점마다 그룹을 끊는다
	const transfers: Transfer[] = [];
	let group: number[] = [];
	for (let mask = full; mask; ) {
		const zero = sum[mask] === 0 ? 1 : 0;
		let i = 0;
		while (
			!(mask & (1 << i)) ||
			(dp[mask ^ (1 << i)] as number) + zero !== dp[mask]
		)
			i++;
		group.push(i);
		mask ^= 1 << i;
		if (sum[mask] === 0) {
			transfers.push(
				...pair(
					group.map((g) => ids[g] as string),
					group.map((g) => v[g] as number),
				),
			);
			group = [];
		}
	}
	return { transfers, optimal: true };
}

/** 가장 많이 잃은 사람이 가장 많이 딴 사람에게. 한 번에 최소 한 명이 0이 된다 */
function pair(ids: string[], values: number[]): Transfer[] {
	const left = ids.map((id, i) => ({ id, v: values[i] as number }));
	const out: Transfer[] = [];
	for (;;) {
		left.sort((a, b) => a.v - b.v);
		const debtor = left[0];
		const creditor = left.at(-1);
		if (!debtor || !creditor || debtor.v === 0) return out;
		const amount = Math.min(-debtor.v, creditor.v);
		out.push({ from: debtor.id, to: creditor.id, amount });
		debtor.v += amount;
		creditor.v -= amount;
	}
}
