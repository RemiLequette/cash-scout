import {
  netWorthRows,
  parseAmount,
  type Names,
  type NetWorthRow,
  type Period,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  Tooltip,
} from "@mantine/core";
import { useElementSize, useLocalStorage } from "@mantine/hooks";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { today } from "../journal";
import { useNetWorth, type NetWorthData } from "../netWorth";
import { useMonthNames } from "../options";
import { useNameOf, useReference, type Reference } from "../reference";
import { DataTable } from "../table";
import { niceTicks } from "./AccountChart";
import { cx, negative, useAmount, useRounded } from "./Dashboard";
import classes from "./Dashboard.module.css";

const LABEL_WIDTH = 220;
const COLUMN_WIDTH = 80;

/**
 * The colours of the holding types, by their order: a colour stays with its type
 * whatever the period shown. Light and dark steps of one palette, whose
 * neighbours stay apart for colour-blind readers; red is kept for the debts.
 */
const TYPE_COLORS = [
  "light-dark(#2a78d6, #3987e5)",
  "light-dark(#eb6834, #d95926)",
  "light-dark(#1baf7a, #199e70)",
  "light-dark(#eda100, #c98500)",
  "light-dark(#e87ba4, #d55181)",
  "light-dark(#008300, #0ca30c)",
  "light-dark(#6250d6, #9085e9)",
];
const UNTYPED_COLOR = "var(--mantine-color-gray-5)";
const DEBT_COLOR = "light-dark(#e34948, #e66767)";

/** The columns shown, and what each is called and how it reads. */
interface Column {
  period: Period;
  label: string;
  /** The label with its year, for the chart's tooltip. */
  title: string;
  /** After the month or year under way: what is expected. */
  ahead: boolean;
  current: boolean;
}

interface Series {
  key: string;
  label: string;
  color: string;
  amounts: bigint[];
}

