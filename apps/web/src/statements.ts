import type {
  ColumnMapping,
  ImportFormatInput,
  ImportRequest,
  MappingDraft,
  ReviewChanges,
  RuleInput,
  StatementPreview,
} from "@cash-scout/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

/** What the API answered with, as an error with its message when it was not a success. */
async function checked(response: Response): Promise<Response> {
  if (response.ok) return response;
  let message = `HTTP ${response.status}`;
  try {
    const body = (await response.json()) as { error?: string };
    if (typeof body.error === "string") message = body.error;
  } catch {
    // No JSON body.
  }
  throw new ApiError(message, response.status);
}

const base = (bookId: string) => `/api/books/${bookId}/statements`;

export interface Batch {
  id: string;
  accountId: string;
  formatName: string;
  fileName: string;
  createdAt: string;
  lines: number;
  toReview: number;
  from: string | null;
  to: string | null;
}

export interface MatchedEntry {
  id: string;
  date: string;
  amount: string;
  description: string;
  subCategoryId: string;
  reconciled: boolean;
  /** One side of a transfer. */
  transfer: boolean;
  /** For a split, its parts: the amount is then the bank amount of the whole. */
  split: { subCategoryId: string; description: string; amount: string }[] | null;
}

export interface BatchLine {
  id: string;
  row: number;
  date: string;
  amount: string;
  /** The description columns, joined. */
  label: string;
  /** The value of the format's tag in the description, when it has one. */
  counterparty: string;
  /** Every cell of the source line, named by the batch's headers. */
  cells: string[];
  balance: string | null;
  status: "review" | "validated" | "ignored" | "imported";
  /** Chosen in the review: the sub-category of the entry to create. */
  subCategoryId: string | null;
  description: string | null;
  /** The rule that proposed the sub-category, the description or ignoring. */
  ruleId: string | null;
  /** For a transfer to create: the other account. */
  transferAccountId: string | null;
  /** The label of the entry. */
  projectId: string | null;
  /** The rule that proposed the label; none when the user chose it. */
  projectRuleId: string | null;
  /** The fixed parts of the split to create; the line's sub-category is the remainder's. */
  parts: FixedPart[] | null;
  /** The entry of the journal the line is, chosen or created. */
  entry: MatchedEntry | null;
  /** The entries the line may be, the proposal first; only for a line to review. */
  candidates: MatchedEntry[];
  /** An earlier batch of the account already holds this line. */
  duplicate: boolean;
}

export interface BatchDetail {
  id: string;
  accountId: string;
  /** The format the file was read with, unless it was deleted since. */
  formatId: string | null;
  formatName: string;
  /** The header texts of the file. */
  headers: string[];
  fileName: string;
  createdAt: string;
  currency: string;
  bookCurrency: string;
  lines: BatchLine[];
  /** Forecasts of the account no line is, to choose by hand. */
  forecasts: MatchedEntry[];
  /** Forecasts dated within the statement that no line is: likely to be written twice. */
  unmatched: MatchedEntry[];
  /** What the opening balance becomes, when the statement can tell. */
  opening: {
    date: string;
    balance: string;
    current: string;
    proposed: string;
    /** The account has no entry yet: setting it is the expected thing. */
    suggested: boolean;
  } | null;
}

/** A fixed part of a split, its amount signed, as decimal text. */
export interface FixedPart {
  subCategoryId: string;
  description: string;
  amount: string;
}

/** An import format of the book, as the API gives it. */
export interface ImportFormat {
  id: string;
  name: string;
  headers: string[];
  mapping: ColumnMapping;
  lastUsedAt: string | null;
}

const formatsKey = (bookId: string) => ["books", bookId, "statements", "formats"];

/** The import formats of the book, the most recently used first. */
export function useFormats(bookId: string) {
  return useQuery({
    queryKey: formatsKey(bookId),
    queryFn: async () =>
      (await (await checked(await fetch(`${base(bookId)}/formats`))).json()) as ImportFormat[],
  });
}

/** Creates a format, or replaces the one with `id`. */
export function useSaveFormat(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id?: string | undefined; format: ImportFormatInput }) =>
      (await (
        await sendJson(
          `${base(bookId)}/formats${input.id ? `/${input.id}` : ""}`,
          input.id ? "PUT" : "POST",
          input.format,
        )
      ).json()) as ImportFormat,
    onSettled: () => queryClient.invalidateQueries({ queryKey: formatsKey(bookId) }),
  });
}

export function useDeleteFormat(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await checked(await fetch(`${base(bookId)}/formats/${id}`, { method: "DELETE" }));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: formatsKey(bookId) }),
  });
}

/** What the API reads of a file before any format: its first lines, a known format, a proposal. */
export interface Analysis {
  kind: "csv" | "spreadsheet";
  rows: string[][];
  formatId: string | null;
  proposal: MappingDraft;
}

export function useAnalyse(bookId: string) {
  return useMutation({
    mutationFn: async (file: File) => {
      const query = new URLSearchParams({ name: file.name });
      return (await (
        await checked(
          await fetch(`${base(bookId)}/analyse?${query}`, {
            method: "POST",
            headers: { "content-type": "application/octet-stream" },
            body: await file.arrayBuffer(),
          }),
        )
      ).json()) as Analysis;
    },
  });
}

