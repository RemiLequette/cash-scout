import {
  displayName,
  budgetMonth,
  entryDateSchema,
  entryInputSchema,
  shiftToKeep,
  formatMoney,
  parseAmount,
  rateSchema,
  type EntryInput,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Collapse,
  Divider,
  Group,
  Menu,
  Modal,
  MultiSelect,
  Paper,
  Popover,
  ScrollArea,
  SimpleGrid,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { useDebouncedValue, useElementSize, useMediaQuery } from "@mantine/hooks";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from "react";
import { useTranslation } from "react-i18next";
import {
  decimalInput,
  formatDate,
  formatDay,
  today,
  useBalances,
  useJournal,
  useFrequent,
  useJournalChange,
  useMonthEnds,
  useMonths,
  useSettle,
  type Entry,
  type MonthEnd,
  formatMonthName,
  shiftText,
} from "../journal";
import { currencyOptions } from "../options";
import { useProjectOptions, useProjects } from "../projects";
import { useYearStart, yearOf } from "../yearStart";
import { useNameOf, usePlainSubCategoryOptions, useReference, type Reference } from "../reference";
import { AccountChart } from "./AccountChart";
import { BulkBar } from "./BulkBar";
import { DateField } from "./DateField";
import { CompensationForm, type CompensationDraft } from "./CompensationForm";
import { SplitForm, splitFromEntry, type SplitDraft } from "./SplitForm";
import { TransferForm } from "./TransferForm";

function ErrorAlert({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  return error ? <Alert color="red">{t("common.error", { message: error.message })}</Alert> : null;
}

/** Formats a decimal amount from the API in its currency for the interface language. */
function useMoney() {
  const { i18n } = useTranslation();
  return (amount: string, currency: string) =>
    formatMoney(parseAmount(amount, currency), i18n.language);
}

// ---------------------------------------------------------------------------
// Entry form
// ---------------------------------------------------------------------------

/** What the form edits: an existing entry (id) or a new one, possibly a duplicate. */
export interface Draft {
  id?: string;
  /** Revision of the entry as read, sent back with the change. */
  version?: number;
  date: string;
  accountId: string | null;
  subCategoryId: string | null;
  description: string;
  amount: string;
  exchangeRate: string;
  originalAmount: string;
  originalCurrency: string | null;
  reconciled: boolean;
  /** The labels of the entry. */
  projectIds: string[];
  /** The budget month a shifted entry is meant to count in, "2026-11". */
  keptMonth: string | null;
  /** Shown read-only when editing. */
  plannedAmount?: string;
  variance?: string;
  currency?: string;
}

export function draftOf(
  entry: Omit<Entry, "split" | "balance">,
  mode: "edit" | "duplicate",
): Draft {
  return {
    id: mode === "edit" ? entry.id : undefined,
    version: mode === "edit" ? entry.version : undefined,
    date: mode === "edit" ? entry.date : today(),
    accountId: entry.accountId,
    subCategoryId: entry.subCategoryId,
    description: entry.description,
    amount: entry.amount,
    exchangeRate: entry.exchangeRate === "1" ? "" : entry.exchangeRate,
    originalAmount: entry.originalAmount ?? "",
    originalCurrency: entry.originalCurrency,
    reconciled: mode === "edit" ? entry.reconciled : false,
    projectIds: entry.projectIds,
    keptMonth: mode === "edit" && entry.monthShifted ? budgetMonth(entry.date, true) : null,
    ...(mode === "edit" && {
      plannedAmount: entry.plannedAmount,
      variance: entry.variance,
      currency: entry.currency,
    }),
  };
}

export const emptyDraft = (accountId: string | null = null): Draft => ({
  date: today(),
  accountId,
  subCategoryId: null,
  description: "",
  amount: "",
  exchangeRate: "",
  originalAmount: "",
  originalCurrency: null,
  reconciled: false,
  projectIds: [],
  keptMonth: null,
});

type Field =
  | "date"
  | "accountId"
  | "subCategoryId"
  | "amount"
  | "exchangeRate"
  | "originalAmount"
  | "originalCurrency";

/** A kept month only shifts while the date is outside it and next to it. */
const shifted = (draft: Draft) =>
  draft.keptMonth !== null && shiftToKeep(draft.date, draft.keptMonth);

/**
 * Checks the draft as the API will, and builds the request body.
 * Returns the fields in error, translated by the caller.
 */
function validate(
  draft: Draft,
  accountCurrency: string | undefined,
  bookCurrency: string,
): { body?: EntryInput; errors: Partial<Record<Field, true>> } {
  const errors: Partial<Record<Field, true>> = {};
  const needsRate = accountCurrency !== undefined && accountCurrency !== bookCurrency;
  const amount = decimalInput(draft.amount);
  const exchangeRate = decimalInput(draft.exchangeRate);
  const originalAmount = decimalInput(draft.originalAmount);
  const candidate = {
    date: draft.date,
    accountId: draft.accountId ?? "",
    subCategoryId: draft.subCategoryId ?? "",
    description: draft.description,
    amount,
    ...(needsRate && { exchangeRate }),
    originalAmount: originalAmount || null,
    originalCurrency: originalAmount ? draft.originalCurrency : null,
    reconciled: draft.reconciled,
    projectIds: draft.projectIds,
    monthShifted: shifted(draft),
  };
  const parsed = entryInputSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors[issue.path[0] as Field] = true;
    }
  }
  // Decimals allowed by the currencies.
  const fits = (value: string, currency: string | null | undefined) => {
    if (!currency) return true;
    try {
      parseAmount(value, currency);
      return true;
    } catch {
      return false;
    }
  };
  if (!fits(amount, accountCurrency)) errors.amount = true;
  if (originalAmount && !fits(originalAmount, draft.originalCurrency)) errors.originalAmount = true;
  if (needsRate && !rateSchema.safeParse(exchangeRate).success) errors.exchangeRate = true;
  return Object.keys(errors).length === 0 ? { body: candidate as EntryInput, errors } : { errors };
}

