import { loadSession } from "./store.ts";

/** 내 토큰으로 GET. 실패하면 상태 코드를 담아 던진다 */
export async function getJson<T>(path: string): Promise<T> {
	const { token } = loadSession();
	const res = await fetch(path, {
		headers: token ? { authorization: `Bearer ${token}` } : {},
	});
	if (!res.ok) throw new Error(`${res.status}`);
	return res.json();
}