/** A file to read for an account, with a format of the book or a mapping being made. */
export interface Upload {
  file: File;
  accountId: string;
  format?: string | undefined;
  mapping?: ColumnMapping | undefined;
}

async function upload(bookId: string, path: string, input: Upload) {
  const query = new URLSearchParams({ account: input.accountId, name: input.file.name });
  if (input.format) query.set("format", input.format);
  if (input.mapping) query.set("mapping", JSON.stringify(input.mapping));
  return checked(
    await fetch(`${base(bookId)}/${path}?${query}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: await input.file.arrayBuffer(),
    }),
  );
}

/** Sends the file to be read; nothing is saved, the answer is what the file holds. */
export function usePreview(bookId: string) {
  return useMutation({
    mutationFn: async (input: Upload) =>
      (await (await upload(bookId, "preview", input)).json()) as StatementPreview,
  });
}

/** Keeps the file's lines as an import batch to review. */
export function useKeepBatch(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Upload) =>
      (await (await upload(bookId, "batches", input)).json()) as { id: string; lines: number },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["books", bookId, "statements", "batches"] }),
  });
}

export function useBatches(bookId: string) {
  return useQuery({
    queryKey: ["books", bookId, "statements", "batches"],
    queryFn: async () =>
      (await (await checked(await fetch(`${base(bookId)}/batches`))).json()) as Batch[],
  });
}

export function useBatch(bookId: string, id: string | null) {
  return useQuery({
    queryKey: ["books", bookId, "statements", "batches", id],
    queryFn: async () =>
      (await (await checked(await fetch(`${base(bookId)}/batches/${id}`))).json()) as BatchDetail,
    enabled: id !== null,
  });
}

export function useDeleteBatch(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await checked(await fetch(`${base(bookId)}/batches/${id}`, { method: "DELETE" }));
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["books", bookId, "statements", "batches"] }),
  });
}

async function sendJson(url: string, method: string, body: unknown) {
  return checked(
    await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

/** Saves decisions on some lines of a batch; the batch is read again after it. */
export function useReviewLines(bookId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (changes: ReviewChanges["changes"]) => {
      await sendJson(`${base(bookId)}/batches/${batchId}/lines`, "PATCH", { changes });
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["books", bookId, "statements", "batches"] }),
  });
}

/** Writes the validated lines into the journal: everything of the book may change. */
export function useImportBatch(bookId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: ImportRequest) =>
      (await (
        await sendJson(`${base(bookId)}/batches/${batchId}/import`, "POST", request)
      ).json()) as { created: number; matched: number; openingSet: boolean },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["books", bookId] }),
  });
}

/** Undoes the import of a batch: created entries are removed, reconciled ones restored. */
export function useUndoImport(bookId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await (await sendJson(`${base(bookId)}/batches/${batchId}/undo`, "POST", {})).json()) as {
        removed: number;
        restored: number;
        skipped: number;
      },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["books", bookId] }),
  });
}

/** An import rule, as the API gives it. */
export interface Rule {
  id: string;
  position: number;
  name: string;
  /** The format the rule belongs to; none for a common rule. */
  formatId: string | null;
  text: string | null;
  column: string | null;
  columnText: string | null;
  direction: "any" | "in" | "out";
  minAmount: string | null;
  maxAmount: string | null;
  subCategoryId: string | null;
  description: string | null;
  ignore: boolean;
  /** The label the lines are proposed. */
  projectId: string | null;
  /** With a sub-category of a transfer nature: the other account of the transfer. */
  transferAccountId: string | null;
  /** The fixed parts of a split; the sub-category is then the remainder's. */
  parts: FixedPart[] | null;
}

const rulesKey = (bookId: string) => ["books", bookId, "statements", "rules"];

export function useRules(bookId: string) {
  return useQuery({
    queryKey: rulesKey(bookId),
    queryFn: async () =>
      (await (await checked(await fetch(`${base(bookId)}/rules`))).json()) as Rule[],
  });
}

/** Creates a rule, or replaces the one with `id`. */
export function useSaveRule(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id?: string; rule: RuleInput }) =>
      (await (
        await sendJson(
          `${base(bookId)}/rules${input.id ? `/${input.id}` : ""}`,
          input.id ? "PUT" : "POST",
          input.rule,
        )
      ).json()) as Rule,
    onSettled: () => queryClient.invalidateQueries({ queryKey: rulesKey(bookId) }),
  });
}

export function useDeleteRule(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await checked(await fetch(`${base(bookId)}/rules/${id}`, { method: "DELETE" }));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: rulesKey(bookId) }),
  });
}

/** Sets the order of the rules, first to last. */
export function useOrderRules(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      await sendJson(`${base(bookId)}/rules/order`, "PUT", { ids });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: rulesKey(bookId) }),
  });
}

/** Tries the rules on the lines of a batch that have nothing chosen yet. */
export function useApplyRules(bookId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await (await sendJson(`${base(bookId)}/batches/${batchId}/rules`, "POST", {})).json()) as {
        applied: number;
      },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["books", bookId, "statements", "batches"] }),
  });
}
