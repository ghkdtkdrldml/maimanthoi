import { expect, it } from "vitest";
import { bbPassed } from "./blinds.ts";

it("BB가 비운 좌석을 지나갔을 때만 true", () => {
	// 1번 자리가 BB 차례 직전에 비움: BB가 0에서 2로 건너뜀
	expect(bbPassed([0, 2], 1, 1)).toBe(true);
	// BB를 내고 바로 비움: BB가 2, 3으로 가는 동안 1은 아직 안 지나감
	expect(bbPassed([1, 2, 3], 1, 1)).toBe(false);
	// 시계 방향으로 돌아 넘어감(3 → 0 → 2)
	expect(bbPassed([2, 3, 0], 1, 1)).toBe(false);
	expect(bbPassed([2, 3, 0, 2], 1, 1)).toBe(true);
	// 거른 핸드가 아직 없다
	expect(bbPassed([0, 2], 1, 2)).toBe(false);
	// 첫 핸드부터 거르면 그 전 BB를 모르니 다음 이동부터 센다
	expect(bbPassed([3], 1, 0)).toBe(false);
	expect(bbPassed([3, 5], 4, 0)).toBe(true);
	// 같은 좌석으로 돌아오면 한 바퀴
	expect(bbPassed([2, 2], 7, 1)).toBe(true);
});
