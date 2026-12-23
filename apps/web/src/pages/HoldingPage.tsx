import { capitalIn, currencyDigits, parseAmount, valuationInputSchema } from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useHolding,
  useHoldingChange,
  useHoldings,
  useReturns,
  type Flow,
  type Valuation,
} from "../holdings";
import { decimalInput, formatDate, today } from "../journal";
import { useLoans } from "../loans";
import { useNameOf, useReference } from "../reference";
import { DataTable } from "../table";
import { niceTicks } from "./AccountChart";
import { draftOfHolding, HoldingForm, useMoney } from "./Holdings";
import { Performance, YearlyFigures } from "./Returns";
import { Yields } from "./Yields";

function ErrorAlert({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  return error ? <Alert color="red">{t("common.error", { message: error.message })}</Alert> : null;
}

const DAY = 86_400_000;
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY);

interface Point {
  date: string;
  /** In units of the currency. */
  value: number;
}

/**
 * A small chart of the holding: its value, which stays what it was last entered
 * until the next one, and the capital put into it.
 */
function Chart({
  values,
  capital,
  net,
  currency,
  locale,
}: {
  values: Point[];
  capital: Point[];
  /** The values are net of what is left to repay. */
  net: boolean;
  currency: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const { ref, width } = useElementSize();
  const height = 200;
  const margin = { top: 10, right: 12, bottom: 22, left: 64 };
  const plotW = Math.max(0, width - margin.left - margin.right);
  const plotH = height - margin.top - margin.bottom;

  const all = [...values, ...capital];
  const from = all.reduce((min, p) => (p.date < min ? p.date : min), all[0]!.date);
  const last = all.reduce((max, p) => (p.date > max ? p.date : max), today());
  const d0 = dayNumber(from);
  const d1 = Math.max(dayNumber(last), d0 + 1);
  const yMax = Math.max(...all.map((p) => p.value), 0);
  const yMin = Math.min(...all.map((p) => p.value), 0);
  const pad = (yMax - yMin || 1) * 0.08;
  const top = yMax + pad;
  const bottom = yMin < 0 ? yMin - pad : 0;
  const x = (date: string) => margin.left + ((dayNumber(date) - d0) / (d1 - d0)) * plotW;
  const y = (v: number) => margin.top + (1 - (v - bottom) / (top - bottom)) * plotH;
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  });

  const years: string[] = [];
  for (let year = Number(from.slice(0, 4)) + 1; year <= Number(last.slice(0, 4)); year++) {
    years.push(`${year}-01-01`);
  }
  const yearStep = Math.ceil(years.length / Math.max(1, Math.floor(plotW / 50)));

  const path = (points: Point[]) => {
    const parts = [`M${x(points[0]!.date)},${y(points[0]!.value)}`];
    for (const p of points.slice(1)) parts.push(`H${x(p.date)}`, `V${y(p.value)}`);
    parts.push(`H${x(last)}`);
    return parts.join("");
  };

  return (
    <div ref={ref} style={{ width: "100%" }}>
      <Group gap="md" mb={4}>
        <Text size="xs">
          <Text span c="var(--mantine-color-blue-6)" inherit>
            ●
          </Text>{" "}
          {t(net ? "returns.netValue" : "holdings.chartValue")}
        </Text>
        {capital.length > 0 && (
          <Text size="xs">
            <Text span c="var(--mantine-color-orange-6)" inherit>
              ●
            </Text>{" "}
            {t("holdings.chartCapital")}
          </Text>
        )}
      </Group>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={t("holdings.chartTitle")}>
          {niceTicks(bottom, top, 4).map((tick) => (
            <g key={tick}>
              <line
                x1={margin.left}
                x2={margin.left + plotW}
                y1={y(tick)}
                y2={y(tick)}
                stroke="var(--mantine-color-default-border)"
                strokeDasharray={tick === 0 ? undefined : "2 3"}
              />
              <text
                x={margin.left - 6}
                y={y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={11}
                fill="var(--mantine-color-dimmed)"
              >
                {money.format(tick)}
              </text>
            </g>
          ))}
          {years.map((year, i) =>
            i % yearStep === 0 ? (
              <text
                key={year}
                x={x(year)}
                y={height - 6}
                fontSize={11}
                textAnchor="middle"
                fill="var(--mantine-color-dimmed)"
              >
                {year.slice(0, 4)}
              </text>
            ) : null,
          )}
          {capital.length > 0 && (
            <path
              d={path(capital)}
              fill="none"
              stroke="var(--mantine-color-orange-6)"
              strokeWidth={2}
              strokeDasharray="5 3"
              strokeLinejoin="round"
            />
          )}
          {values.length > 0 && (
            <>
              <path
                d={path(values)}
                fill="none"
                stroke="var(--mantine-color-blue-6)"
                strokeWidth={2}
                strokeLinejoin="round"
              />
              {values.map((p) => (
                <circle
                  key={p.date}
                  cx={x(p.date)}
                  cy={y(p.value)}
                  r={3.5}
                  fill="var(--mantine-color-blue-6)"
                >
                  <title>
                    {formatDate(p.date, locale)} · {money.format(p.value)}
                  </title>
                </circle>
              ))}
            </>
          )}
        </svg>
      )}
    </div>
  );
}

