import { expect, test } from "vitest";
import { unreadCount } from "./store.ts";

test("읽은 뒤에 남이 보낸 채팅만 센다", () => {
	const m = (from: string, time: number) => ({
		id: `${from}${time}`,
		from,
		nickname: from,
		text: "",
		time,
	});
	const chat = [m("b", 1), m("b", 2), m("me", 3), m("c", 4)];
	expect(unreadCount(chat, 1, "me")).toBe(2);
	expect(unreadCount(chat, 4, "me")).toBe(0);
});
