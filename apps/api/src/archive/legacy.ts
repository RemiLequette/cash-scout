/**
 * Files exported before payment types were removed hold them, in a table of their
 * own and in the rows that named one: they are left out, so these files still read.
 */

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null;

function withoutColumn(row: unknown): unknown {
  if (!isRow(row)) return row;
  const copy = { ...row };
  delete copy.paymentTypeId;
  return copy;
}

/** A rule whose only action was the payment type would have none left. */
const onlyPaid = (row: unknown): row is Row =>
  isRow(row) &&
  row.paymentTypeId != null &&
  row.subCategoryId == null &&
  row.description == null &&
  row.ignore !== true;

export function withoutPaymentTypes(tables: Record<string, unknown[]>): Record<string, unknown[]> {
  const kept = { ...tables };
  delete kept.payment_type;
  const dropped = new Set((kept.import_rule ?? []).filter(onlyPaid).map((rule) => rule.id));
  if (kept.import_rule) {
    kept.import_rule = kept.import_rule.filter((rule) => !onlyPaid(rule)).map(withoutColumn);
  }
  if (kept.journal_entry) kept.journal_entry = kept.journal_entry.map(withoutColumn);
  if (kept.import_line) {
    // The lines such a rule was proposed on proposed nothing else.
    kept.import_line = kept.import_line.map((line) => {
      const copy = withoutColumn(line);
      return isRow(copy) && dropped.has(copy.ruleId) ? { ...copy, ruleId: null } : copy;
    });
  }
  return kept;
}

/**
 * Files exported while an entry had at most one label name it on the entry and on
 * the statement line: it becomes a row of the link tables.
 */
export function withLabelLinks(tables: Record<string, unknown[]>): Record<string, unknown[]> {
  const out = { ...tables };
  const links = (name: string, link: string, of: (row: Row) => Row) => {
    const rows = out[name];
    if (!rows) return;
    const found = rows.filter(isRow).filter((row) => row.projectId != null);
    if (found.length > 0) out[link] = [...(out[link] ?? []), ...found.map(of)];
    out[name] = rows.map((row) => {
      if (!isRow(row)) return row;
      const copy = { ...row };
      delete copy.projectId;
      delete copy.projectRuleId;
      delete copy.projectAdded;
      return copy;
    });
  };
  links("journal_entry", "journal_entry_project", (row) => ({
    entryId: row.id,
    projectId: row.projectId,
  }));
  links("import_line", "import_line_project", (row) => ({
    lineId: row.id,
    projectId: row.projectId,
    ruleId: row.projectRuleId ?? null,
    added: row.projectAdded ?? false,
  }));
  return out;
}

const usedVirtual = "The file has a virtual account in use: they no longer exist";

/** The columns that name an account. */
const accountUses: [table: string, column: string][] = [
  ["journal_entry", "accountId"],
  ["category_budget", "accountId"],
  ["import_batch", "accountId"],
  ["import_line", "transferAccountId"],
];

/**
 * Files exported while there were virtual accounts give each account a kind. An
 * unused virtual account is left out; one that holds something cannot be read.
 */
export function withoutAccountKinds(
  tables: Record<string, unknown[]>,
  refuse: (message: string) => never,
): Record<string, unknown[]> {
  const accounts = tables.book_account ?? [];
  const virtual = new Set<unknown>();
  for (const row of accounts) {
    if (!isRow(row) || row.kind !== "virtual") continue;
    if (row.openingBalance != null && row.openingBalance !== "0") refuse(usedVirtual);
    virtual.add(row.id);
  }
  for (const [table, column] of accountUses) {
    if ((tables[table] ?? []).some((row) => isRow(row) && virtual.has(row[column]))) {
      refuse(usedVirtual);
    }
  }
  const kept = accounts
    .filter((row) => !isRow(row) || !virtual.has(row.id))
    .map((row) => {
      if (!isRow(row)) return row;
      const copy = { ...row };
      delete copy.kind;
      return copy;
    });
  return tables.book_account ? { ...tables, book_account: kept } : tables;
}

const noCompensationAccount =
  "The file has compensations but no account in the book currency to put them on";

/**
 * Files exported while compensations had no account: their sides go to the
 * account in the book currency that holds the most entries, open accounts first,
 * as the database migration did.
 */
