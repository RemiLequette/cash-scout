import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { Tx } from "../db/client.js";
import { journalEntryProject, project } from "../db/schema.js";

/** The labels of the entry read, as a column of a select on `journal_entry`. */
export const entryLabels = sql<string[]>`array(
  select l.project_id::text from journal_entry_project l
  where l.entry_id = journal_entry.id order by 1
)`;

/**
 * Checks the labels given: an unknown one is refused, and so is an archived one
 * unless it is among those already there (`current`).
 */
export async function checkLabels(
  tx: Tx,
  bookId: string,
  ids: readonly string[],
  current: readonly string[] = [],
) {
  if (ids.length === 0) return;
  const found = await tx
    .select({ id: project.id, archivedAt: project.archivedAt })
    .from(project)
    .where(and(eq(project.bookId, bookId), inArray(project.id, [...ids])));
  if (found.length !== new Set(ids).size) {
    throw new HTTPException(400, { message: "Unknown label" });
  }
  if (found.some((label) => label.archivedAt && !current.includes(label.id))) {
    throw new HTTPException(400, { message: "The label is archived" });
  }
}

/** The labels of each of the entries given. */
export async function labelsOf(tx: Tx, entryIds: readonly string[]) {
  const labels = new Map<string, string[]>();
  if (entryIds.length === 0) return labels;
  const rows = await tx
    .select()
    .from(journalEntryProject)
    .where(inArray(journalEntryProject.entryId, [...entryIds]))
    .orderBy(journalEntryProject.projectId);
  for (const row of rows) {
    labels.set(row.entryId, [...(labels.get(row.entryId) ?? []), row.projectId]);
  }
  return labels;
}

/** Adds the labels to each of the entries; those an entry has already stay as they are. */
export async function addLabels(
  tx: Tx,
  bookId: string,
  entryIds: readonly string[],
  projectIds: readonly string[],
) {
  const rows = entryIds.flatMap((entryId) =>
    projectIds.map((projectId) => ({ bookId, entryId, projectId })),
  );
  if (rows.length > 0) await tx.insert(journalEntryProject).values(rows).onConflictDoNothing();
}

export async function removeLabels(
  tx: Tx,
  entryIds: readonly string[],
  projectIds: readonly string[],
) {
  if (entryIds.length === 0 || projectIds.length === 0) return;
  await tx
    .delete(journalEntryProject)
    .where(
      and(
        inArray(journalEntryProject.entryId, [...entryIds]),
        inArray(journalEntryProject.projectId, [...projectIds]),
      ),
    );
}

/** Makes the labels of an entry those given; returns them in the order they are read. */
export async function setLabels(
  tx: Tx,
  bookId: string,
  entryId: string,
  projectIds: readonly string[],
) {
  const wanted = [...new Set(projectIds)].sort();
  const current = (await labelsOf(tx, [entryId])).get(entryId) ?? [];
  await removeLabels(
    tx,
    [entryId],
    current.filter((id) => !wanted.includes(id)),
  );
  await addLabels(
    tx,
    bookId,
    [entryId],
    wanted.filter((id) => !current.includes(id)),
  );
  return wanted;
}
