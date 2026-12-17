import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { Db } from "../db/client.js";
import type { AppEnv } from "../http.js";
import { createToken, listTokens, revokeToken } from "../tokens.js";
import { idOf } from "./access.js";

const tokenInputSchema = z.object({ name: z.string().trim().min(1).max(60) });

/**
 * The signed-in user's access tokens. Only a browser session reaches these
 * routes: a token cannot make or list tokens.
 */
export function tokenRoutes(db: Db) {
  return (
    new Hono<AppEnv>()
      .get("/", async (c) => c.json(await listTokens(db, c.var.user.id)))
      // The secret is in this answer only.
      .post("/", zValidator("json", tokenInputSchema), async (c) => {
        const { name } = c.req.valid("json");
        return c.json(await createToken(db, c.var.user.id, name), 201);
      })
      .delete("/:id", async (c) => {
        const id = idOf(c.req.param("id"), "Token");
        if (!(await revokeToken(db, c.var.user.id, id))) {
          throw new HTTPException(404, { message: "Token not found" });
        }
        return c.body(null, 204);
      })
  );
}