export function withCompensationAccounts(
  tables: Record<string, unknown[]>,
  bookCurrency: string,
  refuse: (message: string) => never,
): Record<string, unknown[]> {
  const entries = tables.journal_entry ?? [];
  const orphan = (row: unknown) =>
    isRow(row) && row.compensationId != null && row.accountId == null;
  if (!entries.some(orphan)) return tables;
  const used = new Map<unknown, number>();
  for (const row of entries) {
    if (isRow(row) && row.accountId != null) {
      used.set(row.accountId, (used.get(row.accountId) ?? 0) + 1);
    }
  }
  const [chosen] = (tables.book_account ?? [])
    .filter((row): row is Row => isRow(row) && row.currency === bookCurrency)
    .sort(
      (a, b) =>
        Number(a.archivedAt != null) - Number(b.archivedAt != null) ||
        (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) ||
        String(a.id).localeCompare(String(b.id)),
    );
  if (!chosen) refuse(noCompensationAccount);
  return {
    ...tables,
    journal_entry: entries.map((row) =>
      orphan(row) ? { ...(row as Row), accountId: chosen.id } : row,
    ),
  };
}

/** The names of the presets statements were read with before import formats. */
const presetNames: Record<string, string> = {
  boursorama: "Boursorama",
  "caisse-epargne": "Caisse d'Epargne",
  "abn-amro": "ABN AMRO",
};

/**
 * Files exported before import formats name the preset of each statement: it
 * becomes the name of its format, and the statement has no format of the book.
 */
export function withBatchFormats(tables: Record<string, unknown[]>): Record<string, unknown[]> {
  if (!tables.import_batch) return tables;
  return {
    ...tables,
    import_batch: tables.import_batch.map((row) => {
      if (!isRow(row) || !("preset" in row)) return row;
      const { preset, ...rest } = row;
      return {
        ...rest,
        formatName: rest.formatName ?? presetNames[String(preset)] ?? String(preset),
      };
    }),
  };
}

/** The fields statement lines no longer read: their cells hold them. */
const formerLineFields = ["valueDate", "memo", "reference", "bankCategory"];

/**
 * Files exported before lines kept only their cells: the fields read from the
 * cells are left out, and a rule's condition on the bank category becomes its
 * text when it has none, as the database migration did.
 */
export function withRawStatementColumns(
  tables: Record<string, unknown[]>,
): Record<string, unknown[]> {
  const kept = { ...tables };
  if (kept.import_line) {
    kept.import_line = kept.import_line.map((row) => {
      if (!isRow(row)) return row;
      const copy = { ...row };
      for (const field of formerLineFields) delete copy[field];
      return copy;
    });
  }
  if (kept.import_rule) {
    kept.import_rule = kept.import_rule.map((row) => {
      if (!isRow(row) || !("bankCategory" in row)) return row;
      const { bankCategory, ...rest } = row;
      return { ...rest, text: rest.text ?? bankCategory ?? null };
    });
  }
  return kept;
}

/**
 * Files exported while categories had a code: the order the codes gave becomes
 * the position of each category, as the database migration did, and the code
 * is left out.
 */
export function withCategoryPositions(
  tables: Record<string, unknown[]>,
): Record<string, unknown[]> {
  if (!tables.category) return tables;
  const rows = tables.category;
  if (!rows.some((row) => isRow(row) && "code" in row)) return tables;
  const order = rows
    .filter(isRow)
    .sort(
      (a, b) =>
        String(a.code ?? "").localeCompare(String(b.code ?? "")) ||
        String(a.id).localeCompare(String(b.id)),
    );
  const position = new Map(order.map((row, index) => [row.id, index]));
  return {
    ...tables,
    category: rows.map((row) => {
      if (!isRow(row) || !("code" in row)) return row;
      const { code, ...rest } = row;
      void code;
      return { ...rest, position: position.get(row.id) ?? 0 };
    }),
  };
}

/**
 * Files exported while a holding linked categories: it links each sub-category of
 * those categories instead, with the same role, so the same entries are its flows.
 */
export function withHoldingSubCategories(
  tables: Record<string, unknown[]>,
): Record<string, unknown[]> {
  if (!tables.holding_category) return tables;
  const { holding_category: links, ...rest } = tables;
  const subCategories = (rest.sub_category ?? []).filter(isRow);
  return {
    ...rest,
    holding_sub_category: [
      ...(rest.holding_sub_category ?? []),
      ...links
        .filter(isRow)
        .flatMap((link) =>
          subCategories
            .filter((sub) => sub.categoryId === link.categoryId)
            .map((sub) => ({ holdingId: link.holdingId, subCategoryId: sub.id, role: link.role })),
        ),
    ],
  };
}