export function EntryForm({
  bookId,
  bookCurrency,
  reference,
  initial,
  onClose,
  onDuplicate,
  onSplit,
}: {
  bookId: string;
  bookCurrency: string;
  reference: Reference;
  initial: Draft;
  onClose: () => void;
  /** Starts a new entry from the saved one. */
  onDuplicate?: (draft: Draft) => void;
  /** Splits the saved entry into parts. */
  onSplit?: (draft: SplitDraft) => void;
}) {
  const { t, i18n } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const formatAmount = useMoney();
  const change = useJournalChange(bookId);
  // A new entry is usually one the bank already shows: it starts reconciled.
  const [draft, setDraft] = useState(() =>
    initial.id ? initial : { ...initial, reconciled: true },
  );
  const [shown, setShown] = useState<Partial<Record<Field, true>>>({});
  const [showOriginal, setShowOriginal] = useState(initial.originalAmount !== "");
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  // Archived items are offered only when the entry already uses them.
  const accountOptions = reference.accounts
    .filter((a) => !a.archived || a.id === initial.accountId)
    // When editing, the account can only change to one in the same currency.
    .filter((a) => !initial.id || a.currency === initial.currency)
    .map((a) => ({ value: a.id, label: `${nameOf(a.names)} (${a.currency})` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const subCategoryOptions = usePlainSubCategoryOptions(
    reference,
    initial.id ? (initial.subCategoryId ?? undefined) : undefined,
  );
  const projectOptions = useProjectOptions(bookId, initial.projectIds);
  const account = reference.accounts.find((a) => a.id === draft.accountId);
  const needsRate = account !== undefined && account.currency !== bookCurrency;
  const { body, errors } = validate(draft, account?.currency, bookCurrency);
  const error = (field: Field) => (shown[field] ? t(`journal.invalid.${field}`) : undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!body) {
      setShown(errors);
      return;
    }
    if (draft.id) {
      // The planned amount is fixed here: it only changes from the budget.
      change.mutate(
        { action: "update", id: draft.id, body: { ...body, version: draft.version } },
        { onSuccess: onClose },
      );
    } else {
      change.mutate({ action: "create", body }, { onSuccess: onClose });
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <ErrorAlert error={change.error} />
        <Group grow align="flex-start">
          <DateField
            label={t("journal.date")}
            required
            value={draft.date}
            error={error("date")}
            onChange={(date) => set({ date })}
            data-autofocus
          />
          <Select
            label={t("journal.account")}
            required
            searchable
            data={accountOptions}
            value={draft.accountId}
            error={error("accountId")}
            onChange={(value) => set({ accountId: value })}
          />
        </Group>
        {entryDateSchema.safeParse(draft.date).success && (
          <Checkbox
            label={t("journal.countIn", {
              month: formatMonthName(budgetMonth(draft.date, true), i18n.language),
            })}
            checked={shifted(draft)}
            onChange={(e) =>
              set({ keptMonth: e.currentTarget.checked ? budgetMonth(draft.date, true) : null })
            }
          />
        )}
        <Select
          label={t("journal.subCategory")}
          description={t("journal.subCategoryHint")}
          required
          searchable
          data={subCategoryOptions}
          value={draft.subCategoryId}
          error={error("subCategoryId")}
          onChange={(value) => set({ subCategoryId: value })}
        />
        <TextInput
          label={t("journal.description")}
          maxLength={500}
          value={draft.description}
          onChange={(e) => set({ description: e.currentTarget.value })}
        />
        {projectOptions.length > 0 && (
          <MultiSelect
            label={t("project.title")}
            searchable
            clearable
            data={projectOptions}
            value={draft.projectIds}
            onChange={(value) => set({ projectIds: value })}
          />
        )}
        <TextInput
          label={account ? `${t("journal.amount")} (${account.currency})` : t("journal.amount")}
          description={t("journal.amountHint")}
          required
          inputMode="decimal"
          placeholder={t("journal.amountPlaceholder")}
          value={draft.amount}
          error={error("amount")}
          onChange={(e) => set({ amount: e.currentTarget.value })}
        />
        {needsRate && (
          <TextInput
            label={t("journal.exchangeRate")}
            description={t("journal.exchangeRateHint", {
              from: account.currency,
              to: bookCurrency,
            })}
            required
            inputMode="decimal"
            value={draft.exchangeRate}
            error={error("exchangeRate")}
            onChange={(e) => set({ exchangeRate: e.currentTarget.value })}
          />
        )}
        {draft.id && Number(draft.plannedAmount) !== 0 && draft.plannedAmount && draft.currency && (
          <Text size="sm" c="dimmed">
            {t("journal.plannedAndVariance", {
              planned: formatAmount(draft.plannedAmount, draft.currency),
              variance: formatAmount(draft.variance ?? "0", draft.currency),
            })}
          </Text>
        )}
        <Button
          variant="subtle"
          size="compact-sm"
          style={{ alignSelf: "flex-start" }}
          onClick={() => setShowOriginal(!showOriginal)}
        >
          {t("journal.originalToggle")}
        </Button>
        <Collapse expanded={showOriginal}>
          <Group grow align="flex-start">
            <TextInput
              label={t("journal.originalAmount")}
              description={t("journal.originalHint")}
              inputMode="decimal"
              value={draft.originalAmount}
              error={error("originalAmount")}
              onChange={(e) => set({ originalAmount: e.currentTarget.value })}
            />
            <Select
              label={t("journal.originalCurrency")}
              searchable
              clearable
              data={currencyOptions(i18n.language)}
              value={draft.originalCurrency}
              error={error("originalCurrency")}
              onChange={(value) => set({ originalCurrency: value })}
            />
          </Group>
        </Collapse>
        <Switch
          label={t("journal.reconciled")}
          description={t("journal.reconciledHint")}
          checked={draft.reconciled}
          onChange={(e) => set({ reconciled: e.currentTarget.checked })}
        />
        <Group justify="space-between">
          <Group gap="xs">
            {initial.id && (
              <>
                {onDuplicate && (
                  <Button
                    variant="subtle"
                    onClick={() =>
                      onDuplicate({
                        ...initial,
                        id: undefined,
                        date: today(),
                        reconciled: false,
                        keptMonth: null,
                        plannedAmount: undefined,
                        variance: undefined,
                        currency: undefined,
                      })
                    }
                  >
                    {t("journal.duplicate")}
                  </Button>
                )}
                {onSplit && (
                  <Button variant="subtle" onClick={() => onSplit(splitFromEntry(initial))}>
                    {t("split.action")}
                  </Button>
                )}
                <Button
                  variant="subtle"
                  color="red"
                  loading={change.isPending && change.variables?.action === "delete"}
                  onClick={() =>
                    window.confirm(t("journal.deleteConfirm")) &&
                    change.mutate({ action: "delete", id: initial.id! }, { onSuccess: onClose })
                  }
                >
                  {t("common.delete")}
                </Button>
              </>
            )}
          </Group>
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={change.isPending}>
              {draft.id ? t("common.save") : t("common.create")}
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Period
// ---------------------------------------------------------------------------

/** The months shown, as "2026-11"; `null` shows every date. */
type Months = Set<string> | null;

/** Most entries loaded at once: a household's busiest year fits, "All" shows the latest. */
const LOAD_LIMIT = 1000;

const pad = (n: number) => String(n).padStart(2, "0");

const currentMonth = () => today().slice(0, 7);

/** "2026-11" moved by a number of months. */
function addMonths(month: string, step: number): string {
  const [year, number] = month.split("-").map(Number);
  const index = year! * 12 + number! - 1 + step;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** The current month and the ones before it. */
function lastMonths(count: number): Set<string> {
  return new Set(Array.from({ length: count }, (_, i) => addMonths(currentMonth(), -i)));
}

/**
 * The months shown when the journal opens: up to the 15th, the previous month
 * and the current one; from the 16th, the current month and the next one.
 */
function defaultMonths(): Set<string> {
  const month = currentMonth();
  return Number(today().slice(8, 10)) <= 15
    ? new Set([addMonths(month, -1), month])
    : new Set([month, addMonths(month, 1)]);
}

function containsToday(months: Months): boolean {
  return months === null || months.has(currentMonth());
}

/** "Novembre 2026" from "2026-11", capitalized for languages that do not. */
function formatMonth(yearMonth: string, locale: string): string {
  const text = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${yearMonth}-01T00:00:00Z`));
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** "Sept." or "Sept. 2026" from "2026-09", capitalized. */
function formatShortMonth(yearMonth: string, locale: string, withYear: boolean): string {
  const text = new Intl.DateTimeFormat(locale, {
    month: "short",
    ...(withYear && { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(`${yearMonth}-01T00:00:00Z`));
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/**
 * The months to show, as in a spreadsheet filter: years and their months to
 * tick, with shortcuts for the usual choices. The arrows move the whole
 * choice by one month.
 */
function PeriodPicker({
  bookId,
  value,
  onChange,
  fullWidth,
}: {
  bookId: string;
  value: Months;
  onChange: (value: Months) => void;
  fullWidth?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const counts = useMonths(bookId);
  const entries = new Map((counts.data ?? []).map((row) => [row.month, row.entries]));
  const years = [...new Set([...entries.keys(), currentMonth()].map((m) => m.slice(0, 4)))].sort(
    (a, b) => b.localeCompare(a),
  );
  const monthsOf = (year: string) => Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const allMonths = years.flatMap(monthsOf);
  const isOn = (month: string) => value === null || value.has(month);
  const set = (months: string[], on: boolean) => {
    const next = new Set(value ?? allMonths);
    for (const month of months) {
      if (on) next.add(month);
      else next.delete(month);
    }
    onChange(next.size === allMonths.length ? null : next);
  };

  const sorted = value ? [...value].sort() : [];
  const consecutive = sorted.every((m, i) => i === 0 || addMonths(sorted[i - 1]!, 1) === m);
  const label =
    value === null
      ? t("journal.allDates")
      : sorted.length === 0
        ? t("journal.noMonth")
        : sorted.length === 1
          ? formatMonth(sorted[0]!, i18n.language)
          : consecutive
            ? `${formatShortMonth(
                sorted[0]!,
                i18n.language,
                sorted[0]!.slice(0, 4) !== sorted.at(-1)!.slice(0, 4),
              )} – ${formatShortMonth(sorted.at(-1)!, i18n.language, true)}`
            : t("journal.monthCount", { count: sorted.length });
  const canShift = value !== null && value.size > 0;
  const shift = (step: number) =>
    value && onChange(new Set([...value].map((month) => addMonths(month, step))));

  return (
    <Group gap={2} wrap="nowrap" style={fullWidth ? { flex: 1 } : undefined}>
      <ActionIcon
        variant="subtle"
        color="gray"
        aria-label={t("journal.previous")}
        disabled={!canShift}
        onClick={() => shift(-1)}
      >
        ‹
      </ActionIcon>
      <Popover position="bottom-start" width={300} shadow="md" trapFocus>
        <Popover.Target>
          <Button
            size="xs"
            variant="default"
            justify="space-between"
            rightSection="▾"
            miw={170}
            fullWidth={fullWidth}
            fw={600}
          >
            {label}
          </Button>
        </Popover.Target>
        <Popover.Dropdown p="xs">
          <Stack gap={6}>
            <Group gap={4}>
              <Button size="compact-xs" variant="light" onClick={() => onChange(lastMonths(1))}>
                {t("journal.thisMonth")}
              </Button>
              <Button size="compact-xs" variant="light" onClick={() => onChange(lastMonths(3))}>
                {t("journal.lastMonths", { count: 3 })}
              </Button>
              <Button size="compact-xs" variant="light" onClick={() => onChange(lastMonths(12))}>
                {t("journal.lastMonths", { count: 12 })}
              </Button>
              <Button size="compact-xs" variant="light" onClick={() => onChange(null)}>
                {t("journal.allDates")}
              </Button>
            </Group>
            <Group gap="xs">
              <Button size="compact-xs" variant="subtle" onClick={() => onChange(new Set())}>
                {t("journal.uncheckAll")}
              </Button>
            </Group>
            <ScrollArea.Autosize mah={380} type="auto">
              <Stack gap={8} pr="xs">
                {years.map((year) => {
                  const months = monthsOf(year);
                  const on = months.filter(isOn).length;
                  const total = months.reduce((sum, m) => sum + (entries.get(m) ?? 0), 0);
                  return (
                    <Stack key={year} gap={4}>
                      <Checkbox
                        size="xs"
                        checked={on === 12}
                        indeterminate={on > 0 && on < 12}
                        onChange={(e) => set(months, e.currentTarget.checked)}
                        label={
                          <Text size="xs" fw={600} span>
                            {year}
                            <Text span size="xs" c="dimmed" fw={400} ml={6}>
                              {t("journal.count", { count: total })}
                            </Text>
                          </Text>
                        }
                      />
                      <SimpleGrid cols={4} spacing={4} verticalSpacing={4} ml="lg">
                        {months.map((month) => (
                          <Checkbox
                            key={month}
                            size="xs"
                            checked={isOn(month)}
                            onChange={(e) => set([month], e.currentTarget.checked)}
                            label={
                              <Text size="xs" span c={entries.has(month) ? undefined : "dimmed"}>
                                {formatShortMonth(month, i18n.language, false)}
                              </Text>
                            }
                          />
                        ))}
                      </SimpleGrid>
                    </Stack>
                  );
                })}
              </Stack>
            </ScrollArea.Autosize>
          </Stack>
        </Popover.Dropdown>
      </Popover>
      <ActionIcon
        variant="subtle"
        color="gray"
        aria-label={t("journal.next")}
        disabled={!canShift}
        onClick={() => shift(1)}
      >
        ›
      </ActionIcon>
    </Group>
  );
}

// ---------------------------------------------------------------------------
// Balances
// ---------------------------------------------------------------------------

/**
 * The accounts the journal can show, sorted by name: open ones, and archived
 * ones while they still hold money or are the one shown.
 */
function useJournalAccounts(
  bookId: string,
  reference: Reference | undefined,
  selected: string | null,
) {
  const nameOf = useNameOf(reference?.defaultLanguage);
  const balances = useBalances(bookId);
  const byId = new Map((balances.data ?? []).map((b) => [b.accountId, b]));
  const accounts = (reference?.accounts ?? [])
    .filter((a) => {
      const balance = byId.get(a.id);
      return (
        !a.archived ||
        a.id === selected ||
        (balance !== undefined && (Number(balance.total) !== 0 || Number(balance.reconciled) !== 0))
      );
    })
    .map((a) => ({ ...a, name: nameOf(a.names), balance: byId.get(a.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { accounts, error: balances.error };
}

/**
 * The account the journal shows, with its reconciled balance. Each other account
 * tells how many past forecasts it still holds.
 */
function AccountPicker({
  accounts,
  overdue,
  value,
  onChange,
  fullWidth,
}: {
  accounts: ReturnType<typeof useJournalAccounts>["accounts"];
  overdue: Map<string, number>;
  value: string | null;
  onChange: (accountId: string) => void;
  fullWidth: boolean;
}) {
  const { t } = useTranslation();
  const formatAmount = useMoney();
  const balanceOf = (account: (typeof accounts)[number]) =>
    account.balance ? formatAmount(account.balance.reconciled, account.balance.currency) : "";
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const current = value ? byId.get(value) : undefined;
  return (
    <Select
      size="xs"
      aria-label={t("journal.account")}
      allowDeselect={false}
      checkIconPosition="right"
      w={fullWidth ? undefined : 300}
      maxDropdownHeight={400}
      comboboxProps={{ width: fullWidth ? undefined : 360 }}
      data={accounts.map((a) => ({
        value: a.id,
        label: `${a.name} · ${balanceOf(a)}`,
      }))}
      value={value}
      onChange={(id) => id && onChange(id)}
      leftSection={
        current && (overdue.get(current.id) ?? 0) > 0 ? (
          <Badge size="xs" circle color="orange" title={t("journal.overdueAccount")}>
            {overdue.get(current.id)}
          </Badge>
        ) : undefined
      }
      styles={{
        input: {
          fontWeight: 600,
          color:
            current?.balance && Number(current.balance.reconciled) < 0
              ? "var(--mantine-color-red-filled)"
              : undefined,
        },
      }}
      renderOption={({ option }) => {
        const account = byId.get(option.value)!;
        const late = overdue.get(account.id) ?? 0;
        return (
          <Group justify="space-between" wrap="nowrap" gap="sm" style={{ flex: 1 }}>
            <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
              <Text size="sm" truncate>
                {account.name}
              </Text>
              {late > 0 && (
                <Badge size="xs" circle color="orange" title={t("journal.overdueAccount")}>
                  {late}
                </Badge>
              )}
            </Group>
            <Text
              size="sm"
              fw={600}
              c={account.balance && Number(account.balance.reconciled) < 0 ? "red" : undefined}
              style={{ whiteSpace: "nowrap" }}
              title={t("journal.balanceReconciled")}
            >
              {balanceOf(account)}
            </Text>
          </Group>
        );
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

/** What a row needs from the reference data, resolved once per entry. */
interface Row {
  entry: Entry;
  sub: string;
  category: string;
  /** The sign and transfer flag of the category's nature. */
  natureSign?: 1 | -1;
  transfer?: boolean;
  account: string;
  /** The name of the entry's project, if any. */
  project: string;
}

/**
 * What a month holds, in the book currency: the natures that read as entered
 * ("income"), those that read reversed ("spending") and their net. Transfers
 * are left out.
 */
function monthTotals(rows: Row[], bookCurrency: string) {
  let income = 0n;
  let spending = 0n;
  for (const row of rows) {
    const minor = parseAmount(row.entry.bookAmount, bookCurrency).minor;
    if (row.transfer) continue;
    if (row.natureSign === 1) income += minor;
    if (row.natureSign === -1) spending += minor;
  }
  return {
    income: { minor: income, currency: bookCurrency },
    spending: { minor: spending, currency: bookCurrency },
    net: { minor: income + spending, currency: bookCurrency },
  };
}

function MonthTotals({ rows, bookCurrency }: { rows: Row[]; bookCurrency: string }) {
  const { t, i18n } = useTranslation();
  const totals = monthTotals(rows, bookCurrency);
  const format = (money: { minor: bigint; currency: string }) => formatMoney(money, i18n.language);
  return (
    <Group gap="md" wrap="wrap">
      <Text size="xs" c="dimmed">
        {t("journal.count", { count: rows.length })}
      </Text>
      <Text size="sm" c="teal">
        {t("journal.income", { amount: format(totals.income) })}
      </Text>
      <Text size="sm">{t("journal.spending", { amount: format(totals.spending) })}</Text>
      <Text size="sm" fw={600} c={totals.net.minor < 0n ? "red" : undefined}>
        {t("journal.net", { amount: format(totals.net) })}
      </Text>
    </Group>
  );
}

function Amount({ row, bookCurrency }: { row: Row; bookCurrency: string }) {
  const { t } = useTranslation();
  const formatAmount = useMoney();
  const { entry } = row;
  return (
    <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
      <Text
        size="sm"
        fw={600}
        c={row.transfer ? "dimmed" : row.natureSign === 1 ? "teal" : undefined}
      >
        {formatAmount(entry.amount, entry.currency)}
      </Text>
      {entry.currency !== bookCurrency && (
        <Text size="xs" c="dimmed">
          {formatAmount(entry.bookAmount, bookCurrency)}
        </Text>
      )}
      {Number(entry.plannedAmount) !== 0 && Number(entry.variance) !== 0 && (
        <Text size="xs" c="dimmed">
          {t("journal.plannedShort", {
            planned: formatAmount(entry.plannedAmount, entry.currency),
          })}
        </Text>
      )}
    </div>
  );
}

/** The account's balance once the entry is counted, forecasts included. */
function RunningBalance({ entry, size = "sm" }: { entry: Entry; size?: "xs" | "sm" }) {
  const { t } = useTranslation();
  const formatAmount = useMoney();
  if (entry.balance === null) return null;
  return (
    <Text
      size={size}
      c={Number(entry.balance) < 0 ? "red" : "dimmed"}
      ta="right"
      title={t("journal.runningBalance")}
      style={{ whiteSpace: "nowrap" }}
    >
      {formatAmount(entry.balance, entry.currency)}
    </Text>
  );
}

/** Reconciled or forecast; editors switch it with a click. */
function Status({
  reconciled,
  canEdit,
  onToggle,
}: {
  reconciled: boolean;
  canEdit: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const badge = (
    <Badge
      size="xs"
      style={{ overflow: "visible", ...(canEdit ? { cursor: "pointer" } : {}) }}
      variant={reconciled ? "light" : "outline"}
      color={reconciled ? "teal" : "orange"}
    >
      {reconciled ? t("journal.statusReconciled") : t("journal.statusForecast")}
    </Badge>
  );
  if (!canEdit) return badge;
  const action = reconciled ? t("journal.markForecast") : t("journal.markReconciled");
  return (
    <UnstyledButton onClick={onToggle} aria-label={action} title={action}>
      {badge}
    </UnstyledButton>
  );
}

/** Marks one side of a transfer: leaving the source account, or reaching the destination. */
function TransferBadge({ leg }: { leg: "source" | "destination" | null }) {
  const { t } = useTranslation();
  const label = leg ? t(`transfer.leg.${leg}`) : t("transfer.badge");
  return (
    <Badge variant="light" color="grape" size="xs" mr={6} title={label}>
      {leg === "source" ? "⇄ →" : leg === "destination" ? "→ ⇄" : "⇄"}
    </Badge>
  );
}

/** Marks one side of a compensation. */
function CompensationBadge() {
  const { t } = useTranslation();
  return (
    <Badge variant="light" color="indigo" size="xs" mr={6} title={t("compensation.badge")}>
      ±
    </Badge>
  );
}

/** Marks a part of a split, telling the whole movement on hover. */
function SplitBadge({ entry }: { entry: Entry }) {
  const { t } = useTranslation();
  const formatAmount = useMoney();
  const total = formatAmount(entry.split!.total, entry.currency);
  return (
    <Badge variant="light" color="teal" size="xs" mr={6} title={t("split.movement", { total })}>
      ⑂ {total}
    </Badge>
  );
}

/** The project of an entry, as a small tag after its description. */
function ProjectBadge({ name }: { name: string }) {
  return name ? (
    <Badge variant="outline" color="grape" size="xs" ml={6} style={{ verticalAlign: "middle" }}>
      {name}
    </Badge>
  ) : null;
}

function CategoryLabel({ row }: { row: Row }) {
  return (
    <Text size="sm" span style={{ whiteSpace: "nowrap" }}>
      {row.category}
    </Text>
  );
}

/**
 * Which sub-categories to show, as in a spreadsheet filter: a list of
 * categories and their sub-categories to tick. `null` shows them all.
 */
function CategoryFilter({
  reference,
  value,
  onChange,
  fullWidth,
}: {
  reference: Reference;
  value: Set<string> | null;
  onChange: (value: Set<string> | null) => void;
  fullWidth?: boolean;
}) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const [search, setSearch] = useState("");
  const allIds = reference.subCategories.map((sub) => sub.id);
  const isOn = (id: string) => value === null || value.has(id);
  const set = (ids: string[], on: boolean) => {
    const next = new Set(value ?? allIds);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onChange(next.size === allIds.length ? null : next);
  };

  const needle = search.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
  const groups = [...reference.categories]
    .sort((a, b) => a.position - b.position)
    .map((category) => {
      const name = nameOf(category.names);
      const subs = reference.subCategories
        .filter((sub) => sub.categoryId === category.id)
        .map((sub) => ({ id: sub.id, name: nameOf(sub.names) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const shown = !needle || matches(name) ? subs : subs.filter((sub) => matches(sub.name));
      return { category, name, subs: shown };
    })
    .filter((group) => group.subs.length > 0);
  const visibleIds = groups.flatMap((group) => group.subs.map((sub) => sub.id));

  return (
    <Popover position="bottom-start" width={320} shadow="md" trapFocus>
      <Popover.Target>
        <Button
          size="xs"
          variant={value ? "light" : "default"}
          fullWidth={fullWidth}
          justify="space-between"
          rightSection="▾"
          miw={170}
        >
          {value
            ? t("journal.subCategoriesShown", { count: value.size, total: allIds.length })
            : t("journal.allCategories")}
        </Button>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack gap={6}>
          <TextInput
            size="xs"
            placeholder={t("journal.search")}
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
          />
          <Group gap="xs">
            <Button size="compact-xs" variant="subtle" onClick={() => set(visibleIds, true)}>
              {t("journal.checkAll")}
            </Button>
            <Button size="compact-xs" variant="subtle" onClick={() => set(visibleIds, false)}>
              {t("journal.uncheckAll")}
            </Button>
          </Group>
          <ScrollArea.Autosize mah={380} type="auto">
            <Stack gap={8} pr="xs">
              {groups.map(({ category, name, subs }) => {
                const ids = subs.map((sub) => sub.id);
                const on = ids.filter(isOn).length;
                return (
                  <Stack key={category.id} gap={4}>
                    <Checkbox
                      size="xs"
                      checked={on === ids.length}
                      indeterminate={on > 0 && on < ids.length}
                      onChange={(e) => set(ids, e.currentTarget.checked)}
                      label={
                        <Text size="xs" fw={600} span>
                          {name}
                        </Text>
                      }
                    />
                    {subs.map((sub) => (
                      <Checkbox
                        key={sub.id}
                        size="xs"
                        ml="lg"
                        checked={isOn(sub.id)}
                        onChange={(e) => set([sub.id], e.currentTarget.checked)}
                        label={sub.name}
                      />
                    ))}
                  </Stack>
                );
              })}
            </Stack>
          </ScrollArea.Autosize>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

/** Marks where today falls between past entries and forecasts. */
function TodayDivider() {
  const { t, i18n } = useTranslation();
  return (
    <Divider
      color="blue"
      labelPosition="left"
      label={
        <Text size="xs" fw={600} c="blue">
          {t("journal.todayDivider", { date: formatDate(today(), i18n.language) })}
        </Text>
      }
    />
  );
}

/** Index of the last row up to today, after which the divider goes; -1 for none. */
function lastPastIndex(rows: Row[]): number {
  const now = today();
  return rows.findLastIndex((row) => row.entry.date <= now);
}

/** Builds the rows of the entries, oldest first, with names in the reader's language. */
function toRows(
  entries: Entry[],
  reference: Reference,
  language: string,
  projects: ReadonlyMap<string, string>,
): Row[] {
  const nameOf = (names: Parameters<typeof displayName>[0]) =>
    displayName(names, language, reference.defaultLanguage);
  const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((i) => [i.id, i]));
  const subs = byId(reference.subCategories);
  const categories = byId(reference.categories);
  const natures = byId(reference.natures);
  const accounts = byId(reference.accounts);
  return entries
    .map((entry) => {
      const sub = subs.get(entry.subCategoryId);
      const category = sub && categories.get(sub.categoryId);
      const account = accounts.get(entry.accountId ?? "");
      return {
        entry,
        sub: sub ? nameOf(sub.names) : "",
        category: category ? nameOf(category.names) : "",
        natureSign: category && natures.get(category.natureId)?.sign,
        transfer: category && natures.get(category.natureId)?.transfer,
        account: account ? nameOf(account.names) : "",
        project: entry.projectIds
          .map((id) => projects.get(id) ?? "")
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b, language))
          .join(", "),
      };
    })
    .reverse();
}

interface EntryViewProps {
  row: Row;
  bookCurrency: string;
  canEdit: boolean;
  onReconcile: (id: string, reconciled: boolean) => void;
  onOpen: (entry: Entry) => void;
  /** While selecting: whether the entry is ticked; undefined otherwise. */
  selected?: boolean;
  /** While selecting, set on every entry: a click ticks or unticks it. */
  selecting: boolean;
  onSelect: (id: string) => void;
}

/** The tick box of an entry; a compensation has none, as nothing applies to it. */
function Tick({ row, selected, onSelect }: Pick<EntryViewProps, "row" | "selected" | "onSelect">) {
  const { t } = useTranslation();
  if (selected === undefined) return null;
  return (
    <Checkbox
      size="xs"
      aria-label={`${t("journal.bulk.select")} ${row.entry.description || row.sub}`}
      checked={selected}
      onClick={(e) => e.stopPropagation()}
      onChange={() => onSelect(row.entry.id)}
    />
  );
}

/** Estimated heights of a not yet drawn entry, so that the page keeps its length. */
const ROW_HEIGHT = 31;
const CARD_HEIGHT = 70;

/** Becomes true once the element comes near the screen, and stays true. */
function useNearScreen<T extends HTMLElement>(eager: boolean) {
  const [element, setElement] = useState<T | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || eager || !element) return;
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) setNear(true);
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near, eager, element]);
  return [setElement, near || eager] as const;
}

/**
 * A month of the table. Its entries are drawn only when it comes near the screen:
 * drawing a year of entries at once takes seconds.
 */
function TableMonth({
  eager,
  header,
  count,
  columns,
  children,
}: {
  eager: boolean;
  header: ReactNode;
  count: number;
  columns: number;
  children: () => ReactNode;
}) {
  const [ref, near] = useNearScreen<HTMLTableSectionElement>(eager);
  return (
    <Table.Tbody ref={ref}>
      {header}
      {near ? (
        children()
      ) : (
        <Table.Tr>
          <Table.Td colSpan={columns} p={0} style={{ height: count * ROW_HEIGHT }} />
        </Table.Tr>
      )}
    </Table.Tbody>
  );
}

/** A month of cards, drawn when near the screen like {@link TableMonth}. */
function CardMonth({
  eager,
  header,
  count,
  children,
}: {
  eager: boolean;
  header: ReactNode;
  count: number;
  children: () => ReactNode;
}) {
  const [ref, near] = useNearScreen<HTMLDivElement>(eager);
  return (
    <Stack ref={ref} gap="xs">
      {header}
      {near ? children() : <div style={{ height: count * CARD_HEIGHT }} />}
    </Stack>
  );
}

/** After the date of a shifted entry, the month it counts in. */
function ShiftMark({ entry }: { entry: Entry }) {
  const { i18n } = useTranslation();
  return (
    <Text span size="xs" c="blue">
      {shiftText(entry, i18n.language)}
    </Text>
  );
}

/** A table row; memoized so that a change to one entry does not redraw the others. */
const TableEntry = memo(function TableEntry({
  row,
  bookCurrency,
  canEdit,
  onReconcile,
  onOpen,
  selected,
  selecting,
  onSelect,
}: EntryViewProps) {
  const { i18n } = useTranslation();
  const { entry } = row;
  const click = selecting
    ? selected === undefined
      ? undefined
      : () => onSelect(entry.id)
    : canEdit
      ? () => onOpen(entry)
      : undefined;
  return (
    <Table.Tr style={click ? { cursor: "pointer" } : undefined} onClick={click}>
      {selecting && (
        <Table.Td>
          <Tick row={row} selected={selected} onSelect={onSelect} />
        </Table.Td>
      )}
      <Table.Td style={{ whiteSpace: "nowrap" }}>
        {formatDay(entry.date, i18n.language)}
        <ShiftMark entry={entry} />
      </Table.Td>
      <Table.Td>
        {entry.transferId && <TransferBadge leg={entry.transferLeg} />}
        {entry.compensationId && <CompensationBadge />}
        {entry.split && <SplitBadge entry={entry} />}
        {entry.description}
        <ProjectBadge name={row.project} />
      </Table.Td>
      <Table.Td>
        <CategoryLabel row={row} />
      </Table.Td>
      <Table.Td style={{ whiteSpace: "nowrap" }}>{row.sub}</Table.Td>
      <Table.Td>
        <Amount row={row} bookCurrency={bookCurrency} />
      </Table.Td>
      <Table.Td>
        <RunningBalance entry={entry} />
      </Table.Td>
      <Table.Td onClick={selecting ? undefined : (e) => e.stopPropagation()}>
        {/* A compensation has nothing to reconcile. */}
        {!entry.compensationId && (
          <Status
            reconciled={entry.reconciled}
            canEdit={canEdit && !selecting}
            onToggle={() => onReconcile(entry.id, !entry.reconciled)}
          />
        )}
      </Table.Td>
    </Table.Tr>
  );
});

/** An entry as a card, for narrow screens. */
const CardEntry = memo(function CardEntry({
  row,
  bookCurrency,
  canEdit,
  onReconcile,
  onOpen,
  selected,
  selecting,
  onSelect,
}: EntryViewProps) {
  const { i18n } = useTranslation();
  const { entry } = row;
  return (
    <Paper withBorder radius="md" p="xs">
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Tick row={row} selected={selected} onSelect={onSelect} />
        <UnstyledButton
          style={{ flex: 1, minWidth: 0 }}
          disabled={selecting ? selected === undefined : !canEdit}
          onClick={() => (selecting ? onSelect(entry.id) : onOpen(entry))}
        >
          <Text size="sm" fw={500} truncate>
            {entry.transferId && <TransferBadge leg={entry.transferLeg} />}
            {entry.compensationId && <CompensationBadge />}
            {entry.split && <SplitBadge entry={entry} />}
            {entry.description || row.sub}
            <ProjectBadge name={row.project} />
          </Text>
          <Text size="xs" c="dimmed" truncate>
            {[
              formatDay(entry.date, i18n.language) + shiftText(entry, i18n.language),
              entry.description ? `${row.category} › ${row.sub}` : row.category,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </UnstyledButton>
        <Stack gap={4} align="flex-end">
          <Amount row={row} bookCurrency={bookCurrency} />
          <RunningBalance entry={entry} size="xs" />
          {!entry.compensationId && (
            <Status
              reconciled={entry.reconciled}
              canEdit={canEdit && !selecting}
              onToggle={() => onReconcile(entry.id, !entry.reconciled)}
            />
          )}
        </Stack>
      </Group>
    </Paper>
  );
});

/**
 * A budget line: what a category's grid amount still expects at the end of a
 * month, on the budget's account. It is computed, never edited; reconciling it
 * lets that go and sets the line to 0.
 */
interface MonthEndViewProps {
  line: MonthEnd;
  category: string;
  account: string;
  bookCurrency: string;
  canEdit: boolean;
  /** The table has a column of tick boxes; a budget line has none. */
  selecting: boolean;
  onSettle: (line: MonthEnd, reconciled: boolean) => void;
}

function MonthEndAmount({ line, bookCurrency }: Pick<MonthEndViewProps, "line" | "bookCurrency">) {
  const { t } = useTranslation();
  const formatAmount = useMoney();
  return (
    <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
      <Text size="sm" fw={600} c={line.reconciled ? "dimmed" : undefined}>
        {formatAmount(line.amount, line.currency)}
      </Text>
      {line.currency !== bookCurrency && !line.reconciled && (
        <Text size="xs" c="dimmed">
          {formatAmount(line.bookAmount, bookCurrency)}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        {t("journal.plannedShort", {
          planned: formatAmount(line.plannedAmount, line.currency),
        })}
      </Text>
      {line.reconciled && Number(line.unused) !== 0 && (
        <Text size="xs" c="dimmed">
          {t("journal.monthEndLetGo", { amount: formatAmount(line.unused, bookCurrency) })}
        </Text>
      )}
      {Number(line.over) !== 0 && (
        <Text size="xs" c="dimmed">
          {t("journal.monthEndOver", { amount: formatAmount(line.over, bookCurrency) })}
        </Text>
      )}
    </div>
  );
}

function MonthEndStatus({
  line,
  canEdit,
  onSettle,
}: Pick<MonthEndViewProps, "line" | "canEdit" | "onSettle">) {
  return (
    <Status
      reconciled={line.reconciled}
      canEdit={canEdit}
      onToggle={() => onSettle(line, !line.reconciled)}
    />
  );
}

const MonthEndTableRow = memo(function MonthEndTableRow(props: MonthEndViewProps) {
  const { t, i18n } = useTranslation();
  const { line } = props;
  return (
    <Table.Tr bg="var(--mantine-color-default-hover)" title={t("journal.monthEndHint")}>
      {props.selecting && <Table.Td />}
      <Table.Td style={{ whiteSpace: "nowrap" }}>{formatDay(line.date, i18n.language)}</Table.Td>
      <Table.Td>
        <Group gap={6} wrap="nowrap">
          <Badge size="xs" variant="light" color="gray" style={{ overflow: "visible" }}>
            {t("journal.monthEndBadge")}
          </Badge>
          <Text size="sm" fs="italic" span>
            {t("journal.monthEnd")}
          </Text>
        </Group>
      </Table.Td>
      <Table.Td>
        <Text size="sm" span style={{ whiteSpace: "nowrap" }}>
          {props.category}
        </Text>
      </Table.Td>
      <Table.Td>{t("journal.monthEnd")}</Table.Td>
      <Table.Td>
        <MonthEndAmount line={line} bookCurrency={props.bookCurrency} />
      </Table.Td>
      {/* A budget line is not in the account's balance. */}
      <Table.Td />
      <Table.Td>
        <MonthEndStatus line={line} canEdit={props.canEdit} onSettle={props.onSettle} />
      </Table.Td>
    </Table.Tr>
  );
});

const MonthEndCard = memo(function MonthEndCard(props: MonthEndViewProps) {
  const { t, i18n } = useTranslation();
  const { line } = props;
  return (
    <Paper radius="md" p="xs" bg="var(--mantine-color-default-hover)">
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text size="sm" fw={500} fs="italic" truncate>
            {t("journal.monthEnd")} · {props.category}
          </Text>
          <Text size="xs" c="dimmed" truncate>
            {[formatDay(line.date, i18n.language), props.account].filter(Boolean).join(" · ")}
          </Text>
        </div>
        <Stack gap={4} align="flex-end">
          <MonthEndAmount line={line} bookCurrency={props.bookCurrency} />
          <MonthEndStatus line={line} canEdit={props.canEdit} onSettle={props.onSettle} />
        </Stack>
      </Group>
    </Paper>
  );
});

/**
 * "New entry", with an arrow that lists the descriptions most used lately:
 * picking one starts a new entry from the latest one, dated today.
 */
function NewEntryButton({
  bookId,
  accountId,
  disabled,
  canTransfer,
  canCompensate,
  compact,
  onOpen,
  onTransfer,
  onCompensate,
  onSplit,
}: {
  bookId: string;
  /** The account a new entry starts on: the journal's. */
  accountId: string | null;
  /** No entry can be made yet: the button itself waits. */
  disabled: boolean;
  canTransfer: boolean;
  canCompensate: boolean;
  compact: boolean;
  onOpen: (draft: Draft) => void;
  onTransfer: () => void;
  onCompensate: () => void;
  onSplit: () => void;
}) {
  const { t } = useTranslation();
  const formatAmount = useMoney();
  const [opened, setOpened] = useState(false);
  const frequent = useFrequent(bookId, opened);
  return (
    <Group gap={0} wrap="nowrap">
      {compact ? (
        <ActionIcon
          size="md"
          aria-label={t("journal.newEntry")}
          disabled={disabled}
          style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
          onClick={() => onOpen(emptyDraft(accountId))}
        >
          +
        </ActionIcon>
      ) : (
        <Button
          size="xs"
          disabled={disabled}
          style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
          onClick={() => onOpen(emptyDraft(accountId))}
        >
          {t("journal.newEntry")}
        </Button>
      )}
      <Menu opened={opened} onChange={setOpened} position="bottom-end" width={340} withinPortal>
        <Menu.Target>
          <ActionIcon
            size={compact ? "md" : 30}
            disabled={disabled && !canCompensate}
            aria-label={t("journal.newMenu")}
            title={t("journal.newMenu")}
            style={{
              borderTopLeftRadius: 0,
              borderBottomLeftRadius: 0,
              borderLeft: "1px solid var(--mantine-color-blue-3)",
            }}
          >
            ▾
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item disabled={!canTransfer} onClick={onSplit} leftSection="⑂">
            {t("split.new")}
          </Menu.Item>
          <Menu.Item disabled={!canTransfer} onClick={onTransfer} leftSection="⇄">
            {t("transfer.new")}
          </Menu.Item>
          <Menu.Item disabled={!canCompensate} onClick={onCompensate} leftSection="±">
            {t("compensation.new")}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Label>{t("journal.frequentHint")}</Menu.Label>
          {frequent.isPending && <Menu.Item disabled>…</Menu.Item>}
          {frequent.data?.length === 0 && <Menu.Item disabled>{t("journal.noFrequent")}</Menu.Item>}
          {frequent.data?.map(({ entry, uses }) => (
            <Menu.Item
              key={entry.id}
              onClick={() => onOpen(draftOf(entry, "duplicate"))}
              rightSection={
                <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>
                  {formatAmount(entry.amount, entry.currency)}
                </Text>
              }
            >
              <Text size="sm" truncate title={t("journal.uses", { count: uses })}>
                {entry.description}
              </Text>
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}

/** The day before today, as "2026-11-21". */
function yesterday(): string {
  const day = new Date(`${today()}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function Journal({
  bookId,
  bookCurrency,
  canEdit,
}: {
  bookId: string;
  bookCurrency: string;
  canEdit: boolean;
}) {
  const { t, i18n } = useTranslation();
  const reference = useReference(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const change = useJournalChange(bookId);
  const isMobile = useMediaQuery("(max-width: 48em)", false, { getInitialValueInEffect: false });

  const [months, setMonths] = useState<Months>(defaultMonths);
  // One account at a time; the first one until a choice is made. The last choice
  // is kept per book for the next window, but windows do not follow each other, so
  // that two journals can show two accounts side by side.
  const accountKey = `cash-scout:journal-account:${bookId}`;
  const readAccount = (): string | null => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(accountKey) ?? "null");
      return typeof value === "string" ? value : null;
    } catch {
      return null;
    }
  };
  const [chosenAccount, setChosenAccount] = useState<{ key: string; id: string | null }>(() => ({
    key: accountKey,
    id: readAccount(),
  }));
  const storedAccount = chosenAccount.key === accountKey ? chosenAccount.id : readAccount();
  const setAccountId = useCallback(
    (id: string) => {
      localStorage.setItem(accountKey, JSON.stringify(id));
      setChosenAccount({ key: accountKey, id });
    },
    [accountKey],
  );
  const { accounts, error: balancesError } = useJournalAccounts(
    bookId,
    reference.data,
    storedAccount,
  );
  const accountId =
    accounts.find((a) => a.id === storedAccount)?.id ??
    accounts.find((a) => !a.archived)?.id ??
    accounts[0]?.id ??
    null;
  const [subCategories, setSubCategories] = useState<Set<string> | null>(null);
  const [status, setStatus] = useState<"all" | "true" | "false" | "compensations">("all");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [showBudgetLines, setShowBudgetLines] = useState(true);
  const [search, setSearch] = useState("");
  const [q] = useDebouncedValue(search, 300);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** Changes on each opening, so that the form starts again from its draft. */
  const [formKey, setFormKey] = useState(0);
  const open = useCallback((next: Draft) => {
    setDraft(next);
    setFormKey((key) => key + 1);
  }, []);
  /** The transfer being created (no id) or edited, in its own form. */
  const [transfer, setTransfer] = useState<{ id?: string } | null>(null);
  const openTransfer = useCallback((id?: string) => {
    setTransfer({ id });
    setFormKey((key) => key + 1);
  }, []);

  /** The compensation being created (no id) or edited, in its own form. */
  const [compensation, setCompensation] = useState<{
    id?: string;
    from?: CompensationDraft;
  } | null>(null);
  const openCompensation = useCallback((id?: string, from?: CompensationDraft) => {
    setCompensation({ id, from });
    setFormKey((key) => key + 1);
  }, []);

  /** The split being created (no id) or edited, in its own form. */
  const [splitting, setSplitting] = useState<{ id?: string; from?: SplitDraft } | null>(null);
  const openSplit = useCallback((id?: string, from?: SplitDraft) => {
    setDraft(null);
    setSplitting({ id, from });
    setFormKey((key) => key + 1);
  }, []);

  /** While selecting, the entries unticked: what is filtered starts ticked. */
  const [unticked, setUnticked] = useState<Set<string> | null>(null);
  const selecting = unticked !== null;
  const onSelect = useCallback(
    (id: string) =>
      setUnticked((current) => {
        if (!current) return current;
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );

  // Newest first, so that the latest entries are the ones loaded; shown oldest first.
  const list = useJournal(
    bookId,
    {
      months: months ? [...months].join(",") : undefined,
      accountId: accountId ?? undefined,
      compensations: status === "compensations" ? "true" : undefined,
      subCategoryIds: subCategories ? [...subCategories].join(",") : undefined,
      projectId: projectId ?? undefined,
      reconciled: status === "all" || status === "compensations" ? undefined : status,
      q: q || undefined,
      limit: LOAD_LIMIT,
      offset: 0,
    },
    // Not before the account is known.
    accountId !== null || (reference.data !== undefined && accounts.length === 0),
  );

  const projects = useProjects(bookId);
  const projectNames = useMemo(
    () => new Map((projects.data?.projects ?? []).map((p) => [p.id, p.name])),
    [projects.data],
  );
  const rows = useMemo(
    () =>
      list.data && reference.data
        ? toRows(list.data.entries, reference.data, i18n.language, projectNames)
        : [],
    [list.data, reference.data, i18n.language, projectNames],
  );
  // The budget lines: of the years the period reaches, and of the last two, whatever the
  // period, so that a past line left unreconciled is always reported.
  const monthsWithEntries = useMonths(bookId);
  const start = useYearStart(bookId);
  const thisYear = yearOf(today(), start);
  const years = [
    ...new Set([
      thisYear - 1,
      thisYear,
      ...(months ? [...months] : (monthsWithEntries.data ?? []).map((m) => m.month)).map((m) =>
        yearOf(m, start),
      ),
    ]),
  ].sort();
  const monthEnds = useMonthEnds(bookId, years);
  const { mutate: settleMonth } = useSettle(bookId);
  // What is past and not reconciled, whatever the filters: to be dealt with by hand.
  const overdue = useJournal(bookId, {
    to: yesterday(),
    reconciled: "false",
    limit: LOAD_LIMIT,
    offset: 0,
  });
  const onSettle = useCallback(
    (line: MonthEnd, reconciled: boolean) =>
      settleMonth({
        categoryId: line.categoryId,
        year: line.year,
        month: line.month,
        reconciled,
      }),
    [settleMonth],
  );
  const { mutate } = change;
  const onReconcile = useCallback(
    (id: string, reconciled: boolean) => mutate({ action: "reconcile", ids: [id], reconciled }),
    [mutate],
  );
  // A side of a transfer or a compensation, or a part of a split, opens the whole.
  const onOpen = useCallback(
    (entry: Entry) => {
      if (entry.transferId) openTransfer(entry.transferId);
      else if (entry.compensationId) openCompensation(entry.compensationId);
      else if (entry.splitId) openSplit(entry.splitId);
      else open(draftOf(entry, "edit"));
    },
    [open, openTransfer, openCompensation, openSplit],
  );

  // The filters stay above the table; its header sticks just under them.
  const { ref: toolbarRef, height: toolbarHeight } = useElementSize();

  // On the period holding today, bring the today line into view once.
  const todayRef = useRef<HTMLElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!scrolled.current && list.data && reference.data) {
      scrolled.current = true;
      todayRef.current?.scrollIntoView({ block: "center" });
    }
  });
  // The "Today" button: back to the today line, first showing the period that holds it.
  const [goingToToday, setGoingToToday] = useState(false);
  useEffect(() => {
    if (goingToToday && list.data && !list.isPlaceholderData && todayRef.current) {
      todayRef.current.scrollIntoView({ block: "center" });
      setGoingToToday(false);
    }
  });
  // The "Chart" button: down to the account chart under the list.
  const chartRef = useRef<HTMLDivElement>(null);
  const goToChart = () => chartRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const goToToday = () => {
    if (!containsToday(months)) setMonths(defaultMonths());
    setGoingToToday(true);
  };

  if (reference.error) return <ErrorAlert error={reference.error} />;
  if (!reference.data) return null;
  const ref = reference.data;

  const entries = list.data?.entries ?? [];
  const total = list.data?.total ?? 0;
  const tickable = entries.filter((e) => !e.compensationId);
  const ticked = unticked ? tickable.filter((e) => !unticked.has(e.id)) : [];
  const truncated = total > entries.length;
  const byMonth = new Map<string, Row[]>();
  for (const row of rows) {
    const month = budgetMonth(row.entry.date, row.entry.monthShifted);
    const inMonth = byMonth.get(month);
    if (inMonth) inMonth.push(row);
    else byMonth.set(month, [row]);
  }

  // The budget lines follow the journal's filters, except the search, which looks in
  // descriptions they do not have.
  const categoryOf = new Map(ref.categories.map((c) => [c.id, c]));
  const accountName = new Map(ref.accounts.map((a) => [a.id, nameOf(a.names)]));
  const subsOfCategory = new Map<string, string[]>();
  for (const sub of ref.subCategories) {
    subsOfCategory.set(sub.categoryId, [...(subsOfCategory.get(sub.categoryId) ?? []), sub.id]);
  }
  const linesByMonth = new Map<string, MonthEnd[]>();
  for (const line of monthEnds.data ?? []) {
    const month = line.date.slice(0, 7);
    if (
      !showBudgetLines ||
      q ||
      (months && !months.has(month)) ||
      (accountId && line.accountId !== accountId) ||
      (status !== "all" && String(line.reconciled) !== status) ||
      // A budget line belongs to no project.
      projectId ||
      (subCategories && !subsOfCategory.get(line.categoryId)?.some((id) => subCategories.has(id)))
    ) {
      continue;
    }
    linesByMonth.set(month, [...(linesByMonth.get(month) ?? []), line]);
  }
  const monthKeys = [...new Set([...byMonth.keys(), ...linesByMonth.keys()])].sort();
  const hasLines = linesByMonth.size > 0;
  const monthEndProps = (line: MonthEnd): MonthEndViewProps => ({
    line,
    category: nameOf(categoryOf.get(line.categoryId)?.names ?? {}),
    account: accountName.get(line.accountId) ?? "",
    bookCurrency,
    canEdit: canEdit && !selecting,
    selecting,
    onSettle,
  });
  // Past entries and budget lines that are still forecasts, by account; the
  // alert tells those of the account shown, the account picker the others.
  const overdueLines = (monthEnds.data ?? []).filter(
    (line) => !line.reconciled && Number(line.amount) !== 0 && line.date < today(),
  );
  const overdueEntries = overdue.data?.entries ?? [];
  const overdueByAccount = new Map<string, number>();
  for (const { accountId: id } of [...overdueEntries, ...overdueLines]) {
    overdueByAccount.set(id, (overdueByAccount.get(id) ?? 0) + 1);
  }
  const overdueCount = accountId ? (overdueByAccount.get(accountId) ?? 0) : 0;
  const overdueMonths = new Set([
    ...overdueEntries
      .filter((e) => e.accountId === accountId)
      .map((e) => budgetMonth(e.date, e.monthShifted)),
    ...overdueLines.filter((l) => l.accountId === accountId).map((l) => l.date.slice(0, 7)),
  ]);
  // Only on a period holding today: elsewhere every entry is on the same side.
  const dividerAfter = containsToday(months) ? lastPastIndex(rows) : -1;
  const dividerId = rows[dividerAfter]?.entry.id;
  /** Months drawn at once: a short period, or the one holding the today line. */
  const eager = (inMonth: Row[]) =>
    monthKeys.length <= 2 || inMonth.some((row) => row.entry.id === dividerId);

  const canAdd =
    ref.accounts.some((a) => !a.archived) && ref.subCategories.some((s) => !s.archived);
  const canCompensate = ref.subCategories.filter((s) => !s.archived).length > 1;
  const activeFilters = [
    subCategories,
    status !== "all" ? status : null,
    projectId,
    !showBudgetLines,
    search.trim(),
  ].filter(Boolean).length;

  const entryProps = (row: Row): EntryViewProps => ({
    row,
    bookCurrency,
    canEdit,
    onReconcile,
    onOpen,
    selected: unticked && !row.entry.compensationId ? !unticked.has(row.entry.id) : undefined,
    selecting,
    onSelect,
  });

  const filterProjects = (projects.data?.projects ?? [])
    .map((p) => ({ value: p.id, label: p.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const moreFilters = (
    <>
      <TextInput
        size="xs"
        aria-label={t("journal.search")}
        placeholder={t("journal.search")}
        w={isMobile ? undefined : 200}
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />
      <CategoryFilter
        reference={ref}
        value={subCategories}
        onChange={setSubCategories}
        fullWidth={isMobile}
      />
      <Select
        size="xs"
        aria-label={t("journal.status")}
        allowDeselect={false}
        w={isMobile ? undefined : 150}
        data={[
          { value: "all", label: t("journal.allStatuses") },
          { value: "true", label: t("journal.reconciledShort") },
          { value: "false", label: t("journal.forecasts") },
          { value: "compensations", label: t("compensation.all") },
        ]}
        value={status}
        onChange={(value) => value && setStatus(value as typeof status)}
      />
      {filterProjects.length > 0 && (
        <Select
          size="xs"
          aria-label={t("project.one")}
          placeholder={t("project.all")}
          clearable
          searchable
          w={isMobile ? undefined : 180}
          data={filterProjects}
          value={projectId}
          onChange={setProjectId}
        />
      )}
      {status !== "compensations" && (
        <Switch
          size="xs"
          label={t("journal.budgetLines")}
          checked={showBudgetLines}
          onChange={(e) => setShowBudgetLines(e.currentTarget.checked)}
        />
      )}
      <Button
        size="xs"
        variant="subtle"
        disabled={activeFilters === 0}
        onClick={() => {
          setSubCategories(null);
          setStatus("all");
          setProjectId(null);
          setShowBudgetLines(true);
          setSearch("");
        }}
      >
        {t("journal.clearFilters")}
      </Button>
    </>
  );

  const columns = selecting ? 8 : 7;

  const accountPicker = (
    <AccountPicker
      accounts={accounts}
      overdue={overdueByAccount}
      value={accountId}
      onChange={(id) => {
        setAccountId(id);
        setUnticked(null);
      }}
      fullWidth={isMobile}
    />
  );

  const selectButton = canEdit && (
    <Button
      size="xs"
      variant={selecting ? "light" : "default"}
      onClick={() => {
        setUnticked(selecting ? null : new Set());
        // On a phone the filters would leave no room for the entries.
        if (isMobile) setFiltersOpen(false);
      }}
    >
      {t("journal.bulk.select")}
    </Button>
  );

  const top = (
    <Stack gap="xs" pb={6}>
      {isMobile ? (
        <Stack gap={6}>
          {accountPicker}
          <PeriodPicker bookId={bookId} value={months} onChange={setMonths} fullWidth={isMobile} />
          <Group gap={6} wrap="nowrap">
            <Button size="xs" variant="default" onClick={goToToday}>
              {t("journal.goToToday")}
            </Button>
            {status !== "compensations" && (
              <Button size="xs" variant="default" onClick={goToChart}>
                {t("journal.goToChart")}
              </Button>
            )}
            <Button
              size="xs"
              variant={activeFilters > 0 || filtersOpen ? "filled" : "default"}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              {activeFilters > 0
                ? `${t("journal.filters")} (${activeFilters})`
                : t("journal.filters")}
            </Button>
            {canEdit && (
              <NewEntryButton
                bookId={bookId}
                accountId={accountId}
                disabled={!canAdd}
                canTransfer={canAdd}
                canCompensate={canCompensate}
                compact={true}
                onOpen={open}
                onTransfer={() => openTransfer()}
                onCompensate={() => openCompensation()}
                onSplit={() => openSplit()}
              />
            )}
          </Group>
          <Collapse expanded={filtersOpen}>
            <Stack gap={6}>
              {moreFilters}
              {selectButton}
            </Stack>
          </Collapse>
        </Stack>
      ) : (
        <Group gap={6} wrap="wrap">
          {accountPicker}
          <PeriodPicker bookId={bookId} value={months} onChange={setMonths} fullWidth={isMobile} />
          <Button size="xs" variant="default" onClick={goToToday}>
            {t("journal.goToToday")}
          </Button>
          {status !== "compensations" && (
            <Button size="xs" variant="default" onClick={goToChart}>
              {t("journal.goToChart")}
            </Button>
          )}
          <Button
            size="xs"
            variant={activeFilters > 0 || filtersOpen ? "filled" : "default"}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            {activeFilters > 0
              ? `${t("journal.filters")} (${activeFilters})`
              : t("journal.filters")}
          </Button>
          {selectButton}
          {canEdit && (
            <NewEntryButton
              bookId={bookId}
              accountId={accountId}
              disabled={!canAdd}
              canTransfer={canAdd}
              canCompensate={canCompensate}
              compact={false}
              onOpen={open}
              onTransfer={() => openTransfer()}
              onCompensate={() => openCompensation()}
              onSplit={() => openSplit()}
            />
          )}
        </Group>
      )}
      {!isMobile && (
        <Collapse expanded={filtersOpen}>
          <Group gap="xs">{moreFilters}</Group>
        </Collapse>
      )}
      {selecting && (
        <BulkBar
          reference={ref}
          bookId={bookId}
          entries={tickable}
          selected={ticked}
          // Not on what a filter being typed or loaded is about to replace.
          busy={change.isPending || list.isPlaceholderData || search !== q}
          onAll={(on) => setUnticked(new Set(on ? [] : tickable.map((e) => e.id)))}
          onChange={(next) => change.mutate(next, { onSuccess: () => setUnticked(null) })}
          onClose={() => setUnticked(null)}
        />
      )}
      {canEdit && !canAdd && <Text c="dimmed">{t("journal.needsReference")}</Text>}
      <ErrorAlert error={list.error ?? change.error ?? monthEnds.error ?? balancesError} />
      {overdueCount > 0 && (
        <Alert color="orange" variant="light" py={6}>
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Text size="sm">{t("journal.overdue", { count: overdueCount })}</Text>
            <Button
              size="compact-xs"
              variant="default"
              onClick={() => {
                setMonths(overdueMonths);
                setStatus("false");
                setProjectId(null);
                setSubCategories(null);
                setSearch("");
              }}
            >
              {t("journal.overdueShow")}
            </Button>
          </Group>
        </Alert>
      )}
      {truncated && (
        <Text size="xs" c="dimmed">
          {t("journal.truncated", { shown: entries.length, total })}
        </Text>
      )}
    </Stack>
  );

  return (
    <Stack gap={0}>
      <div
        ref={toolbarRef}
        style={{
          position: "sticky",
          top: "var(--app-shell-header-height, 0px)",
          zIndex: 3,
          background: "var(--mantine-color-body)",
        }}
      >
        {top}
      </div>
      {list.data && entries.length === 0 && !hasLines && (
        <Text c="dimmed">{t("journal.empty")}</Text>
      )}

      {(entries.length > 0 || hasLines) && isMobile && (
        <Stack gap="lg">
          {monthKeys.map((month, monthIndex) => {
            const inMonth = byMonth.get(month) ?? [];
            const ends = linesByMonth.get(month) ?? [];
            return (
              <CardMonth
                key={month}
                eager={eager(inMonth)}
                count={inMonth.length + ends.length}
                header={
                  <div>
                    <Title order={4}>{formatMonth(month, i18n.language)}</Title>
                    {inMonth.length > 0 && !(truncated && monthIndex === 0) && (
                      <MonthTotals rows={inMonth} bookCurrency={bookCurrency} />
                    )}
                  </div>
                }
              >
                {() =>
                  inMonth
                    .map((row) => (
                      <Fragment key={row.entry.id}>
                        <CardEntry {...entryProps(row)} />
                        {row.entry.id === dividerId && (
                          <div ref={todayRef as Ref<HTMLDivElement>}>
                            <TodayDivider />
                          </div>
                        )}
                      </Fragment>
                    ))
                    .concat(
                      ends.map((line) => (
                        <MonthEndCard
                          key={`end-${line.categoryId}-${line.month}`}
                          {...monthEndProps(line)}
                        />
                      )),
                    )
                }
              </CardMonth>
            );
          })}
        </Stack>
      )}

      {(entries.length > 0 || hasLines) && !isMobile && (
        <Table
          highlightOnHover
          verticalSpacing={3}
          horizontalSpacing="xs"
          fz="sm"
          stickyHeader
          stickyHeaderOffset={`calc(var(--app-shell-header-height, 0px) + ${toolbarHeight}px)`}
        >
          <Table.Thead>
            <Table.Tr style={{ whiteSpace: "nowrap" }}>
              {selecting && <Table.Th w={32} />}
              <Table.Th w={64}>{t("journal.date")}</Table.Th>
              <Table.Th>{t("journal.description")}</Table.Th>
              <Table.Th>{t("journal.category")}</Table.Th>
              <Table.Th>{t("journal.subCategory")}</Table.Th>
              <Table.Th ta="right">{t("journal.amount")}</Table.Th>
              <Table.Th ta="right">{t("journal.runningBalance")}</Table.Th>
              <Table.Th w={96}>{t("journal.status")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          {monthKeys.map((month, monthIndex) => {
            const inMonth = byMonth.get(month) ?? [];
            const ends = linesByMonth.get(month) ?? [];
            return (
              <TableMonth
                key={month}
                eager={eager(inMonth)}
                count={inMonth.length + ends.length}
                columns={columns}
                header={
                  <Table.Tr bg="var(--mantine-color-default-hover)">
                    <Table.Td colSpan={columns} py={4}>
                      <Group justify="space-between" wrap="wrap">
                        <Text size="sm" fw={700}>
                          {formatMonth(month, i18n.language)}
                        </Text>
                        {inMonth.length > 0 && !(truncated && monthIndex === 0) && (
                          <MonthTotals rows={inMonth} bookCurrency={bookCurrency} />
                        )}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                }
              >
                {() =>
                  inMonth
                    .map((row) => (
                      <Fragment key={row.entry.id}>
                        <TableEntry {...entryProps(row)} />
                        {row.entry.id === dividerId && (
                          <Table.Tr ref={todayRef as Ref<HTMLTableRowElement>}>
                            <Table.Td colSpan={columns}>
                              <TodayDivider />
                            </Table.Td>
                          </Table.Tr>
                        )}
                      </Fragment>
                    ))
                    .concat(
                      ends.map((line) => (
                        <MonthEndTableRow
                          key={`end-${line.categoryId}-${line.month}`}
                          {...monthEndProps(line)}
                        />
                      )),
                    )
                }
              </TableMonth>
            );
          })}
        </Table>
      )}

      {/* Compensations move no balance. */}
      {status !== "compensations" && (
        <div
          ref={chartRef}
          style={{
            scrollMarginTop: `calc(var(--app-shell-header-height, 0px) + ${toolbarHeight}px)`,
          }}
        >
          <AccountChart bookId={bookId} reference={ref} accountId={accountId} />
        </div>
      )}

      <Modal
        size="lg"
        opened={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? t("journal.editEntry") : t("journal.newEntry")}
      >
        {draft && (
          <EntryForm
            key={formKey}
            bookId={bookId}
            bookCurrency={bookCurrency}
            reference={ref}
            initial={draft}
            onClose={() => setDraft(null)}
            onDuplicate={open}
            onSplit={(from) => openSplit(undefined, from)}
          />
        )}
      </Modal>

      <Modal
        size="xl"
        opened={splitting !== null}
        onClose={() => setSplitting(null)}
        title={splitting?.id ? t("split.edit") : t("split.new")}
      >
        {splitting && (
          <SplitForm
            key={formKey}
            bookId={bookId}
            bookCurrency={bookCurrency}
            reference={ref}
            splitId={splitting.id}
            from={splitting.from}
            onClose={() => setSplitting(null)}
            onDuplicate={(from) => openSplit(undefined, from)}
          />
        )}
      </Modal>

      <Modal
        size="lg"
        opened={transfer !== null}
        onClose={() => setTransfer(null)}
        title={transfer?.id ? t("transfer.edit") : t("transfer.new")}
      >
        {transfer && (
          <TransferForm
            key={formKey}
            bookId={bookId}
            bookCurrency={bookCurrency}
            reference={ref}
            transferId={transfer.id}
            onClose={() => setTransfer(null)}
          />
        )}
      </Modal>

      <Modal
        size="lg"
        opened={compensation !== null}
        onClose={() => setCompensation(null)}
        title={compensation?.id ? t("compensation.edit") : t("compensation.new")}
      >
        {compensation && (
          <CompensationForm
            key={formKey}
            bookId={bookId}
            bookCurrency={bookCurrency}
            reference={ref}
            compensationId={compensation.id}
            from={compensation.from}
            accountId={accountId}
            onClose={() => setCompensation(null)}
            onDuplicate={(from) => openCompensation(undefined, from)}
          />
        )}
      </Modal>
    </Stack>
  );
}