interface ValuationDraft {
  id?: string;
  version?: number;
  date: string;
  value: string;
  note: string;
}

function ValuationForm({
  bookId,
  holdingId,
  currency,
  initial,
  onClose,
}: {
  bookId: string;
  holdingId: string;
  currency: string;
  initial: ValuationDraft;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const change = useHoldingChange(bookId);
  const [draft, setDraft] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const set = (patch: Partial<ValuationDraft>) => setDraft({ ...draft, ...patch });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = valuationInputSchema.safeParse({
      date: draft.date,
      value: decimalInput(draft.value),
      note: draft.note,
    });
    let fits = parsed.success;
    try {
      if (parsed.success) parseAmount(parsed.data.value, currency);
    } catch {
      fits = false;
    }
    if (!parsed.success || !fits) {
      setInvalid(true);
      return;
    }
    change.mutate(
      draft.id
        ? {
            action: "updateValuation",
            id: holdingId,
            valuationId: draft.id,
            body: { ...parsed.data, version: draft.version },
          }
        : { action: "createValuation", id: holdingId, body: parsed.data },
      { onSuccess: onClose },
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <ErrorAlert error={change.error} />
        <Group grow align="flex-start">
          <TextInput
            type="date"
            label={t("holdings.date")}
            required
            value={draft.date}
            onChange={(e) => set({ date: e.currentTarget.value })}
            data-autofocus
          />
          <TextInput
            label={`${t("holdings.value")} (${currency})`}
            required
            inputMode="decimal"
            value={draft.value}
            onChange={(e) => set({ value: e.currentTarget.value })}
          />
        </Group>
        <TextInput
          label={t("holdings.note")}
          maxLength={300}
          value={draft.note}
          onChange={(e) => set({ note: e.currentTarget.value })}
        />
        {invalid && !change.error && (
          <Text c="red" size="sm">
            {t("holdings.invalid")}
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" loading={change.isPending}>
            {t("common.save")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** The page of a holding: its value over time, its valuations and the flows of its categories. */
export function HoldingPage({
  bookId,
  bookCurrency,
  holdingId,
  canEdit,
  onBack,
}: {
  bookId: string;
  bookCurrency: string;
  holdingId: string;
  canEdit: boolean;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const money = useMoney(bookCurrency);
  const reference = useReference(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const holdings = useHoldings(bookId, today());
  const detail = useHolding(bookId, holdingId);
  const loans = useLoans(bookId, today());
  const returns = useReturns(bookId);
  const change = useHoldingChange(bookId);
  const [editing, setEditing] = useState(false);
  const [valuing, setValuing] = useState<ValuationDraft | null>(null);
  const [year, setYear] = useState("all");
  /** The category of the flows listed, chosen from the yearly table. */
  const [category, setCategory] = useState<string | null>(null);
  const holding = holdings.data?.find((h) => h.id === holdingId);

  if (holdings.data && !holding) {
    return (
      <Stack>
        <Button variant="subtle" onClick={onBack} w="fit-content">
          ← {t("holdings.back")}
        </Button>
        <Text c="dimmed">{t("holdings.missing")}</Text>
      </Stack>
    );
  }
  if (!holding || !reference.data) {
    return <ErrorAlert error={holdings.error ?? reference.error} />;
  }

  const type = reference.data.holdingTypes.find((x) => x.id === holding.typeId);
  const subCategoryName = (id: string) => {
    const found = reference.data.subCategories.find((s) => s.id === id);
    return found ? `${nameOf(found.names)}` : "";
  };
  const categoryName = (id: string) => {
    const found = reference.data.categories.find((c) => c.id === id);
    return found ? `${nameOf(found.names)}` : "";
  };
  const linkedLoans = (loans.data ?? []).filter((loan) => holding.loanIds.includes(loan.id));
  const valuations = detail.data?.valuations ?? [];
  const flows = (detail.data?.flows ?? []).filter(
    (flow) =>
      (year === "all" || flow.date.startsWith(`${year}-`)) &&
      (category === null || flow.subCategoryId === category),
  );
  const flowYears = [...new Set((detail.data?.flows ?? []).map((f) => f.date.slice(0, 4)))];
  const minor = (text: string) => parseAmount(text, bookCurrency).minor;
  const scale = 10 ** currencyDigits(bookCurrency);
  const units = (amount: bigint) => Number(amount) / scale;

  // Up to today: what is planned for later is not yet a flow of the holding.
  const now = today();
  const ascending = [...valuations].sort((a, b) => a.date.localeCompare(b.date));
  const capitalFlows = (detail.data?.flows ?? [])
    .filter((flow) => flow.role === "capital" && flow.date <= now)
    .map((flow) => ({ date: flow.date, amount: minor(flow.amount) }));
  const first = ascending[0];
  const returned = returns.data?.holdings.find((h) => h.id === holding.id);
  // A financed holding is charted by what is owned of it, its debt taken off.
  const net = returned?.net ?? null;
  const capital = net
    ? []
    : capitalIn(
        holding.acquisitionDate && holding.acquisitionCost
          ? { date: holding.acquisitionDate, amount: minor(holding.acquisitionCost) }
          : null,
        capitalFlows,
        first ? { date: first.date, amount: minor(first.value) } : null,
      ).map((p) => ({ date: p.date, value: units(p.amount) }));
  const values = net
    ? net
        .map((v) => ({ date: v.date, value: units(minor(v.amount)) }))
        .sort((a, b) => a.date.localeCompare(b.date))
    : ascending.map((v) => ({ date: v.date, value: units(minor(v.value)) }));

  // The sub-categories of its loans that are not one of its own.
  const missing = [
    ...new Set(
      linkedLoans
        .flatMap((loan) => [
          loan.capitalSubCategoryId,
          loan.interestSubCategoryId,
          loan.insuranceSubCategoryId,
          loan.penaltySubCategoryId,
        ])
        .flatMap((id) => (id ? [id] : []))
        .filter((id) => !holding.subCategories.some((c) => c.subCategoryId === id)),
    ),
  ];

  /** Lists the flows of a figure of the yearly table. */
  const showFlows = (subCategoryId: string, at: number) => {
    setCategory(subCategoryId);
    setYear(String(at));
    document.getElementById("holding-flows")?.scrollIntoView({ behavior: "smooth" });
  };

  const amountColor = (flow: Flow) => (flow.amount.startsWith("-") ? "red" : undefined);

  return (
    <Stack>
      <Group justify="space-between" align="flex-start">
        <Stack gap={2}>
          <Button variant="subtle" onClick={onBack} w="fit-content" px={0}>
            ← {t("holdings.back")}
          </Button>
          <Group gap="xs">
            <Title order={3}>{nameOf(holding.names)}</Title>
            {type && (
              <Badge variant="light" color="gray">
                {nameOf(type.names)}
              </Badge>
            )}
            {holding.archived && (
              <Badge variant="outline" color="gray">
                {t("reference.archived")}
              </Badge>
            )}
            {holding.due && (
              <Badge variant="light" color="orange">
                {t("holdings.due")}
              </Badge>
            )}
          </Group>
        </Stack>
        {canEdit && (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ActionIcon variant="subtle" aria-label={t("reference.actions")}>
                ⋯
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => setEditing(true)}>{t("holdings.edit")}</Menu.Item>
              <Menu.Item
                onClick={() =>
                  change.mutate({
                    action: "archive",
                    id: holding.id,
                    archived: !holding.archived,
                    version: holding.version,
                  })
                }
              >
                {holding.archived ? t("reference.restore") : t("reference.archive")}
              </Menu.Item>
              <Menu.Item
                color="red"
                onClick={() =>
                  window.confirm(t("holdings.deleteConfirm", { name: nameOf(holding.names) })) &&
                  change.mutate({ action: "delete", id: holding.id }, { onSuccess: onBack })
                }
              >
                {t("common.delete")}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      <ErrorAlert error={change.error ?? detail.error ?? returns.error} />
      {missing.length > 0 && (
        <Alert color="yellow">
          {t("returns.loanCategories", { categories: missing.map(subCategoryName).join(", ") })}
        </Alert>
      )}

      <Paper withBorder p="md">
        <Stack gap="xs">
          <Group gap="xl" align="flex-start">
            <Stack gap={0}>
              <Text size="xs" c="dimmed">
                {t("holdings.value")}
              </Text>
              <Text fw={700} size="xl">
                {holding.last ? money(holding.last.value) : "–"}
              </Text>
              {holding.last && (
                <Text size="xs" c="dimmed">
                  {formatDate(holding.last.date, i18n.language)}
                </Text>
              )}
            </Stack>
            {holding.acquisitionDate && holding.acquisitionCost && (
              <Stack gap={0}>
                <Text size="xs" c="dimmed">
                  {t("holdings.acquisition")}
                </Text>
                <Text>{money(holding.acquisitionCost)}</Text>
                <Text size="xs" c="dimmed">
                  {formatDate(holding.acquisitionDate, i18n.language)}
                </Text>
              </Stack>
            )}
            {linkedLoans.length > 0 && (
              <Stack gap={0}>
                <Text size="xs" c="dimmed">
                  {t("holdings.loans")}
                </Text>
                {linkedLoans.map((loan) => (
                  <Text key={loan.id} size="sm">
                    {loan.name} · {money(loan.remaining)}
                  </Text>
                ))}
              </Stack>
            )}
            <Stack gap={0}>
              <Text size="xs" c="dimmed">
                {t("holdings.categories")}
              </Text>
              {holding.subCategories.length === 0 && <Text size="sm">–</Text>}
              {holding.subCategories.map((c) => (
                <Text key={c.subCategoryId} size="sm">
                  {subCategoryName(c.subCategoryId)} · {t(`holdings.role.${c.role}`)}
                </Text>
              ))}
            </Stack>
          </Group>
          {values.length > 0 && (
            <Chart
              values={values}
              capital={capital}
              net={net !== null}
              currency={bookCurrency}
              locale={i18n.language}
            />
          )}
        </Stack>
      </Paper>

      {returned && detail.data && (
        <Performance
          key={holding.id}
          holding={holding}
          detail={detail.data}
          returns={returned}
          bookCurrency={bookCurrency}
        />
      )}
      {returned && holding.subCategories.some((c) => c.role === "income") && (
        <Yields
          key={`${holding.id}:${holding.version}`}
          bookId={bookId}
          bookCurrency={bookCurrency}
          holding={holding}
          returns={returned}
          regimes={reference.data.taxRegimes}
          financing={linkedLoans.flatMap((loan) =>
            [
              loan.capitalSubCategoryId,
              loan.interestSubCategoryId,
              loan.insuranceSubCategoryId,
              loan.penaltySubCategoryId,
            ].flatMap((id) => (id ? [id] : [])),
          )}
          subCategoryName={subCategoryName}
          regimeName={nameOf}
          canEdit={canEdit}
        />
      )}
      {returned && returned.years.length > 0 && (
        <YearlyFigures
          returns={returned}
          categoryName={categoryName}
          subCategoryName={subCategoryName}
          bookCurrency={bookCurrency}
          unconverted={returns.data!.unconverted}
          onPick={showFlows}
        />
      )}

      <Stack gap="xs">
        <Group justify="space-between">
          <Title order={4}>{t("holdings.valuations")}</Title>
          {canEdit && (
            <Button
              size="compact-sm"
              variant="light"
              onClick={() => setValuing({ date: now, value: "", note: "" })}
            >
              {t("holdings.addValuation")}
            </Button>
          )}
        </Group>
        {valuations.length === 0 && <Text c="dimmed">{t("holdings.noValuation")}</Text>}
        {valuations.length > 0 && (
          <DataTable minWidth={500}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("holdings.date")}</Table.Th>
                <Table.Th ta="right">{t("holdings.value")}</Table.Th>
                <Table.Th>{t("holdings.note")}</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {valuations.map((valuation: Valuation) => (
                <Table.Tr key={valuation.id}>
                  <Table.Td>{formatDate(valuation.date, i18n.language)}</Table.Td>
                  <Table.Td ta="right">{money(valuation.value)}</Table.Td>
                  <Table.Td>{valuation.note}</Table.Td>
                  <Table.Td>
                    {canEdit && (
                      <Group gap="xs" justify="flex-end" wrap="nowrap">
                        <Button
                          size="compact-sm"
                          variant="subtle"
                          onClick={() =>
                            setValuing({
                              id: valuation.id,
                              version: valuation.version,
                              date: valuation.date,
                              value: valuation.value,
                              note: valuation.note,
                            })
                          }
                        >
                          {t("reference.edit")}
                        </Button>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label={t("common.delete")}
                          onClick={() =>
                            window.confirm(t("holdings.deleteValuationConfirm")) &&
                            change.mutate({
                              action: "deleteValuation",
                              id: holding.id,
                              valuationId: valuation.id,
                            })
                          }
                        >
                          ✕
                        </ActionIcon>
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </DataTable>
        )}
      </Stack>

      <Stack gap="xs" id="holding-flows">
        <Group justify="space-between" align="flex-end">
          <Group gap="sm">
            <Title order={4}>{t("holdings.flows")}</Title>
            {category && (
              <Button size="compact-xs" variant="light" onClick={() => setCategory(null)}>
                {subCategoryName(category)} ✕
              </Button>
            )}
          </Group>
          {flowYears.length > 1 && (
            <Select
              aria-label={t("holdings.year")}
              w={120}
              allowDeselect={false}
              data={[
                { value: "all", label: t("holdings.allYears") },
                ...flowYears.map((y) => ({ value: y, label: y })),
              ]}
              value={year}
              onChange={(value) => value && setYear(value)}
            />
          )}
        </Group>
        {detail.data && flows.length === 0 && <Text c="dimmed">{t("holdings.noFlow")}</Text>}
        {flows.length > 0 && (
          <DataTable minWidth={600}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("holdings.date")}</Table.Th>
                <Table.Th>{t("holdings.flowCategory")}</Table.Th>
                <Table.Th>{t("holdings.flowRole")}</Table.Th>
                <Table.Th>{t("holdings.description")}</Table.Th>
                <Table.Th ta="right">{t("holdings.amount")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {flows.map((flow) => (
                <Table.Tr key={flow.id}>
                  <Table.Td style={{ whiteSpace: "nowrap" }}>
                    {formatDate(flow.date, i18n.language)}
                  </Table.Td>
                  <Table.Td>{subCategoryName(flow.subCategoryId)}</Table.Td>
                  <Table.Td>{t(`holdings.role.${flow.role}`)}</Table.Td>
                  <Table.Td>
                    {flow.description}
                    {!flow.reconciled && (
                      <Badge ml="xs" size="xs" variant="light">
                        {t("holdings.forecast")}
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td ta="right" c={amountColor(flow)}>
                    {money(flow.amount)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </DataTable>
        )}
      </Stack>

      <Modal
        opened={editing}
        onClose={() => setEditing(false)}
        title={t("holdings.edit")}
        size="lg"
      >
        {editing && (
          <HoldingForm
            bookId={bookId}
            bookCurrency={bookCurrency}
            reference={reference.data}
            initial={draftOfHolding(holding)}
            onClose={() => setEditing(false)}
          />
        )}
      </Modal>
      <Modal
        opened={valuing !== null}
        onClose={() => setValuing(null)}
        title={valuing?.id ? t("holdings.editValuation") : t("holdings.addValuation")}
      >
        {valuing && (
          <ValuationForm
            bookId={bookId}
            holdingId={holding.id}
            currency={bookCurrency}
            initial={valuing}
            onClose={() => setValuing(null)}
          />
        )}
      </Modal>
    </Stack>
  );
}
