import {
  capitalMovements,
  parseAmount,
  periodReturn,
  money as toMoney,
  toDecimalString,
} from "@cash-scout/domain";
import {
  Alert,
  Group,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Holding, HoldingDetail, HoldingReturns } from "../holdings";
import { formatDate, today } from "../journal";
import { DataTable } from "../table";
import classes from "./Dashboard.module.css";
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
            .filter((f) => f.role === "capital" && f.date <= now)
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
          {returns.full && !returns.net && (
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

/**
 * The flows of the holding as a column per year, laid out as the year dashboard:
 * its categories as the journal has them, then what it was worth and what the
 * rise of what is owned of it comes from.
 */
export function YearlyFigures({
  returns,
  categoryName,
  subCategoryName,
  bookCurrency,
  unconverted,
  onPick,
}: {
  returns: HoldingReturns;
  categoryName: (id: string) => string;
  subCategoryName: (id: string) => string;
  bookCurrency: string;
  unconverted: string[];
  onPick: (subCategoryId: string, year: number) => void;
}) {
  const { t } = useTranslation();
  const money = useMoney(bookCurrency);
  const { years } = returns;
  const thisYear = Number(today().slice(0, 4));
  const minor = (text: string) => parseAmount(text, bookCurrency).minor;
  const text = (amount: bigint) => toDecimalString(toMoney(amount, bookCurrency));
  const sum = (amounts: (string | null | undefined)[]) =>
    text(amounts.reduce((total, a) => total + (a ? minor(a) : 0n), 0n));
  const zero = (amount: string | null) => amount === null || Number(amount) === 0;

  type Row = {
    key: string;
    label: string;
    amounts: (string | null)[];
    /** The total column; none for a value at a date. */
    total: string | null;
    /** The sub-category whose entries the amounts are, to list them. */
    subCategoryId?: string;
    sum?: boolean;
  };
  const flow = (
    key: string,
    label: string,
    amounts: (string | null)[],
    more?: Partial<Row>,
  ): Row => ({ key, label, amounts, total: sum(amounts), ...more });
  const bySubCategory = (kind: "capital" | "categories"): Row[] =>
    [...new Set(years.flatMap((y) => y[kind].map((c) => c.subCategoryId)))]
      .map((id) =>
        flow(
          `${kind}:${id}`,
          subCategoryName(id),
          years.map((y) => y[kind].find((c) => c.subCategoryId === id)?.amount ?? null),
          { subCategoryId: id },
        ),
      )
      .sort((a, b) => a.label.localeCompare(b.label));
  const byShare = (): Row[] =>
    [...new Set(years.flatMap((y) => y.shared.map((c) => c.categoryId)))]
      .map((id) =>
        flow(
          `shared:${id}`,
          t("returns.share", { category: categoryName(id) }),
          years.map((y) => y.shared.find((c) => c.categoryId === id)?.amount ?? null),
        ),
      )
      .sort((a, b) => a.label.localeCompare(b.label));

  const acquisition = flow(
    "acquisition",
    t("holdings.acquisition"),
    years.map((y) => y.acquisition),
  );
  const capital = [
    ...(years.every((y) => zero(y.acquisition)) ? [] : [acquisition]),
    ...bySubCategory("capital"),
  ];
  const income = [...bySubCategory("categories"), ...byShare()];
  const sections: { key: string; title: string; rows: Row[] }[] = [
    {
      key: "capital",
      title: t("returns.capitalFlows"),
      rows: capital.length
        ? [
            ...capital,
            flow(
              "capitalTotal",
              t("returns.capitalTotal"),
              years.map((y) => sum([y.acquisition, ...y.capital.map((c) => c.amount)])),
              { sum: true },
            ),
          ]
        : [],
    },
    {
      key: "income",
      title: t("returns.income"),
      rows: income.length
        ? [
            ...income,
            flow(
              "result",
              t("returns.result"),
              years.map((y) => y.result),
              { sum: true },
            ),
          ]
        : [],
    },
    {
      key: "owned",
      title: t("returns.owned"),
      rows: [
        ...(returns.net
          ? [
              {
                key: "value",
                label: t("holdings.value"),
                amounts: years.map((y) => y.value),
                total: null,
              },
              {
                key: "debt",
                label: t("returns.debt"),
                amounts: years.map((y) => y.debt),
                total: null,
              },
              {
                key: "net",
                label: t("returns.netValue"),
                amounts: years.map((y) => y.net),
                total: null,
                sum: true,
              },
            ]
          : [
              {
                key: "value",
                label: t("holdings.value"),
                amounts: years.map((y) => y.value),
                total: null,
                sum: true,
              },
            ]),
      ],
    },
    {
      key: "change",
      title: t("returns.rise"),
      rows: [
        flow(
          "effort",
          t("returns.effort"),
          years.map((y) => y.effort),
        ),
        flow(
          "incomeNet",
          t("returns.result"),
          years.map((y) => y.result),
        ),
        flow(
          "gain",
          t("returns.change"),
          years.map((y) => y.gain),
        ),
      ],
    },
  ];

  const cell = (amount: string | null) => [classes.number, signColor(amount) && classes.negative];
  const className = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

  return (
    <Stack gap="xs">
      <Title order={4}>{t("returns.yearly")}</Title>
      {unconverted.length > 0 && (
        <Alert color="yellow">{t("returns.unconverted", { loans: unconverted.join(", ") })}</Alert>
      )}
      <div style={{ overflow: "auto", maxHeight: "75vh" }}>
        <table className={classes.sheet} style={{ width: "auto" }}>
          <thead>
            <tr>
              <th className={classes.label}>{t("returns.line")}</th>
              {years.map((y) => (
                <th key={y.year} className={classes.number}>
                  {y.year === thisYear ? t("returns.toDate", { year: String(y.year) }) : y.year}
                </th>
              ))}
              <th className={className(classes.number, classes.total)}>{t("dashboard.total")}</th>
            </tr>
          </thead>
          <tbody>
            {sections
              .filter((section) => section.rows.length > 0)
              .map((section) => (
                <Fragment key={section.key}>
                  <tr>
                    <td
                      colSpan={years.length + 2}
                      className={className(classes.section, classes.fixed)}
                    >
                      <span className={classes.sectionText}>{section.title}</span>
                    </td>
                  </tr>
                  {section.rows.map((row) => (
                    <tr key={row.key} className={row.sum ? classes.sum : undefined}>
                      <td className={className(classes.label, classes.fixed)}>
                        <div className={classes.labelText} title={row.label}>
                          {row.label}
                        </div>
                      </td>
                      {row.amounts.map((amount, i) => {
                        const { year } = years[i]!;
                        const open = row.subCategoryId && !zero(amount);
                        return (
                          <td
                            key={year}
                            className={className(...cell(amount), !open && classes.fixed)}
                          >
                            {amount === null ? (
                              ""
                            ) : open ? (
                              <UnstyledButton
                                style={{ font: "inherit", color: "inherit" }}
                                onClick={() => onPick(row.subCategoryId!, year)}
                              >
                                {money(amount)}
                              </UnstyledButton>
                            ) : (
                              money(amount)
                            )}
                          </td>
                        );
                      })}
                      <td className={className(...cell(row.total), classes.total, classes.fixed)}>
                        {row.total === null ? "" : money(row.total)}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
          </tbody>
        </table>
      </div>
    </Stack>
  );
}
