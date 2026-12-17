import { type ReactNode, useEffect, useRef } from "react";
import { Card } from "./Card.tsx";
import {
	BACKS,
	CSS_SKIN,
	FRONTS,
	TABLES,
	type TableName,
	useCardSkin,
} from "./cardSkins.ts";

/** 내 화면의 카드 앞면·뒷면과 테이블 색 고르기. 누르면 바로 바뀌고 브라우저에 저장된다 */
export function CardSkinDialog({ onClose }: { onClose: () => void }) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => ref.current?.showModal(), []);
	const skin = useCardSkin();

	const options = (
		label: string,
		names: string[],
		selected: string,
		pick: (name: string) => void,
		preview: (name: string) => ReactNode,
	) => (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-2 font-semibold">{label}</legend>
			<div className="flex flex-wrap gap-2">
				{[...names, CSS_SKIN].map((name) => (
					<button
						key={name}
						type="button"
						aria-pressed={name === selected}
						onClick={() => pick(name)}
						className={`flex min-h-11 flex-col items-center gap-1 rounded-lg border-2 p-2 text-xs ${name === selected ? "border-brass text-brass" : "border-transparent"}`}
					>
						{preview(name)}
						{name === CSS_SKIN ? "기본" : name}
					</button>
				))}
			</div>
		</fieldset>
	);

	const front = (name: string) => (
		<Card card="As" skin={{ front: name, back: CSS_SKIN }} />
	);
	const back = (name: string) => (
		<Card card={null} skin={{ front: CSS_SKIN, back: name }} />
	);

	return (
		<dialog
			ref={ref}
			onClose={onClose}
			className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-brass/40 bg-felt-deep p-0 text-ink backdrop:bg-black/60 animate-banner"
		>
			<div className="flex flex-col gap-4 p-5">
				<h2 className="text-lg font-bold">꾸미기</h2>
				{options(
					"앞면",
					Object.keys(FRONTS),
					skin.front,
					(front) => useCardSkin.setState({ front }),
					front,
				)}
				{options(
					"뒷면",
					Object.keys(BACKS),
					skin.back,
					(back) => useCardSkin.setState({ back }),
					back,
				)}
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-2 font-semibold">테이블</legend>
					<div className="flex flex-wrap gap-2">
						{(Object.keys(TABLES) as TableName[]).map((name) => (
							<button
								key={name}
								type="button"
								aria-pressed={name === skin.table}
								onClick={() => useCardSkin.setState({ table: name })}
								className={`flex min-h-11 flex-col items-center gap-1 rounded-lg border-2 p-2 text-xs ${name === skin.table ? "border-brass text-brass" : "border-transparent"}`}
							>
								<span
									className="h-10 w-16 rounded-full border-4"
									style={{
										background: TABLES[name].felt,
										borderColor: TABLES[name].rail,
									}}
								/>
								{name}
							</button>
						))}
					</div>
				</fieldset>
				<p className="text-xs text-muted">내 화면에만 적용됩니다.</p>
				<button
					type="button"
					onClick={() => ref.current?.close()}
					className="min-h-11 rounded-lg bg-brass font-semibold text-felt-deep"
				>
					닫기
				</button>
			</div>
		</dialog>
	);
}
