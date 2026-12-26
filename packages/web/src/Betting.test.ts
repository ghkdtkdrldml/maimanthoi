import { expect, test } from "vitest";
import { autoAction, currentPre } from "./Betting.tsx";

const legal = (...actions: ("fold" | "check" | "call" | "allIn")[]) => ({
	actions,
	callAmount: 0,
	minRaiseTo: 0,
	maxRaiseTo: 0,
});

test("앞에 베팅이 없으면 고른 것이 유지되고 내 차례에 체크한다", () => {
	for (const type of ["check", "checkFold"] as const) {
		const pre = currentPre({ type, bet: 0 }, 0, 0);
		expect(pre).toBe(type);
		expect(autoAction(pre, legal("fold", "check"))).toBe("check");
	}
	// BB는 베팅 총액이 있어도 낼 것이 없다
	expect(currentPre({ type: "check", bet: 20 }, 20, 20)).toBe("check");
});

test("베팅이 생기면 체크/폴드는 폴드, 체크는 풀린다", () => {
	expect(currentPre({ type: "checkFold", bet: 0 }, 50, 0)).toBe("fold");
	expect(currentPre({ type: "check", bet: 0 }, 50, 0)).toBeNull();
	expect(autoAction("fold", legal("fold", "call"))).toBe("fold");
	expect(autoAction(null, legal("fold", "call"))).toBeNull();
});

test("콜은 레이즈가 나오면 풀리고, 폴드는 유지된다", () => {
	expect(currentPre({ type: "call", bet: 50 }, 50, 0)).toBe("call");
	expect(currentPre({ type: "call", bet: 50 }, 120, 0)).toBeNull();
	expect(currentPre({ type: "fold", bet: 50 }, 120, 0)).toBe("fold");
	expect(autoAction("call", legal("fold", "call"))).toBe("call");
	// 스택이 콜 금액 이하
	expect(autoAction("call", legal("fold", "allIn"))).toBe("allIn");
});
