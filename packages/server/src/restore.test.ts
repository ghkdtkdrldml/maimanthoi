import { seededRng } from "engine";
import { RoomSettingsSchema, RoomSnapshotSchema } from "shared";
import { expect, it } from "vitest";
import { restore, toSnapshot } from "./ledger.ts";
import { newMember } from "./member.ts";
import { Room } from "./room.ts";

const settings = RoomSettingsSchema.parse({
	smallBlind: 1,
	bigBlind: 2,
	buyIn: 100,
	turnSeconds: 30,
});

function room(): Room {
	return new Room("r", "p0", settings, { rng: seededRng(1), runoutStepMs: 0 });
}

/** 저장(JSON 왕복)했다 새 방으로 되살린다 */
function reload(from: Room): Room {
	const snapshot = RoomSnapshotSchema.parse(
		JSON.parse(JSON.stringify(toSnapshot(from))),
	);
	const r = room();
	restore(r, { ...from, snapshot });
	r.runner.close();
	return r;
}

/** 같은 난수로 다음 핸드를 시작한 상태 */
function next(r: Room) {
	r.opts.rng = seededRng(7);
	expect(r.runner.startHand()).toBe(true);
	const s = r.runner.hand?.state;
	r.runner.hand = null; // 핸드를 끝낸 셈 친다
	return s;
}

it("재시작해도 다음 핸드의 버튼과 BB 빚이 같다(핸드 사이·핸드 중 저장 모두)", () => {
	const a = room();
	a.started = true;
	for (const [i, seat] of [0, 2, 4, 6].entries())
		a.members.set(`p${i}`, {
			...newMember(`p${i}`, `n${i}`),
			seat,
			stack: 100,
		});
	const away = a.members.get("p2");
	if (away) away.sittingOut = true;
	// p2가 자리를 비운 동안 BB가 그 자리를 지나간다
	for (let i = 0; i < 5; i++) next(a);
	if (away) away.sittingOut = false;

	const saved = toSnapshot(a);
	const between = reload(a);
	const want = next(a);
	expect(want?.players.find((p) => p.id === "p2")?.committed).toBe(2);
	expect(next(between)).toEqual(want);

	// 핸드 중 저장: 진행 중 핸드를 버리고 같은 핸드를 다시 시작한다
	const b = room();
	restore(b, { ...a, snapshot: saved });
	b.runner.close();
	b.opts.rng = seededRng(7);
	b.runner.startHand();
	const mid = reload(b);
	expect(next(mid)).toEqual(want);
});
