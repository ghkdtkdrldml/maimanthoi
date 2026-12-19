import { expect, it } from "vitest";
import { autoPlay, bot, setup, until } from "./testkit.ts";

it("같은 방에 같은 닉네임(대소문자 무시)으로는 못 들어온다. 본인 재입장은 된다", async () => {
	const { url, token, roomId } = await setup({});
	await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "Kim");
	await expect(bot(url, roomId, "kim")).rejects.toThrow("NICKNAME_TAKEN");
	await expect(bot(url, roomId, "Kim", b.token)).resolves.toBeTruthy();
});

it("호스트가 방을 닫으면 모두 끊기고, 다시 들어올 수 없고, 기록은 남는다", async () => {
	const { app, url, token, roomId } = await setup({ nextHandDelayMs: 0 });
	const a = await bot(url, roomId, "host", token);
	const b = await bot(url, roomId, "b");
	b.socket.emit("host:closeRoom");
	await until(() => b.errors.includes("NOT_HOST"));

	a.socket.emit("seat:sit", { seatIndex: 0 });
	b.socket.emit("seat:sit", { seatIndex: 1 });
	await until(() => a.state?.seats.length === 2);
	autoPlay(a);
	a.socket.emit("host:startGame");
	await until(() => !!a.state?.hand);
	// 핸드 중에 닫는다
	a.socket.emit("host:closeRoom");
	await until(() => b.errors.includes("ROOM_CLOSED") && !b.socket.connected);
	expect(a.socket.connected).toBe(false);

	await expect(bot(url, roomId, "b", b.token)).rejects.toThrow("ROOM_CLOSED");
	expect((await app.inject({ url: `/api/rooms/${roomId}` })).statusCode).toBe(
		404,
	);
	const ledger = await app.inject({
		url: `/api/rooms/${roomId}/ledger`,
		headers: { authorization: `Bearer ${b.token}` },
	});
	// 버린 핸드는 칩을 되돌리므로 둘 다 바이인 그대로
	expect(ledger.json().handInProgress).toBe(false);
	expect(ledger.json().rows.map((r: { net: number }) => r.net)).toEqual([0, 0]);
});
