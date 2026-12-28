import {
  formatMoney,
  labelTree,
  parseAmount,
  type LabelCell,
  type LabelTree,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Switch,
  Table,
  Text,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDate, today, useJournal, type JournalFilters } from "../journal";
import { useMonthNames } from "../options";
import { useLabelGrid, useProjects } from "../projects";
import { useNameOf, useReference } from "../reference";
import { yearLabel, yearMonth, yearMonths, yearOf, useYearStart } from "../yearStart";
import { cx, negative, useAmount, useRounded } from "./Dashboard";
import classes from "./Dashboard.module.css";

const PAGE_SIZE = 500;
/** The row adding up the ticked labels. */
const TICKED = "ticked";

/** A half away from zero, for the averages. */
const divide = (total: bigint, months: number) => {
  const by = BigInt(months);
  return (total * 2n + (total < 0n ? -by : by)) / (2n * by);
};

interface Row {
  key: string;
  depth: number;
  name: string;
  amounts: bigint[];
  /** The labels and sub-categories whose entries the row adds up. */
  labelIds: string[];
  subCategoryIds?: string[];
  /** Folds what is under the row, when there is something. */
  foldable: boolean;
}

/** A cell picked: the row, and the column (-1: the total). */
interface Selection {
  key: string;
  column: number;
}

