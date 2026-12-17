import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { Db } from "./db.ts";

export interface Session {
	playerId: string;
	nickname: string;
	/** 다른 기기에서 같은 플레이어를 이어받는 코드 */
	recoveryCode: string;
}

const hash = (token: string) =>
	createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
// 헷갈리는 0/O, 1/I 제외. 32^12라 무작위 대입은 현실적이지 않다
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () =>
	Array.from({ length: 12 }, () => ALPHABET[randomInt(32)]).join("");

/** 토큰 해시로 찾는다. DB가 있으면 Player 행에 쓰고, 메모리는 캐시다 */
export class Sessions {
	#byHash = new Map<string, Session>();
	#db?: Db;

	constructor(db?: Db) {
		this.#db = db;
	}

	async create(nickname: string): Promise<{ token: string; session: Session }> {
		const token = newToken();
		const session = {
			playerId: randomUUID(),
			nickname,
			recoveryCode: newCode(),
		};
		await this.#db?.player.create({
			data: {
				id: session.playerId,
				tokenHash: hash(token),
				recoveryCode: session.recoveryCode,
				nickname,
			},
		});
		this.#byHash.set(hash(token), session);
		return { token, session };
	}

	async get(token: string | undefined): Promise<Session | undefined> {
		if (!token) return undefined;
		const h = hash(token);
		const cached = this.#byHash.get(h);
		if (cached || !this.#db) return cached;
		const p = await this.#db.player.findUnique({ where: { tokenHash: h } });
		if (!p) return undefined;
		const session = {
			playerId: p.id,
			nickname: p.nickname,
			recoveryCode: p.recoveryCode,
		};
		this.#byHash.set(h, session);
		return session;
	}

	fromHeader(header: string | undefined): Promise<Session | undefined> {
		return this.get(header?.match(/^Bearer (.+)$/)?.[1]);
	}

	async rename(session: Session, nickname: string): Promise<void> {
		if (session.nickname === nickname) return;
		session.nickname = nickname;
		await this.#db?.player.update({
			where: { id: session.playerId },
			data: { nickname },
		});
	}

	/** 새 토큰을 발급하고 예전 토큰은 무효로 만든다 */
	async recover(
		code: string,
	): Promise<{ token: string; session: Session } | undefined> {
		const token = newToken();
		let session = [...this.#byHash.values()].find(
			(s) => s.recoveryCode === code,
		);
		if (this.#db) {
			const p = await this.#db.player
				.update({
					where: { recoveryCode: code },
					data: { tokenHash: hash(token) },
				})
				.catch(() => null);
			if (!p) return undefined;
			session ??= { playerId: p.id, nickname: p.nickname, recoveryCode: code };
		}
		if (!session) return undefined;
		for (const [h, s] of this.#byHash)
			if (s.playerId === session.playerId) this.#byHash.delete(h);
		this.#byHash.set(hash(token), session);
		return { token, session };
	}
}