export function NetWorth({ bookId, bookCurrency }: { bookId: string; bookCurrency: string }) {
  const { t, i18n } = useTranslation();
  const reference = useReference(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const [rounded, setRounded] = useRounded();
  const [unit, setUnit] = useLocalStorage<string>({
    key: "cash-scout:net-worth-unit",
    defaultValue: "years",
    getInitialValueInEffect: false,
  });
  // The first year shown, kept between visits; null: every year.
  const [since, setSince] = useLocalStorage<number | null>({
    key: `cash-scout:net-worth-since:${bookId}`,
    defaultValue: null,
    getInitialValueInEffect: false,
  });
  const thisYear = Number(today().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const monthly = unit === "months";
  const netWorth = useNetWorth(bookId, monthly ? year : null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const monthNames = useMonthNames("short");
  const amount = useAmount(bookCurrency, rounded);

  const error = reference.error ?? netWorth.error;
  if (error) return <Alert color="red">{t("common.error", { message: error.message })}</Alert>;
  const data = netWorth.data;
  const refData = reference.data;
  if (!data || !refData) return <Loader />;

  const thisMonth = Number(today().slice(5, 7));
  // What is on screen may still be the previous choice's: its own periods say what it is.
  const ofMonths = data.periods.length > 1 && data.periods[0]!.year === data.periods[1]!.year;
  const from = ofMonths
    ? 0
    : Math.max(
        0,
        data.periods.findIndex((p) => since === null || p.year >= since),
      );
  const columns: Column[] = data.periods.slice(from).map((period) => ({
    period,
    label: ofMonths ? monthNames[period.month - 1]! : String(period.year),
    title: ofMonths ? `${monthNames[period.month - 1]!} ${period.year}` : String(period.year),
    ahead: ofMonths
      ? period.year > thisYear || (period.year === thisYear && period.month > thisMonth)
      : period.year > thisYear,
    current: period.year === thisYear && (!ofMonths || period.month === thisMonth),
  }));

  const byName = (a: string, b: string) => a.localeCompare(b, i18n.language);
  const { rows, labelOf, typeColor } = rowsOf(
    data,
    refData,
    bookCurrency,
    from,
    nameOf,
    byName,
    t("netWorth.untyped"),
  );
  const labels: Record<string, string> = {
    owned: t("netWorth.owned"),
    loans: t("netWorth.loans"),
    net: t("netWorth.net"),
  };
  const label = (row: NetWorthRow) => labels[row.kind] ?? labelOf(row);

  const blocks = rows.filter((r) => rows.some((child) => child.parentKey === r.key));
  const visible = rows.filter((r) => r.parentKey === null || expanded.has(r.parentKey));
  const toggle = (key: string) => {
    const next = new Set(expanded);
    if (!next.delete(key)) next.add(key);
    setExpanded(next);
  };

  const series: Series[] = rows
    .filter((r) => r.kind === "type" || r.kind === "untyped" || r.kind === "loans")
    .map((r) => ({
      key: r.key,
      label: label(r),
      color:
        r.kind === "loans" ? DEBT_COLOR : r.kind === "untyped" ? UNTYPED_COLOR : typeColor(r.id),
      amounts: r.amounts,
    }));
  const net = rows.find((r) => r.kind === "net")?.amounts;

  const cell = (column: Column) =>
    cx(column.ahead && classes.ahead, column.current && classes.current);
  const labelStyle = {
    position: "sticky",
    left: 0,
    background: "var(--mantine-color-body)",
    minWidth: LABEL_WIDTH,
    maxWidth: LABEL_WIDTH,
  } as const;
  const number = { textAlign: "right", whiteSpace: "nowrap" } as const;

  return (
    <Stack gap="xs">
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap="xs">
          <SegmentedControl
            size="xs"
            value={unit}
            onChange={setUnit}
            data={[
              { value: "years", label: t("netWorth.years") },
              { value: "months", label: t("netWorth.months") },
            ]}
          />
          {monthly ? (
            <Group gap={4}>
              <ActionIcon
                variant="default"
                aria-label={t("dashboard.previousYear")}
                disabled={year <= 2000}
                onClick={() => setYear(year - 1)}
              >
                ‹
              </ActionIcon>
              <Text fw={600} w={48} ta="center">
                {year}
              </Text>
              <ActionIcon
                variant="default"
                aria-label={t("dashboard.nextYear")}
                disabled={year >= 2200}
                onClick={() => setYear(year + 1)}
              >
                ›
              </ActionIcon>
            </Group>
          ) : (
            <Select
              size="xs"
              w={140}
              allowDeselect={false}
              aria-label={t("evolution.firstYear")}
              data={data.years.map((y) => ({
                value: String(y),
                label: t("evolution.since", { year: String(y) }),
              }))}
              value={String(columns[0]?.period.year ?? thisYear)}
              onChange={(value) =>
                value && setSince(Number(value) === data.years[0] ? null : Number(value))
              }
            />
          )}
          {netWorth.isFetching && <Loader size="xs" />}
        </Group>
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {t("dashboard.currency", { currency: bookCurrency })}
          </Text>
          <Switch
            size="xs"
            label={t("dashboard.rounded")}
            checked={rounded}
            onChange={(event) => setRounded(event.currentTarget.checked)}
          />
          <Button
            size="compact-sm"
            variant="default"
            onClick={() => setExpanded(new Set(blocks.map((r) => r.key)))}
          >
            {t("dashboard.expandAll")}
          </Button>
          <Button size="compact-sm" variant="default" onClick={() => setExpanded(new Set())}>
            {t("dashboard.collapseAll")}
          </Button>
        </Group>
      </Group>

      {data.unconverted.length > 0 && (
        <Alert color="yellow">
          {t("netWorth.unconverted", { loans: data.unconverted.join(", ") })}
        </Alert>
      )}

      {!net ? (
        <Text c="dimmed" size="sm">
          {t("netWorth.empty")}
        </Text>
      ) : (
        <>
          <Chart
            columns={columns}
            series={series}
            net={net}
            netLabel={t("netWorth.net")}
            bookCurrency={bookCurrency}
            amount={amount}
          />
          <DataTable
            minWidth={LABEL_WIDTH + columns.length * COLUMN_WIDTH}
            fz="xs"
            verticalSpacing={2}
            horizontalSpacing={6}
            withTableBorder
            withColumnBorders
            highlightOnHover
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            <Table.Thead>
              <Table.Tr>
                <Table.Th style={labelStyle}>{t("netWorth.line")}</Table.Th>
                {columns.map((column) => (
                  <Table.Th key={column.label} className={cell(column)} style={number}>
                    {column.label}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {visible.map((row) => {
                const total = row.kind === "owned" || row.kind === "net";
                const block = blocks.includes(row);
                const color = series.find((s) => s.key === row.key)?.color;
                return (
                  <Table.Tr key={row.key} fw={total ? 700 : block ? 600 : 400}>
                    <Table.Td style={{ ...labelStyle, paddingLeft: row.parentKey ? 36 : 6 }}>
                      <div className={classes.labelContent}>
                        {row.parentKey === null &&
                          (block ? (
                            <button
                              type="button"
                              className={classes.toggle}
                              aria-label={t(
                                expanded.has(row.key) ? "dashboard.collapse" : "dashboard.expand",
                              )}
                              aria-expanded={expanded.has(row.key)}
                              onClick={() => toggle(row.key)}
                            >
                              {expanded.has(row.key) ? "▾" : "▸"}
                            </button>
                          ) : (
                            <span className={classes.toggle} />
                          ))}
                        {color && <Swatch color={color} />}
                        <span
                          className={block ? classes.labelText : undefined}
                          style={{ overflow: "hidden", textOverflow: "ellipsis" }}
                          onClick={() => block && toggle(row.key)}
                        >
                          {label(row)}
                        </span>
                      </div>
                    </Table.Td>
                    {row.amounts.map((minor, i) => (
                      <Table.Td
                        key={columns[i]!.label}
                        className={cx(cell(columns[i]!), negative(minor))}
                        style={number}
                      >
                        {amount(minor)}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </DataTable>
        </>
      )}
    </Stack>
  );
}

/** The rows of the table from the first period shown, with their names and colours. */
function rowsOf(
  data: NetWorthData,
  reference: Reference,
  currency: string,
  from: number,
  nameOf: (names: Names) => string,
  byName: (a: string, b: string) => number,
  untyped: string,
) {
  const minor = (amounts: readonly string[]) =>
    amounts.slice(from).map((text) => parseAmount(text, currency).minor);
  const types = [...reference.holdingTypes].sort((a, b) => a.position - b.position);
  const accounts = new Map(reference.accounts.map((a) => [a.id, a]));
  const names = new Map<string, string>([
    ...types.map((type) => [`type:${type.id}`, nameOf(type.names)] as const),
    ...reference.accounts.map((a) => [`account:${a.id}`, nameOf(a.names)] as const),
    ...data.holdings.map((h) => [`holding:${h.id}`, nameOf(h.names)] as const),
    ...data.loans.map((l) => [`loan:${l.id}`, l.name] as const),
    ["untyped", untyped],
  ]);
  const labelOf = (row: NetWorthRow) => names.get(row.key) ?? "";
  const named = <T extends { kind: string; id: string }>(list: T[]) =>
    list.sort((a, b) =>
      byName(names.get(`${a.kind}:${a.id}`) ?? "", names.get(`${b.kind}:${b.id}`) ?? ""),
    );

  const assets = [
    ...named(
      data.holdings.map((h) => ({
        kind: "holding" as const,
        id: h.id,
        typeId: h.typeId,
        amounts: minor(h.amounts),
      })),
    ),
    ...named(
      data.accounts
        .filter((a) => accounts.has(a.id))
        .map((a) => ({
          kind: "account" as const,
          id: a.id,
          typeId: a.typeId,
          amounts: minor(a.amounts),
        })),
    ),
  ];
  const debts = named(
    data.loans.map((l) => ({ kind: "loan", id: l.id, amounts: minor(l.amounts) })),
  );
  const rows = netWorthRows(
    types.map((type) => type.id),
    assets,
    debts,
    data.periods.length - from,
  );
  const typeColor = (id: string) =>
    TYPE_COLORS[types.findIndex((type) => type.id === id)] ?? UNTYPED_COLOR;
  return { rows, labelOf, typeColor };
}

function Swatch({ color }: { color: string }) {
  return (
    <span
      style={{
        flexShrink: 0,
        width: 10,
        height: 10,
        borderRadius: 2,
        background: color,
        marginRight: 4,
      }}
    />
  );
}

const PLOT_HEIGHT = 260;
const MARGIN = { top: 8, right: 8, bottom: 22, left: 72 };
const SEGMENT_GAP = 2;

/**
 * One column per period: what is owned stacked by holding type above zero, what
 * is owed below, and a line for the net worth.
 */
function Chart({
  columns,
  series,
  net,
  netLabel,
  bookCurrency,
  amount,
}: {
  columns: Column[];
  series: Series[];
  net: bigint[];
  netLabel: string;
  bookCurrency: string;
  amount: (minor: bigint) => string;
}) {
  const { t, i18n } = useTranslation();
  const { ref, width } = useElementSize();
  // Amounts as numbers for drawing only; the figures shown stay exact.
  const unit = Number(parseAmount("1", bookCurrency).minor);
  const value = (minor: bigint) => Number(minor) / unit;

  const extremes = columns.flatMap((_, i) => {
    const values = series.map((s) => value(s.amounts[i]!));
    return [
      values.reduce((sum, v) => sum + Math.max(0, v), 0),
      values.reduce((sum, v) => sum + Math.min(0, v), 0),
    ];
  });
  const rawLow = Math.min(0, ...extremes);
  const rawHigh = Math.max(0, ...extremes);
  const pad = (rawHigh - rawLow || 1) * 0.05;
  const low = rawLow < 0 ? rawLow - pad : 0;
  const high = rawHigh + pad;
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const slot = plotWidth / columns.length;
  const barWidth = Math.max(2, Math.min(40, slot * 0.6));
  const x = (i: number) => MARGIN.left + slot * (i + 0.5);
  const y = (v: number) => MARGIN.top + (1 - (v - low) / (high - low)) * PLOT_HEIGHT;
  const tickFormat = new Intl.NumberFormat(i18n.language, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const labelEvery = Math.max(1, Math.ceil(36 / Math.max(1, slot)));
  const height = MARGIN.top + PLOT_HEIGHT + MARGIN.bottom;

  return (
    <Paper withBorder p="xs">
      <Group gap="md" wrap="wrap" mb={4}>
        {series.map((s) => (
          <Group key={s.key} gap={0} wrap="nowrap">
            <Swatch color={s.color} />
            <Text size="xs">{s.label}</Text>
          </Group>
        ))}
        <Group gap={4} wrap="nowrap">
          <span style={{ width: 14, height: 2, background: "var(--mantine-color-text)" }} />
          <Text size="xs">{netLabel}</Text>
        </Group>
      </Group>
      <div ref={ref} style={{ width: "100%" }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={t("netWorth.chart")}>
            {niceTicks(low, high, 5).map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={MARGIN.left + plotWidth}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke="var(--mantine-color-default-border)"
                  strokeDasharray={tick === 0 ? undefined : "2 3"}
                />
                <text
                  x={MARGIN.left - 6}
                  y={y(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize={11}
                  fill="var(--mantine-color-dimmed)"
                >
                  {tickFormat.format(tick || 0)}
                </text>
              </g>
            ))}
            {columns.map((column, i) => {
              let up = 0;
              let down = 0;
              const segments = series.flatMap((s) => {
                const v = value(s.amounts[i]!);
                if (v === 0) return [];
                const start = v > 0 ? up : down;
                const end = start + v;
                if (v > 0) up = end;
                else down = end;
                // The gap separates a segment from the one nearer zero.
                const gap = start === 0 ? 0 : SEGMENT_GAP;
                const top = y(Math.max(start, end));
                const bottom = y(Math.min(start, end));
                return [
                  {
                    key: s.key,
                    color: s.color,
                    y: v > 0 ? top : top + gap,
                    height: Math.max(1, bottom - top - gap),
                  },
                ];
              });
              return (
                <g key={column.label}>
                  <Tooltip.Floating
                    label={
                      <div>
                        <Text size="xs" fw={700}>
                          {column.title}
                        </Text>
                        {series
                          .filter((s) => s.amounts[i] !== 0n)
                          .map((s) => (
                            <Group key={s.key} gap="md" wrap="nowrap" justify="space-between">
                              <Group gap={0} wrap="nowrap">
                                <Swatch color={s.color} />
                                <Text size="xs">{s.label}</Text>
                              </Group>
                              <Text size="xs">{amount(s.amounts[i]!)}</Text>
                            </Group>
                          ))}
                        <Group gap="md" wrap="nowrap" justify="space-between">
                          <Text size="xs" fw={700}>
                            {netLabel}
                          </Text>
                          <Text size="xs" fw={700}>
                            {amount(net[i]!)}
                          </Text>
                        </Group>
                      </div>
                    }
                  >
                    <g opacity={column.ahead ? 0.5 : 1}>
                      {/* The whole height of the slot answers the pointer. */}
                      <rect
                        x={x(i) - slot / 2}
                        y={MARGIN.top}
                        width={slot}
                        height={PLOT_HEIGHT}
                        fill="transparent"
                      />
                      {segments.map((s) => (
                        <rect
                          key={s.key}
                          x={x(i) - barWidth / 2}
                          y={s.y}
                          width={barWidth}
                          height={s.height}
                          fill={s.color}
                        />
                      ))}
                    </g>
                  </Tooltip.Floating>
                  {i % labelEvery === 0 && (
                    <text
                      x={x(i)}
                      y={height - 6}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={column.current ? 700 : 400}
                      fill="var(--mantine-color-text)"
                    >
                      {column.label}
                    </text>
                  )}
                </g>
              );
            })}
            <g pointerEvents="none">
              <polyline
                points={net.map((v, i) => `${x(i)},${y(value(v))}`).join(" ")}
                fill="none"
                stroke="var(--mantine-color-text)"
                strokeWidth={2}
              />
              {net.map((v, i) => (
                <circle
                  key={columns[i]!.label}
                  cx={x(i)}
                  cy={y(value(v))}
                  r={4}
                  fill="var(--mantine-color-text)"
                  stroke="var(--mantine-color-body)"
                  strokeWidth={2}
                />
              ))}
            </g>
          </svg>
        )}
      </div>
    </Paper>
  );
}
