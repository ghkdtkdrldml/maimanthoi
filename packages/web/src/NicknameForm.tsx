import { useState } from "react";
import { NicknameSchema } from "shared";
import { PinLogin } from "./PinLogin.tsx";

export function NicknameForm({
	onSubmit,
	notice,
	locked,
}: {
	onSubmit: (n: string) => void;
	notice?: string;
	/** PIN으로 잠긴 닉네임. 주인이면 PIN으로 들어온다 */
	locked?: string;
}) {
	const [value, setValue] = useState("");
	const parsed = NicknameSchema.safeParse(value);
	return (
		<form
			className="mx-auto flex max-w-sm flex-col gap-3 p-6"
			onSubmit={(e) => {
				e.preventDefault();
				if (parsed.success) onSubmit(parsed.data);
			}}
		>
			<label htmlFor="nick" className="text-lg font-semibold">
				테이블에서 쓸 닉네임
			</label>
			{notice && (
				<p role="alert" className="text-sm text-heart">
					{notice}
				</p>
			)}
			<input
				id="nick"
				value={value}
				onChange={(e) => setValue(e.target.value)}
				maxLength={20}
				className="min-h-11 rounded-lg bg-black/40 px-3"
			/>
			<button
				type="submit"
				disabled={!parsed.success}
				className="min-h-11 rounded-lg bg-brass font-semibold text-felt-deep disabled:opacity-40"
			>
				입장
			</button>
			{locked && <PinLogin nickname={locked} onDone={() => onSubmit(locked)} />}
		</form>
	);
}
