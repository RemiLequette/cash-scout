import {
  capitalMovements,
  parseAmount,
  periodReturn,
  money as toMoney,
  toDecimalString,
} from "@cash-scout/domain";
import { Alert, Group, SegmentedControl, Select, Stack, Table, Text, Title } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Holding, HoldingDetail, HoldingReturns } from "../holdings";
import { formatDate, today } from "../journal";
import { DataTable } from "../table";
import { useMoney } from "./Holdings";

/** A yearly rate in percent, or a dash when there is none. */
export function useRate() {
  const { i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n.language, {
    style: "percent",
    maximumFractionDigits: 2,
    signDisplay: "negative",
  });
  return (rate: number | null | undefined) =>
    rate === null || rate === undefined ? "–" : format.format(rate / 100);
}

export const signColor = (amount: string | number | null | undefined) =>
  amount !== null && amount !== undefined && String(amount).startsWith("-") ? "red" : undefined;

type Period = NonNullable<HoldingReturns["total"]>;

/**
 * What the holding returned between its valuations: year by year, since its
 * start, and between two values of one's choice. For a holding with income and
 * costs, with everything counted (one's own money, the loans) or on its value alone.
 */
export function Performance({
  holding,
  detail,
  returns,
  bookCurrency,
}: {
  holding: Holding;
  detail: HoldingDetail;
  returns: HoldingReturns;
  bookCurrency: string;
}) {
  const { t, i18n } = useTranslation();
  const money = useMoney(bookCurrency);
  const rate = useRate();
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [mode, setMode] = useState("full");
  const full = mode === "full" ? returns.full : null;
  const shown = full ?? returns;

  const now = today();
  const minor = (text: string) => parseAmount(text, bookCurrency).minor;
  const text = (amount: bigint) => toDecimalString(toMoney(amount, bookCurrency));
  // The values measured: with everything counted, less what the loans leave to repay.
  const values = (
    full ? full.values : detail.valuations.map((v) => ({ date: v.date, amount: v.value }))
  )
    .filter((v) => v.date <= now)
    .map((v) => ({ date: v.date, amount: minor(v.amount) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const movements = () =>
    full
      ? full.movements.map((m) => ({ date: m.date, amount: minor(m.amount) }))
      : capitalMovements(
          holding.acquisitionDate && holding.acquisitionCost
            ? { date: holding.acquisitionDate, amount: minor(holding.acquisitionCost) }
            : null,
          detail.flows
            .filter((f) => f.role === "capital" && !f.ofLoan && f.date <= now)
            .map((f) => ({ date: f.date, amount: minor(f.amount) })),
          values[0] ?? null,
        );

  /** The period between the two values chosen, computed here from the flows. */
  const chosen = (): Period | null => {
    const opening = values.find((v) => v.date === from);
    const closing = values.find((v) => v.date === to);
    if (!opening || !closing) return null;
    const found = periodReturn(opening, closing, movements());
    return found
      ? {
          ...found,
          opening: text(opening.amount),
          closing: text(found.closing),
          capital: text(found.capital),
          gain: text(found.gain),
        }
      : null;
  };
  const picked = chosen();

  const rows: { key: string; label: string; period: Period; strong?: boolean }[] = [
    ...shown.periods.map((p) => ({ key: String(p.year), label: String(p.year), period: p })),
    ...(shown.total
      ? [{ key: "total", label: t("returns.sinceStart"), period: shown.total, strong: true }]
      : []),
    ...(picked ? [{ key: "chosen", label: t("returns.chosen"), period: picked }] : []),
  ];
  const options = values.map((v) => ({ value: v.date, label: formatDate(v.date, i18n.language) }));

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="flex-end">
        <Group gap="sm">
          <Title order={4}>{t("returns.performance")}</Title>
          {returns.full && (
            <SegmentedControl
              size="xs"
              value={mode}
              onChange={(value) => {
                setMode(value);
                setFrom(null);
                setTo(null);
              }}
              data={[
                { value: "full", label: t("returns.allIncluded") },
                { value: "value", label: t("returns.valueOnly") },
              ]}
            />
          )}
        </Group>
        {values.length > 2 && (
          <Group gap="xs">
            <Select
              size="xs"
              w={150}
              clearable
              placeholder={t("returns.from")}
              aria-label={t("returns.from")}
              data={options.slice(0, -1)}
              value={from}
              onChange={(value) => {
                setFrom(value);
                if (value && to && to <= value) setTo(null);
              }}
            />
            <Select
              size="xs"
              w={150}
              clearable
              placeholder={t("returns.to")}
              aria-label={t("returns.to")}
              data={options.filter((o) => !from || o.value > from)}
              value={to}
              onChange={setTo}
            />
          </Group>
        )}
      </Group>
      {rows.length === 0 ? (
        <Text c="dimmed">{t("returns.none")}</Text>
      ) : (
        <DataTable minWidth={800} style={{ fontVariantNumeric: "tabular-nums" }}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("returns.period")}</Table.Th>
              <Table.Th>{t("returns.from")}</Table.Th>
              <Table.Th>{t("returns.to")}</Table.Th>
              <Table.Th ta="right">{t(full ? "returns.netOpening" : "returns.opening")}</Table.Th>
              <Table.Th ta="right">{t(full ? "returns.ownMoney" : "returns.capital")}</Table.Th>
              <Table.Th ta="right">{t(full ? "returns.netClosing" : "returns.closing")}</Table.Th>
              <Table.Th ta="right">{t("returns.gain")}</Table.Th>
              <Table.Th ta="right">{t("returns.rate")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map(({ key, label, period, strong }) => (
              <Table.Tr key={key} fw={strong ? 700 : undefined}>
                <Table.Td>{label}</Table.Td>
                <Table.Td>{formatDate(period.from, i18n.language)}</Table.Td>
                <Table.Td>{formatDate(period.to, i18n.language)}</Table.Td>
                <Table.Td ta="right">
                  {period.opening === null ? "–" : money(period.opening)}
                </Table.Td>
                <Table.Td ta="right" c={signColor(period.capital)}>
                  {money(period.capital)}
                </Table.Td>
                <Table.Td ta="right">{money(period.closing)}</Table.Td>
                <Table.Td ta="right" c={signColor(period.gain)}>
                  {money(period.gain)}
                </Table.Td>
                <Table.Td ta="right" c={signColor(period.rate)}>
                  {rate(period.rate)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
      )}
    </Stack>
  );
}

const LABEL_WIDTH = 220;
const COLUMN_WIDTH = 110;

/**
 * What the holding brought and cost each year, as a column per year: its
 * categories, its share of the shared ones, its loans and its change of value.
 */
export function YearlyFigures({
  returns,
  categoryName,
  bookCurrency,
  unconverted,
}: {
  returns: HoldingReturns;
  categoryName: (id: string) => string;
  bookCurrency: string;
  unconverted: string[];
}) {
  const { t } = useTranslation();
  const money = useMoney(bookCurrency);
  const { years, periods } = returns;
  const thisYear = Number(today().slice(0, 4));

  type Row = { key: string; label: string; amounts: (string | null)[]; strong?: boolean };
  const zero = (amount: string | null) => amount === null || Number(amount) === 0;
  const byCategory = (kind: "categories" | "shared"): Row[] =>
    [...new Set(years.flatMap((y) => y[kind].map((c) => c.categoryId)))]
      .map((id) => ({
        key: `${kind}:${id}`,
        label:
          kind === "shared" ? t("returns.share", { category: categoryName(id) }) : categoryName(id),
        amounts: years.map((y) => y[kind].find((c) => c.categoryId === id)?.amount ?? null),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  const line = (key: "interest" | "insurance" | "penalty" | "repaid"): Row => ({
    key,
    label: t(`returns.${key}`),
    amounts: years.map((y) => y[key]),
  });
  const total = (key: "result" | "cash"): Row => ({
    key,
    label: t(`returns.${key}`),
    amounts: years.map((y) => y[key]),
    strong: true,
  });
  const shown = (rows: Row[]) => rows.filter((row) => !row.amounts.every(zero));

  const rows: Row[] = [
    ...byCategory("categories"),
    ...byCategory("shared"),
    ...shown([line("interest"), line("insurance"), line("penalty")]),
    total("result"),
    ...shown([line("repaid")]),
    total("cash"),
    {
      key: "change",
      label: t("returns.change"),
      amounts: years.map((y) => periods.find((p) => p.year === y.year)?.gain ?? null),
    },
  ];
  const labelStyle = {
    position: "sticky",
    left: 0,
    background: "var(--mantine-color-body)",
    minWidth: LABEL_WIDTH,
  } as const;
  const number = { textAlign: "right", whiteSpace: "nowrap" } as const;

  return (
    <Stack gap="xs">
      <Title order={4}>{t("returns.yearly")}</Title>
      {unconverted.length > 0 && (
        <Alert color="yellow">{t("returns.unconverted", { loans: unconverted.join(", ") })}</Alert>
      )}
      <DataTable
        minWidth={LABEL_WIDTH + years.length * COLUMN_WIDTH}
        withTableBorder
        withColumnBorders
        highlightOnHover
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        <Table.Thead>
          <Table.Tr>
            <Table.Th style={labelStyle}>{t("returns.line")}</Table.Th>
            {years.map((y) => (
              <Table.Th key={y.year} style={number}>
                {y.year === thisYear ? t("returns.toDate", { year: String(y.year) }) : y.year}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((row) => (
            <Table.Tr key={row.key} fw={row.strong ? 700 : undefined}>
              <Table.Td style={labelStyle}>{row.label}</Table.Td>
              {row.amounts.map((amount, i) => (
                <Table.Td key={years[i]!.year} style={number} c={signColor(amount)}>
                  {amount === null ? "" : money(amount)}
                </Table.Td>
              ))}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </DataTable>
    </Stack>
  );
}
