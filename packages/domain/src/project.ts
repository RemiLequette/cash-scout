import { z } from "zod";
import { versionSchema } from "./book.js";

/**
 * Projects (see docs/projects.md): a subject whose spending is followed across
 * categories and months, such as a trip or works on a house. An entry may have
 * several.
 */

const nameSchema = z.string().trim().min(1).max(100);
const dateSchema = z.iso.date();

const projectFields = {
  name: nameSchema,
  /** For information: the project's period, which helps to propose it and to archive it. */
  startDate: dateSchema.nullable(),
  endDate: dateSchema.nullable(),
  archived: z.boolean(),
};

const orderedDates = (p: { startDate?: string | null; endDate?: string | null }) =>
  !p.startDate || !p.endDate || p.startDate <= p.endDate;
const orderedIssue = { message: "The end is before the start", path: ["endDate"] };

export const projectInputSchema = z
  .object({
    ...projectFields,
    startDate: projectFields.startDate.optional(),
    endDate: projectFields.endDate.optional(),
    archived: projectFields.archived.optional(),
  })
  .refine(orderedDates, orderedIssue);
export type ProjectInput = z.input<typeof projectInputSchema>;

export const projectUpdateSchema = z
  .object({ ...projectFields, version: versionSchema })
  .partial()
  .refine(orderedDates, orderedIssue);
export type ProjectUpdate = z.input<typeof projectUpdateSchema>;

/** The labels of an entry or a line: any number of them, each once. */
export const projectIdsSchema = z
  .array(z.uuid())
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length, { message: "A label is given twice" });

/** Adds a label to several entries at once, or takes it off them. */
export const bulkProjectSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(1000),
  projectId: z.uuid(),
  action: z.enum(["add", "remove"]),
});
