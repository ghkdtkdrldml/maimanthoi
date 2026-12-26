import { expect, test } from "vitest";
import { potRaiseTo } from "./ActionBar.tsx";

test("팟 비율 레이즈는 콜한 뒤의 팟 기준이고 범위를 넘지 않는다", () => {
	// 팟 100, 내 베팅 10, 콜 20 → 콜하면 팟 120, 총액 30
	const p = { pot: 100, bet: 10, call: 20, min: 50, max: 140 };
	expect(potRaiseTo(50, p)).toBe(90);
	expect(potRaiseTo(20, p)).toBe(54);
	expect(potRaiseTo(30, { ...p, pot: 101 })).toBe(66); // 정수로 반올림
	expect(potRaiseTo(20, { ...p, min: 60 })).toBe(60);
	expect(potRaiseTo(100, p)).toBe(140);
});
