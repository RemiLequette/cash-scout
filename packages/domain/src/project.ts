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

// ---------------------------------------------------------------------------
// The grid of the labels
// ---------------------------------------------------------------------------

/** What the entries of one set of labels hold in a sub-category, for a month. */
export interface LabelCell {
  categoryId: string;
  subCategoryId: string;
  /** The columns of the grid the cell counts in: its period, the total, and so on. */
  columns: readonly number[];
  /** In minor units, signed like the entries. */
  total: bigint;
}

export interface LabelBranch {
  id: string;
  /** A cost reads positive: what the entries add up to, reversed. */
  amounts: bigint[];
}

export interface LabelTree {
  amounts: bigint[];
  categories: (LabelBranch & { subCategories: LabelBranch[] })[];
}

/**
 * What a row of the grid adds up, by category then sub-category, the heaviest
 * first by the column `rankBy`. Each cell given counts once, whatever the number
 * of its labels: the caller chooses the cells of a label, or of several.
 */
export function labelTree(cells: readonly LabelCell[], width: number, rankBy: number): LabelTree {
  const zeros = () => Array<bigint>(width).fill(0n);
  const amounts = zeros();
  const categories = new Map<string, { amounts: bigint[]; subCategories: Map<string, bigint[]> }>();
  for (const cell of cells) {
    const category = categories.get(cell.categoryId) ?? {
      amounts: zeros(),
      subCategories: new Map<string, bigint[]>(),
    };
    categories.set(cell.categoryId, category);
    const sub = category.subCategories.get(cell.subCategoryId) ?? zeros();
    category.subCategories.set(cell.subCategoryId, sub);
    for (const column of cell.columns) {
      for (const sums of [amounts, category.amounts, sub]) {
        sums[column] = sums[column]! - cell.total;
      }
    }
  }
  const heaviest = (a: LabelBranch, b: LabelBranch) =>
    a.amounts[rankBy]! > b.amounts[rankBy]! ? -1 : a.amounts[rankBy]! < b.amounts[rankBy]! ? 1 : 0;
  return {
    amounts,
    categories: [...categories]
      .map(([id, category]) => ({
        id,
        amounts: category.amounts,
        subCategories: [...category.subCategories]
          .map(([subId, sums]) => ({ id: subId, amounts: sums }))
          .sort(heaviest),
      }))
      .sort(heaviest),
  };
}
