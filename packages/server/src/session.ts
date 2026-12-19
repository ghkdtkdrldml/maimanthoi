import {
	createHash,
	randomBytes,
	randomInt,
	randomUUID,
	scrypt,
	timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import type { Db } from "./db.ts";

export interface Session {
	playerId: string;
	nickname: string;
	/** 다른 기기에서 같은 플레이어를 이어받는 코드 */
	recoveryCode: string;
	/** PIN으로 잠근 닉네임(소문자) */
	lockedName: string | null;
}

interface Lock {
	playerId: string;
	pinHash: string;
}
const MAX_PIN_FAILS = 5;
const PIN_LOCK_MS = 15 * 60_000;
const scryptAsync = promisify(scrypt) as (
	pw: string,
	salt: string,
	len: number,
) => Promise<Buffer>;
const hashPin = async (pin: string) => {
	const salt = randomBytes(16).toString("hex");
	return `${salt}:${(await scryptAsync(pin, salt, 32)).toString("hex")}`;
};
const pinMatches = async (pin: string, stored: string) => {
	const [salt = "", h = ""] = stored.split(":");
	return timingSafeEqual(
		await scryptAsync(pin, salt, 32),
		Buffer.from(h, "hex"),
	);
};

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
	/** 소문자 닉네임 → 잠근 사람. DB가 있으면 캐시 */
	#locks = new Map<string, Lock>();
	// shortcut: PIN 실패 횟수는 메모리에만 둔다. 재시작하면 초기화, 인스턴스를 늘리면 DB로
	#fails = new Map<string, { count: number; until: number }>();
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
			lockedName: null,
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
		const p =
			(await this.#db.player.findUnique({ where: { tokenHash: h } })) ??
			(
				await this.#db.playerToken.findUnique({
					where: { hash: h },
					include: { player: true },
				})
			)?.player;
		if (!p) return undefined;
		const session = this.#cached(p.id) ?? {
			playerId: p.id,
			nickname: p.nickname,
			recoveryCode: p.recoveryCode,
			lockedName: p.lockedName,
		};
		this.#byHash.set(h, session);
		return session;
	}

	/** 기기가 여럿이어도 같은 플레이어는 같은 Session 객체를 쓴다(닉네임 변경 공유) */
	#cached(playerId: string): Session | undefined {
		for (const s of this.#byHash.values())
			if (s.playerId === playerId) return s;
	}

	async #lock(nickname: string): Promise<Lock | undefined> {
		const key = nickname.toLowerCase();
		const cached = this.#locks.get(key);
		if (cached || !this.#db) return cached;
		const p = await this.#db.player.findUnique({ where: { lockedName: key } });
		if (!p?.pinHash) return undefined;
		const lock = { playerId: p.id, pinHash: p.pinHash };
		this.#locks.set(key, lock);
		return lock;
	}

	/** 다른 사람이 PIN으로 잠근 닉네임인지(대소문자 무시) */
	async lockedByOther(nickname: string, playerId?: string): Promise<boolean> {
		const lock = await this.#lock(nickname);
		return !!lock && lock.playerId !== playerId;
	}

	/** 지금 닉네임을 잠그거나 PIN을 바꾼다. 예전에 잠근 닉네임은 풀린다. 남이 잠갔으면 false */
	async setPin(session: Session, pin: string): Promise<boolean> {
		const key = session.nickname.toLowerCase();
		if (await this.lockedByOther(key, session.playerId)) return false;
		const pinHash = await hashPin(pin);
		const ok = await this.#db?.player
			.update({
				where: { id: session.playerId },
				data: { lockedName: key, pinHash },
			})
			.then(
				() => true,
				() => false,
			); // 동시에 같은 닉네임을 잠그면 unique 위반
		if (ok === false) return false;
		for (const [k, l] of this.#locks)
			if (l.playerId === session.playerId) this.#locks.delete(k);
		this.#locks.set(key, { playerId: session.playerId, pinHash });
		session.lockedName = key;
		return true;
	}

	/** 닉네임+PIN으로 이 기기 토큰을 새로 발급한다. 다른 기기 토큰은 그대로 */
	async login(
		nickname: string,
		pin: string,
	): Promise<{ token: string; session: Session } | "WRONG_PIN" | "PIN_LOCKED"> {
		const key = nickname.toLowerCase();
		const f = this.#fails.get(key);
		if (f && Date.now() < f.until) return "PIN_LOCKED";
		const lock = await this.#lock(key);
		if (!lock || !(await pinMatches(pin, lock.pinHash))) {
			// 잠금이 풀린 뒤 처음 틀리면 1부터 다시 센다
			const count = (f?.until ? 0 : (f?.count ?? 0)) + 1;
			const until = count >= MAX_PIN_FAILS ? Date.now() + PIN_LOCK_MS : 0;
			this.#fails.set(key, { count, until });
			return "WRONG_PIN";
		}
		this.#fails.delete(key);
		const token = newToken();
		let session = this.#cached(lock.playerId);
		if (this.#db) {
			await this.#db.playerToken.create({
				data: { hash: hash(token), playerId: lock.playerId },
			});
			const p = await this.#db.player.findUnique({
				where: { id: lock.playerId },
			});
			if (!p) return "WRONG_PIN";
			session ??= {
				playerId: p.id,
				nickname: p.nickname,
				recoveryCode: p.recoveryCode,
				lockedName: p.lockedName,
			};
		}
		if (!session) return "WRONG_PIN";
		this.#byHash.set(hash(token), session);
		return { token, session };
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
			session ??= {
				playerId: p.id,
				nickname: p.nickname,
				recoveryCode: code,
				lockedName: p.lockedName,
			};
		}
		if (!session) return undefined;
		for (const [h, s] of this.#byHash)
			if (s.playerId === session.playerId) this.#byHash.delete(h);
		this.#byHash.set(hash(token), session);
		return { token, session };
	}
}
