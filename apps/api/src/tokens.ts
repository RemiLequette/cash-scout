import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { apiToken, user } from "./db/schema.js";
import type { SessionUser } from "./http.js";

/** What a token may do. Step 1 of the MCP server only reads. */
export type TokenScope = "read";

/** The prefix tells a leaked token from any other string, and lets scanners find it. */
const PREFIX = "cs_";

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

export interface TokenInfo {
  id: string;
  name: string;
  scope: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

const columns = {
  id: apiToken.id,
  name: apiToken.name,
  scope: apiToken.scope,
  createdAt: apiToken.createdAt,
  lastUsedAt: apiToken.lastUsedAt,
};

/** A user's tokens, the newest first. */
export function listTokens(db: Db, userId: string): Promise<TokenInfo[]> {
  return db
    .select(columns)
    .from(apiToken)
    .where(eq(apiToken.userId, userId))
    .orderBy(desc(apiToken.createdAt));
}

/** Makes a token. The secret is returned here and nowhere else: only its hash is kept. */
export async function createToken(
  db: Db,
  userId: string,
  name: string,
  scope: TokenScope = "read",
): Promise<TokenInfo & { token: string }> {
  const token = PREFIX + randomBytes(32).toString("base64url");
  const [row] = await db
    .insert(apiToken)
    .values({ id: crypto.randomUUID(), userId, name, scope, tokenHash: hashOf(token) })
    .returning(columns);
  return { ...row!, token };
}

/** Deletes one of the user's tokens; false when it is not theirs or does not exist. */
export async function revokeToken(db: Db, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(apiToken)
    .where(and(eq(apiToken.id, id), eq(apiToken.userId, userId)))
    .returning({ id: apiToken.id });
  return rows.length > 0;
}

/** The user a bearer token stands for, and its scope; undefined for an unknown token or a banned user. */
export async function authenticateToken(
  db: Db,
  token: string,
): Promise<{ user: SessionUser; scope: string } | undefined> {
  if (!token.startsWith(PREFIX)) return undefined;
  const [row] = await db
    .select({
      tokenId: apiToken.id,
      scope: apiToken.scope,
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      banned: user.banned,
    })
    .from(apiToken)
    .innerJoin(user, eq(user.id, apiToken.userId))
    .where(eq(apiToken.tokenHash, hashOf(token)));
  if (!row || row.banned) return undefined;
  // Best effort: the date of last use is a help for the user, not a guarantee.
  void db
    .update(apiToken)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiToken.id, row.tokenId))
    .catch(() => {});
  return {
    scope: row.scope,
    user: { id: row.id, name: row.name, email: row.email, role: row.role },
  };
}
