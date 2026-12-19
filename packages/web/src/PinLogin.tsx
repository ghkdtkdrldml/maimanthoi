import { useState } from "react";
import { type MeResponse, PinSchema, SessionResponseSchema } from "shared";
import { loadSession, saveSession } from "./store.ts";

/** 잠긴 닉네임의 주인이 PIN으로 이 기기를 연결한다. 성공하면 세션을 저장하고 onDone */
export function PinLogin({
	nickname,
	onDone,
}: {
	nickname: string;
	onDone: () => void;
}) {
	const [pin, setPin] = useState("");
	const [msg, setMsg] = useState<string | null>(null);
	const login = async () => {
		const res = await fetch("/api/me/login", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ nickname, pin }),
		});
		if (res.status === 429)
			return setMsg("여러 번 틀렸습니다. 잠시 뒤 다시 하세요.");
		const r = SessionResponseSchema.safeParse(await res.json());
		if (!res.ok || !r.success) return setMsg("PIN이 맞지 않습니다.");
		saveSession({ token: r.data.token, nickname });
		onDone();
	};
	return (
		<div className="flex flex-col gap-2">
			<p className="text-sm">
				"{nickname}"은 PIN으로 잠긴 닉네임입니다. 내 닉네임이면 PIN을 넣으세요.
			</p>
			<span className="flex gap-2">
				<input
					aria-label="PIN"
					inputMode="numeric"
					autoComplete="off"
					maxLength={6}
					value={pin}
					onChange={(e) => setPin(e.target.value)}
					placeholder="PIN"
					className="min-h-11 flex-1 rounded-lg bg-black/40 px-3 tracking-widest"
				/>
				<button
					type="button"
					disabled={!PinSchema.safeParse(pin).success}
					onClick={login}
					className="min-h-11 rounded-lg bg-brass px-4 font-semibold text-felt-deep disabled:opacity-40"
				>
					들어가기
				</button>
			</span>
			{msg && (
				<p role="alert" className="text-sm text-heart">
					{msg}
				</p>
			)}
		</div>
	);
}

/** 내 기록: 지금 닉네임을 PIN으로 잠그거나 PIN을 바꾼다 */
export function PinLock({
	me,
	onLocked,
}: {
	me: MeResponse;
	onLocked: (lockedName: string) => void;
}) {
	const [pin, setPin] = useState("");
	const [msg, setMsg] = useState<string | null>(null);
	const btn = "min-h-11 rounded-lg border border-ink/30 px-3";
	const lock = async () => {
		const res = await fetch("/api/me/pin", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				authorization: `Bearer ${loadSession().token}`,
			},
			body: JSON.stringify({ pin }),
		});
		if (res.status === 409) return setMsg("다른 사람이 이미 잠근 닉네임입니다");
		if (!res.ok) return setMsg(`잠그지 못했습니다 (${res.status})`);
		const { lockedName } = await res.json();
		onLocked(lockedName);
		setPin("");
		setMsg(`"${lockedName}" 닉네임을 잠갔습니다`);
	};
	return (
		<>
			<label className="flex flex-col gap-1">
				{me.lockedName
					? `"${me.lockedName}" 잠김. PIN 바꾸기`
					: "PIN(숫자 4~6자리)으로 지금 닉네임 잠그기"}
				<span className="flex gap-2">
					<input
						inputMode="numeric"
						autoComplete="off"
						maxLength={6}
						value={pin}
						onChange={(e) => setPin(e.target.value)}
						placeholder="PIN"
						className="min-h-11 flex-1 rounded-lg border border-ink/30 bg-transparent px-2 tracking-widest"
					/>
					<button
						type="button"
						className={btn}
						disabled={!PinSchema.safeParse(pin).success}
						onClick={lock}
					>
						{me.lockedName ? "바꾸기" : "잠그기"}
					</button>
				</span>
				<span className="text-sm text-muted">
					잠그면 다른 사람은 이 닉네임을 못 쓰고, 다른 기기에서는 닉네임과
					PIN으로 들어옵니다.
				</span>
			</label>
			{msg && <p className="text-sm text-brass">{msg}</p>}
		</>
	);
}
