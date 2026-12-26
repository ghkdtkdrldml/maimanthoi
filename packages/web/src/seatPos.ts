import { useSyncExternalStore } from "react";

export const SEATS = 9;

/** 휴대폰: 아래 가운데에서 시계 방향으로 왼쪽 3, 위 2, 오른쪽 3. [left%, top%] */
const PHONE = [
	[50, 93],
	[5, 80],
	[5, 51],
	[5, 22],
	[30, 12],
	[70, 12],
	[95, 22],
	[95, 51],
	[95, 80],
] as const;

/** 넓은 화면: 같은 순서로 둥근 직사각형 둘레를 따라 */
const WIDE = [
	[50, 93],
	[14, 88],
	[5, 54],
	[8, 20],
	[24, 8],
	[76, 8],
	[92, 20],
	[95, 54],
	[86, 88],
] as const;

// Tailwind sm 미만
const query = matchMedia("(width < 40rem)");
const subscribe = (cb: () => void) => {
	query.addEventListener("change", cb);
	return () => query.removeEventListener("change", cb);
};
export const usePhone = () =>
	useSyncExternalStore(subscribe, () => query.matches);

/** offset은 아래 가운데에서 시계 방향으로 몇 번째 자리인지(0~8) */
export const seatPos = (offset: number, phone: boolean) =>
	(phone ? PHONE : WIDE)[offset] ?? PHONE[0];

export type Pos = { left: string; top: string };

/** 좌석 이름표(폭 76px) 바로 옆에서 테이블 가운데 쪽으로 펼치는 위치. 테이블 폭을 넘지 않는다 */
export function besideSeat({ left, top }: Pos) {
	const x = Number.parseFloat(left);
	const edge = Math.min(x, 100 - x);
	const gap = `calc(${edge}% + 42px)`;
	return {
		top,
		...(x > 50 ? { right: gap } : { left: gap }),
		maxWidth: `calc(${100 - edge}% - 42px)`,
	};
}
