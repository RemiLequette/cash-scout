/**
 * The yields of a holding that brings an income, and the choice between holding
 * it for that income and selling it (see docs/holding-decision.md). Everything
 * typed counts at once; saving keeps it on the holding.
 */
import {
  assumptionsSchema,
  incomeKinds,
  incomeValue,
  keepReturns,
  parseAmount,
  periodReturn,
  project,
  sale,
  money as toMoney,
  toDecimalString,
  yearIncome,
  yields,
  type Assumptions,
  type IncomeKind,
  type Names,
  type SaleInput,
} from "@cash-scout/domain";
import {
  Alert,
  Button,
  Group,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useHoldingChange, type Holding, type HoldingReturns } from "../holdings";
import { decimalInput, today } from "../journal";
import type { Reference } from "../reference";
import { DataTable } from "../table";
import { useMoney } from "./Holdings";
import { useRate } from "./Returns";
import { WhenToSell } from "./WhenToSell";

type Field = keyof Assumptions;
type Draft = Record<Field, string>;

const fieldsOf = Object.keys(assumptionsSchema.shape) as Field[];
const amountFields: Field[] = [
  "purchasePrice",
  "depreciation",
  "contributed",
  "salePrice",
  "penalty",
  "yearlyDepreciation",
];

export function Yields({
  bookId,
  bookCurrency,
  holding,
  returns,
  regimes,
  financing,
  subCategoryName,
  regimeName,
  canEdit,
}: {
  bookId: string;
  bookCurrency: string;
  holding: Holding;
  returns: HoldingReturns;
  regimes: Reference["taxRegimes"];
  /** The sub-categories of its loans: no part of a yield. */
  financing: string[];
  subCategoryName: (id: string) => string;
  regimeName: (names: Names) => string;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const money = useMoney(bookCurrency);
  const rate = useRate();
  const change = useHoldingChange(bookId);
  const [draft, setDraft] = useState(
    () => Object.fromEntries(fieldsOf.map((f) => [f, holding.assumptions[f] ?? ""])) as Draft,
  );
  const [regimeId, setRegimeId] = useState(holding.taxRegimeId);
  const income = holding.subCategories.filter(
    (c) => c.role === "income" && !financing.includes(c.subCategoryId),
  );
  const [kinds, setKinds] = useState(
    () =>
      new Map(
        income.flatMap((c) => (c.kind ? [[c.subCategoryId, c.kind] as [string, IncomeKind]] : [])),
      ),
  );
  const set = (field: Field, value: string) => setDraft({ ...draft, [field]: value });

  const minor = (text: string) => parseAmount(text, bookCurrency).minor;
  const text = (amount: bigint) => money(toDecimalString(toMoney(amount, bookCurrency)));

  /** What is typed in a field, or null when empty or not valid. */
  const typed = (field: Field): string | null => {
    const value = field === "purchaseDate" ? draft[field] : decimalInput(draft[field]);
    if (value === "" || !assumptionsSchema.shape[field].safeParse(value).success) return null;
    if (amountFields.includes(field)) {
      try {
        minor(value);
      } catch {
        return null;
      }
    }
    return value;
  };
  const invalid = fieldsOf.filter((f) => draft[f].trim() !== "" && typed(f) === null);
  const amount = (value: string | null) => (value === null ? null : minor(value));

  const regime = regimes.find((r) => r.id === regimeId) ?? null;
  const purchasePrice = amount(typed("purchasePrice") ?? holding.acquisitionCost);
  const purchaseDate = typed("purchaseDate") ?? holding.acquisitionDate;
  const valuation = holding.last ? minor(holding.last.value) : null;
  const salePrice = amount(typed("salePrice")) ?? valuation;
  const debt = returns.debt === null ? null : minor(returns.debt);

  const year = Number(today().slice(0, 4)) - 1;
  const figures = returns.years.find((y) => y.year === year);
  const ofYear = figures
    ? yearIncome({
        categories: figures.categories.map((c) => ({
          subCategoryId: c.subCategoryId,
          amount: minor(c.amount),
        })),
        shared: figures.shared.map((c) => ({ amount: minor(c.amount) })),
        kinds,
        financing: new Set(financing),
      })
    : null;
  const net = ofYear ? ofYear.rent - ofYear.charges - ofYear.tax : null;

  /** The return since the start, had the holding been worth `final` today. */
  const irr = (final: bigint) => {
    const full = returns.full;
    if (!full?.total) return null;
    const { from, opening } = full.total;
    return (
      periodReturn(
        opening === null ? null : { date: from, amount: minor(opening) },
        { date: today(), amount: final },
        full.movements.map((m) => ({ date: m.date, amount: minor(m.amount) })),
      )?.rate ?? null
    );
  };

  const worth = net === null ? null : incomeValue(net, typed("rate"));
  const now: SaleInput | null =
    salePrice === null || debt === null
      ? null
      : {
          price: salePrice,
          date: today(),
          sellingFees: typed("sellingFees"),
          debt,
          penalty: amount(typed("penalty")) ?? 0n,
          regime,
          purchase:
            purchaseDate && purchasePrice !== null
              ? { date: purchaseDate, price: purchasePrice }
              : null,
          depreciation: amount(typed("depreciation")) ?? 0n,
          contributed: amount(typed("contributed")) ?? 0n,
        };
  const sold = now && sale(now);

  const amountsOf = (list: { subCategoryId: string; amount: string }[]) =>
    list.map((c) => ({ subCategoryId: c.subCategoryId, amount: minor(c.amount) }));
  const thisYear = returns.years.find((y) => y.year === year + 1);
  const incomeTaxRate = typed("incomeTaxRate");
  const ahead =
    now && returns.outlook
      ? keepReturns({
          today: today(),
          now,
          priceChange: Number(typed("priceChange") ?? 0),
          yearlyDepreciation: amount(typed("yearlyDepreciation")) ?? 0n,
          years: project({
            today: today(),
            base: {
              categories: amountsOf(figures?.categories ?? []),
              shared: (figures?.shared ?? []).map((c) => ({ amount: minor(c.amount) })),
            },
            done: amountsOf(thisYear?.categories ?? []),
            years: returns.outlook.map((y) => ({
              year: y.year,
              categories: amountsOf(y.categories),
              shared: minor(y.shared),
              payments: minor(y.payments),
              debt: minor(y.debt),
            })),
            kinds,
            financing: new Set(financing),
            rentChange: Number(typed("rentChange") ?? 0),
            incomeTaxRate: incomeTaxRate === null ? null : Number(incomeTaxRate),
          }),
        })
      : null;
  const held = worth === null || debt === null ? null : worth - debt;

  const bases = [
    { key: "onValue", value: valuation },
    { key: "onPurchase", value: purchasePrice },
  ] as const;
  const yieldRows = ["gross", "chargesRatio", "net", "netAfterTax"] as const;
  const shown = bases.map(({ value }) => (ofYear && value !== null ? yields(ofYear, value) : null));

  const cell = (value: bigint | null | undefined) =>
    value === null || value === undefined ? "–" : text(value);
  const netOn = (value: bigint | null) =>
    ofYear && value !== null ? rate(yields(ofYear, value).netAfterTax) : "–";
  const comparison: { key: string; rent: string; resale: string; strong?: boolean }[] = [
    { key: "retained", rent: cell(worth), resale: cell(salePrice) },
    { key: "fees", rent: "", resale: cell(sold && -sold.fees) },
    {
      key: "gainTax",
      rent: "",
      resale: sold?.taxed ? text(-sold.gainTax) : "–",
    },
    {
      key: "debt",
      rent: cell(debt === null ? null : -debt),
      resale: cell(debt === null ? null : -debt),
    },
    { key: "penalty", rent: "", resale: cell(sold && -(amount(typed("penalty")) ?? 0n)) },
    { key: "distribution", rent: "", resale: cell(sold && -sold.distributionTax) },
    { key: "left", rent: cell(held), resale: cell(sold?.inPocket), strong: true },
    {
      key: "irr",
      rent: rate(held === null ? null : irr(held)),
      resale: rate(sold ? irr(sold.inPocket) : null),
      strong: true,
    },
    { key: "netYield", rent: netOn(worth), resale: netOn(salePrice) },
  ];

  const input = (field: Field, label: string, placeholder?: string) => (
    <TextInput
      size="xs"
      w={170}
      type={field === "purchaseDate" ? "date" : "text"}
      inputMode={field === "purchaseDate" ? undefined : "decimal"}
      label={label}
      placeholder={placeholder}
      value={draft[field]}
      error={invalid.includes(field)}
      onChange={(e) => set(field, e.currentTarget.value)}
    />
  );
  const amountLabel = (key: string) => `${t(`yields.${key}`)} (${bookCurrency})`;

  function save() {
    change.mutate({
      action: "assumptions",
      id: holding.id,
      body: {
        taxRegimeId: regimeId,
        assumptions: Object.fromEntries(fieldsOf.map((f) => [f, typed(f)])) as Assumptions,
        kinds: income.map((c) => ({
          subCategoryId: c.subCategoryId,
          kind: kinds.get(c.subCategoryId) ?? null,
        })),
        version: holding.version,
      },
    });
  }

  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <Title order={4}>{t("yields.title")}</Title>
        {change.error && (
          <Alert color="red">{t("common.error", { message: change.error.message })}</Alert>
        )}
        <Group gap="xs" align="flex-end">
          {income.map((c) => (
            <Select
              key={c.subCategoryId}
              size="xs"
              w={170}
              clearable
              label={subCategoryName(c.subCategoryId)}
              placeholder={t("yields.unmarked")}
              data={incomeKinds.map((k) => ({ value: k, label: t(`yields.kind.${k}`) }))}
              value={kinds.get(c.subCategoryId) ?? null}
              onChange={(value) => {
                const next = new Map(kinds);
                if (value) next.set(c.subCategoryId, value as IncomeKind);
                else next.delete(c.subCategoryId);
                setKinds(next);
              }}
            />
          ))}
        </Group>

        {!ofYear && <Text c="dimmed">{t("yields.noYear", { year: String(year) })}</Text>}
        {ofYear && ofYear.unmarked.length > 0 && (
          <Alert color="yellow">
            {t("yields.leftOut", {
              categories: ofYear.unmarked.map(subCategoryName).join(", "),
            })}
          </Alert>
        )}
        {ofYear && (
          <>
            <Text size="sm">
              {t("yields.yearFigures", {
                year: String(year),
                rent: text(ofYear.rent),
                charges: text(ofYear.charges),
                tax: text(ofYear.tax),
              })}
            </Text>
            <DataTable minWidth={400} style={{ fontVariantNumeric: "tabular-nums" }}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("yields.yield")}</Table.Th>
                  {bases.map((basis) => (
                    <Table.Th key={basis.key} ta="right">
                      {t(`yields.${basis.key}`)}
                    </Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {yieldRows.map((row) => (
                  <Table.Tr key={row}>
                    <Table.Td>{t(`yields.${row}`)}</Table.Td>
                    {shown.map((found, i) => (
                      <Table.Td key={i} ta="right">
                        {rate(found?.[row])}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </DataTable>
          </>
        )}

        <Group gap="xs" align="flex-end">
          <Select
            size="xs"
            w={200}
            clearable
            label={t("yields.regime")}
            data={regimes
              .filter((r) => !r.archived || r.id === regimeId)
              .map((r) => ({ value: r.id, label: regimeName(r.names) }))}
            value={regimeId}
            onChange={setRegimeId}
          />
          {input("purchaseDate", t("yields.purchaseDate"))}
          {input("purchasePrice", amountLabel("purchasePrice"), holding.acquisitionCost ?? "")}
          {input("sellingFees", t("yields.sellingFees"))}
          {debt !== 0n && input("penalty", amountLabel("penalty"))}
          {regime?.addBackDepreciation && input("depreciation", amountLabel("depreciation"))}
          {Number(regime?.distributionRate ?? 0) > 0 &&
            input("contributed", amountLabel("contributed"))}
        </Group>
        <Group gap="xs" align="flex-end">
          {input("rate", t("yields.rate"))}
          {input("salePrice", amountLabel("salePrice"), holding.last?.value ?? "")}
          <Button size="compact-sm" variant="light" onClick={() => set("salePrice", "")}>
            {t("yields.atValuation")}
          </Button>
          <Button
            size="compact-sm"
            variant="light"
            disabled={purchasePrice === null}
            onClick={() => set("salePrice", toDecimalString(toMoney(purchasePrice!, bookCurrency)))}
          >
            {t("yields.atPurchase")}
          </Button>
        </Group>
        {sold && !sold.taxed && <Alert color="yellow">{t("yields.untaxed")}</Alert>}
        <DataTable minWidth={450} style={{ fontVariantNumeric: "tabular-nums" }}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              <Table.Th ta="right">{t("yields.rentChoice")}</Table.Th>
              <Table.Th ta="right">{t("yields.resaleChoice")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {comparison.map((row) => (
              <Table.Tr key={row.key} fw={row.strong ? 700 : undefined}>
                <Table.Td>{t(`yields.${row.key}`)}</Table.Td>
                <Table.Td ta="right">{row.rent}</Table.Td>
                <Table.Td ta="right">{row.resale}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
        <Title order={5}>{t("yields.whenToSell")}</Title>
        <Group gap="xs" align="flex-end">
          {input("expectedRate", t("yields.expectedRate"))}
          {input("priceChange", t("yields.priceChange"), "0")}
          {input("rentChange", t("yields.rentChange"), "0")}
          {input("incomeTaxRate", t("yields.incomeTaxRate"))}
          {regime?.addBackDepreciation &&
            input("yearlyDepreciation", amountLabel("yearlyDepreciation"))}
        </Group>
        {sold && sold.inPocket <= 0n && <Alert color="yellow">{t("yields.nothingLeft")}</Alert>}
        {ahead ? (
          <WhenToSell
            sales={ahead}
            expected={typed("expectedRate") === null ? null : Number(typed("expectedRate"))}
            text={text}
          />
        ) : (
          <Text c="dimmed">{t("yields.noOutlook")}</Text>
        )}
        {canEdit && (
          <Group justify="flex-end">
            <Button onClick={save} disabled={invalid.length > 0} loading={change.isPending}>
              {t("common.save")}
            </Button>
          </Group>
        )}
      </Stack>
    </Paper>
  );
}
