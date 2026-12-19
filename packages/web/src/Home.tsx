import { useState } from "react";
import {
	DEFAULT_SETTINGS,
	NicknameSchema,
	RoomSettingsSchema,
	SessionResponseSchema,
} from "shared";
import { PinLogin } from "./PinLogin.tsx";
import { SettingsFields } from "./SettingsFields.tsx";
import { loadSession, saveSession } from "./store.ts";

async function post(url: string, body: unknown, token?: string) {
	const res = await fetch(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(token ? { authorization: `Bearer ${token}` } : {}),
		},
		body: JSON.stringify(body),
	});
	if (!res.ok) throw new Error(`${res.status}`);
	return res.json();
}

export function Home() {
	const [nickname, setNickname] = useState(loadSession().nickname ?? "");
	const [settings, setSettings] = useState(DEFAULT_SETTINGS);
	const [error, setError] = useState<string | null>(null);
	const [locked, setLocked] = useState<string | null>(null);
	const nick = NicknameSchema.safeParse(nickname);
	const valid = RoomSettingsSchema.safeParse(settings);

	const create = async () => {
		if (!nick.success || !valid.success) return;
		try {
			const session = SessionResponseSchema.parse(
				await post(
					"/api/session",
					{ nickname: nick.data },
					loadSession().token,
				),
			);
			saveSession({ token: session.token, nickname: nick.data });
			const { roomId } = await post(
				"/api/rooms",
				{ settings: valid.data },
				session.token,
			);
			location.href = `/r/${roomId}`;
		} catch (e) {
			// 409: 남이 PIN으로 잠근 닉네임. 내 것이면 PIN으로 들어온다
			if ((e as Error).message === "409") return setLocked(nick.data);
			setError(
				`방을 만들지 못했습니다 (${(e as Error).message}). 다시 시도하세요.`,
			);
		}
	};

	return (
		<main className="mx-auto flex max-w-sm flex-col gap-5 p-6">
			<h1 className="text-3xl font-bold text-brass">may mắn thôi</h1>
			<p className="text-muted">방을 만들고 초대 링크를 친구들에게 보내세요.</p>
			<form
				className="flex flex-col gap-3"
				onSubmit={(e) => {
					e.preventDefault();
					create();
				}}
			>
				<label className="flex flex-col gap-1">
					<span className="text-sm">닉네임</span>
					<input
						value={nickname}
						onChange={(e) => setNickname(e.target.value)}
						maxLength={20}
						className="min-h-11 rounded-lg bg-black/40 px-3"
					/>
				</label>
				<SettingsFields value={settings} onChange={setSettings} />

				{locked && locked === nick.data && (
					<PinLogin
						nickname={locked}
						onDone={() => {
							setLocked(null);
							create();
						}}
					/>
				)}
				{error && <p className="text-sm text-heart">{error}</p>}
				<button
					type="submit"
					disabled={!nick.success || !valid.success}
					className="min-h-11 rounded-lg bg-brass font-semibold text-felt-deep disabled:opacity-40"
				>
					방 만들기
				</button>
			</form>
		</main>
	);
}
