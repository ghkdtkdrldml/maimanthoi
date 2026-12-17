/** 고정 창 카운터. key마다 windowMs 안에 max번까지 true */
export function rateLimiter(max: number, windowMs: number) {
	const hits = new Map<string, { n: number; reset: number }>();
	return (key: string, now = Date.now()): boolean => {
		const h = hits.get(key);
		if (h && now < h.reset) return ++h.n <= max;
		// 만료된 키가 쌓이지 않게 가끔 비운다
		if (hits.size > 10_000)
			for (const [k, v] of hits) if (now >= v.reset) hits.delete(k);
		hits.set(key, { n: 1, reset: now + windowMs });
		return true;
	};
}