/** The labels of a book as a grid, by year or by month (online help: Labels). */
export function LabelGrid({
  bookId,
  bookCurrency,
  onOpen,
}: {
  bookId: string;
  bookCurrency: string;
  onOpen: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const reference = useReference(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const grid = useLabelGrid(bookId);
  const projects = useProjects(bookId);
  const start = useYearStart(bookId);
  const monthNames = useMonthNames("short", start);
  const [rounded, setRounded] = useRounded();
  const amount = useAmount(bookCurrency, rounded);
  const [unit, setUnit] = useLocalStorage<string>({
    key: "cash-scout:labels-unit",
    defaultValue: "year",
    getInitialValueInEffect: false,
  });
  const nowYear = yearOf(today(), start);
  const nowMonth = today().slice(0, 7);
  const [year, setYear] = useState<number | null>(null);
  const shownYear = year ?? nowYear;
  const [archived, setArchived] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [selection, setSelection] = useState<Selection | null>(null);

  const error = reference.error ?? grid.error ?? projects.error;
  if (error) return <Alert color="red">{t("common.error", { message: error.message })}</Alert>;
  if (!reference.data || !grid.data || !projects.data) return <Loader />;

  const monthly = unit === "month";
  const subs = new Map(reference.data.subCategories.map((s) => [s.id, s]));
  const categories = new Map(reference.data.categories.map((c) => [c.id, c]));
  const cells = grid.data.cells.map((c) => ({
    ...c,
    year: yearOf(`${c.month}-01`, start),
    minor: parseAmount(c.total, bookCurrency).minor,
  }));

  // The columns: the years from the first to the last holding a label, or a year's months.
  const held = cells.map((c) => c.year);
  const first = held.length > 0 ? Math.min(...held) : nowYear;
  const years = Array.from({ length: Math.max(nowYear, ...held) - first + 1 }, (_, i) => first + i);
  const months = yearMonths(shownYear, start);
  const columns = monthly ? months.length : years.length;
  // After the periods: the total, then what the average is made of.
  const TOTAL = columns;
  const ELAPSED = columns + 1;
  const elapsed = monthly
    ? 12
    : (nowYear - first) * 12 + yearMonths(nowYear, start).indexOf(nowMonth) + 1;
  const columnsOf = (cell: (typeof cells)[number]) => {
    if (monthly) {
      const at = months.indexOf(cell.month);
      return at < 0 ? [] : [at, TOTAL, ELAPSED];
    }
    return [cell.year - first, TOTAL, ...(cell.month <= nowMonth ? [ELAPSED] : [])];
  };

  const shownCells = cells.filter((c) => columnsOf(c).length > 0);
  const treeOf = (labelIds: ReadonlySet<string>) => {
    const own: LabelCell[] = shownCells
      .filter((c) => c.projectIds.some((id) => labelIds.has(id)))
      .map((c) => ({
        categoryId: subs.get(c.subCategoryId)?.categoryId ?? "",
        subCategoryId: c.subCategoryId,
        columns: columnsOf(c),
        total: c.minor,
      }));
    return own.length === 0 ? null : labelTree(own, columns + 2, TOTAL);
  };

  const rows: Row[] = [];
  const addRows = (id: string, name: string, labelIds: string[], tree: LabelTree) => {
    rows.push({ key: id, depth: 0, name, amounts: tree.amounts, labelIds, foldable: true });
    if (!open.has(id)) return;
    for (const category of tree.categories) {
      const key = `${id}/${category.id}`;
      rows.push({
        key,
        depth: 1,
        name: nameOf(categories.get(category.id)?.names ?? {}),
        amounts: category.amounts,
        labelIds,
        subCategoryIds: category.subCategories.map((s) => s.id),
        foldable: true,
      });
      if (!open.has(key)) continue;
      for (const sub of category.subCategories) {
        rows.push({
          key: `${key}/${sub.id}`,
          depth: 2,
          name: nameOf(subs.get(sub.id)?.names ?? {}),
          amounts: sub.amounts,
          labelIds,
          subCategoryIds: [sub.id],
          foldable: false,
        });
      }
    }
  };
  const labels = projects.data.projects
    .filter((p) => archived || !p.archived)
    .sort((a, b) => a.name.localeCompare(b.name, i18n.language));
  for (const label of labels) {
    const tree = treeOf(new Set([label.id]));
    if (tree) addRows(label.id, label.name, [label.id], tree);
  }
  const tickedIds = labels.filter((l) => ticked.has(l.id)).map((l) => l.id);
  const tickedTree = tickedIds.length > 0 ? treeOf(new Set(tickedIds)) : null;
  if (tickedTree) addRows(TICKED, t("project.grid.ticked"), tickedIds, tickedTree);

  const toggle = (set: ReadonlySet<string>, value: string) => {
    const next = new Set(set);
    if (!next.delete(value)) next.add(value);
    return next;
  };
  const periodName = (column: number) =>
    monthly ? monthNames[column]! : yearLabel(years[column]!, start);
  const periodClass = (column: number) => {
    if (monthly) {
      return cx(
        months[column]! > nowMonth && classes.ahead,
        months[column] === nowMonth && classes.current,
      );
    }
    return cx(
      years[column]! > nowYear && classes.ahead,
      years[column] === nowYear && classes.current,
    );
  };
  const picked = (key: string, column: number) =>
    selection?.key === key && selection.column === column;

  const selected = selection && rows.find((r) => r.key === selection.key);
  // Months as in the grid: those of the budget, the column picked or all shown.
  const selectedMonths = !selection
    ? []
    : monthly
      ? selection.column < 0
        ? months
        : [yearMonth(shownYear, selection.column + 1, start)]
      : selection.column < 0
        ? undefined
        : yearMonths(years[selection.column]!, start);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--mantine-spacing-xs)",
        height: "calc(100dvh - 110px - 2 * var(--mantine-spacing-sm))",
      }}
    >
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap="xs">
          <SegmentedControl
            size="xs"
            value={unit}
            onChange={(value) => {
              setUnit(value);
              setSelection(null);
            }}
            data={[
              { value: "year", label: t("project.grid.years") },
              { value: "month", label: t("project.grid.months") },
            ]}
          />
          {monthly && (
            <>
              <ActionIcon
                variant="default"
                aria-label={t("dashboard.previousYear")}
                onClick={() => {
                  setYear(shownYear - 1);
                  setSelection(null);
                }}
              >
                ‹
              </ActionIcon>
              <Text fw={600} size="sm">
                {yearLabel(shownYear, start)}
              </Text>
              <ActionIcon
                variant="default"
                aria-label={t("dashboard.nextYear")}
                onClick={() => {
                  setYear(shownYear + 1);
                  setSelection(null);
                }}
              >
                ›
              </ActionIcon>
            </>
          )}
          {grid.isFetching && <Loader size="xs" />}
        </Group>
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {t("dashboard.currency", { currency: bookCurrency })}
          </Text>
          {projects.data.projects.some((p) => p.archived) && (
            <Switch
              size="xs"
              label={t("project.showArchived")}
              checked={archived}
              onChange={(e) => setArchived(e.currentTarget.checked)}
            />
          )}
          <Switch
            size="xs"
            label={t("dashboard.rounded")}
            checked={rounded}
            onChange={(e) => setRounded(e.currentTarget.checked)}
          />
        </Group>
      </Group>

      <Paper withBorder style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        <table className={classes.sheet}>
          <thead>
            <tr>
              <th className={classes.label}>{t("project.one")}</th>
              {Array.from({ length: columns }, (_, i) => (
                <th key={i} className={cx(classes.number, periodClass(i))}>
                  {periodName(i)}
                </th>
              ))}
              <th className={cx(classes.number, classes.total)}>{t("dashboard.total")}</th>
              <th className={cx(classes.number, classes.total)}>
                {t(monthly ? "dashboard.perMonth" : "evolution.perYear")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns + 3} className={classes.fixed}>
                  <Text c="dimmed" size="xs">
                    {t("project.grid.empty")}
                  </Text>
                </td>
              </tr>
            )}
            {rows.map((row) => {
              const pick = (column: number) => () => setSelection({ key: row.key, column });
              return (
                <tr key={row.key} style={{ fontWeight: row.depth === 0 ? 700 : 400 }}>
                  <td
                    className={cx(classes.label, picked(row.key, -1) && classes.selected)}
                    style={{ paddingLeft: 4 + row.depth * 14 }}
                  >
                    <div className={classes.labelContent}>
                      {row.depth === 0 && row.key !== TICKED && (
                        <Checkbox
                          size="xs"
                          aria-label={t("project.grid.tick", { name: row.name })}
                          checked={ticked.has(row.key)}
                          onChange={() => setTicked(toggle(ticked, row.key))}
                        />
                      )}
                      {row.foldable ? (
                        <button
                          type="button"
                          className={classes.toggle}
                          aria-label={t(
                            open.has(row.key) ? "dashboard.collapse" : "dashboard.expand",
                          )}
                          aria-expanded={open.has(row.key)}
                          onClick={() => setOpen(toggle(open, row.key))}
                        >
                          {open.has(row.key) ? "▾" : "▸"}
                        </button>
                      ) : (
                        <span className={classes.toggle} />
                      )}
                      <span
                        className={classes.labelText}
                        onClick={pick(-1)}
                        onDoubleClick={
                          row.depth === 0 && row.key !== TICKED ? () => onOpen(row.key) : undefined
                        }
                      >
                        {row.name}
                      </span>
                    </div>
                  </td>
                  {row.amounts.slice(0, columns).map((minor, i) => (
                    <td
                      key={i}
                      className={cx(
                        classes.number,
                        periodClass(i),
                        negative(minor),
                        picked(row.key, i) && classes.selected,
                      )}
                      onClick={pick(i)}
                    >
                      {amount(minor)}
                    </td>
                  ))}
                  {[
                    row.amounts[TOTAL]!,
                    divide(row.amounts[ELAPSED]! * (monthly ? 1n : 12n), Math.max(1, elapsed)),
                  ].map((minor, i) => (
                    <td
                      key={i}
                      className={cx(
                        classes.number,
                        classes.total,
                        negative(minor),
                        picked(row.key, -1) && classes.selected,
                      )}
                      onClick={pick(-1)}
                    >
                      {amount(minor)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Paper>

      {selected && selection && (
        <Entries
          bookId={bookId}
          bookCurrency={bookCurrency}
          title={`${selected.name} · ${
            selection.column >= 0
              ? periodName(selection.column)
              : monthly
                ? yearLabel(shownYear, start)
                : t("dashboard.total")
          }`}
          filters={{
            projectIds: selected.labelIds.join(","),
            ...(selected.subCategoryIds && { subCategoryIds: selected.subCategoryIds.join(",") }),
            ...(selectedMonths && { months: selectedMonths.join(",") }),
            limit: PAGE_SIZE,
            offset: 0,
          }}
          onClose={() => setSelection(null)}
        />
      )}
    </div>
  );
}

/** The entries behind the cell picked, read only. */
function Entries({
  bookId,
  bookCurrency,
  title,
  filters,
  onClose,
}: {
  bookId: string;
  bookCurrency: string;
  title: string;
  filters: JournalFilters;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const reference = useReference(bookId).data!;
  const nameOf = useNameOf(reference.defaultLanguage);
  const journal = useJournal(bookId, filters);
  const accounts = new Map(reference.accounts.map((a) => [a.id, a]));
  const subs = new Map(reference.subCategories.map((s) => [s.id, s]));
  const entries = journal.data?.entries ?? [];
  const format = (amount: string, currency: string) =>
    formatMoney(parseAmount(amount, currency), i18n.language);

  return (
    <Paper withBorder style={{ flexShrink: 0 }}>
      <Group justify="space-between" px="sm" py={6} wrap="nowrap">
        <Text fw={600} size="sm" truncate>
          {title}
        </Text>
        <Group gap="xs" wrap="nowrap">
          {journal.data && (
            <Text size="xs" c="dimmed">
              {journal.data.total > entries.length
                ? t("dashboard.showing", { shown: entries.length, total: journal.data.total })
                : t("journal.count", { count: entries.length })}
            </Text>
          )}
          <Button size="compact-sm" variant="default" onClick={onClose}>
            {t("dashboard.hideDetail")}
          </Button>
        </Group>
      </Group>
      <div style={{ height: 240, overflow: "auto" }}>
        {journal.error ? (
          <Alert color="red" m="sm">
            {t("common.error", { message: journal.error.message })}
          </Alert>
        ) : journal.isPending ? (
          <Loader size="xs" m="sm" />
        ) : entries.length === 0 ? (
          <Text c="dimmed" size="sm" p="sm">
            {t("journal.empty")}
          </Text>
        ) : (
          <Table stickyHeader withColumnBorders verticalSpacing={1} horizontalSpacing={6} fz="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("journal.date")}</Table.Th>
                <Table.Th>{t("journal.account")}</Table.Th>
                <Table.Th>{t("journal.subCategory")}</Table.Th>
                <Table.Th>{t("journal.description")}</Table.Th>
                <Table.Th style={{ textAlign: "right" }}>{t("journal.amount")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {entries.map((entry) => (
                <Table.Tr key={entry.id}>
                  <Table.Td style={{ whiteSpace: "nowrap" }}>
                    {formatDate(entry.date, i18n.language)}
                  </Table.Td>
                  <Table.Td>{nameOf(accounts.get(entry.accountId ?? "")?.names ?? {})}</Table.Td>
                  <Table.Td>{nameOf(subs.get(entry.subCategoryId)?.names ?? {})}</Table.Td>
                  <Table.Td>{entry.description}</Table.Td>
                  <Table.Td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {format(entry.bookAmount, bookCurrency)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </div>
    </Paper>
  );
}
