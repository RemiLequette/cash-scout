import { parseAmount, valuationInputSchema } from "@cash-scout/domain";
import { Alert, Badge, Group, Stack, Table, Text, TextInput, Title, Tooltip } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHoldingChange, useHoldings, type Holding, type Valuation } from "../holdings";
import { decimalInput, formatDate, today } from "../journal";
import { useNameOf, useReference, type Reference } from "../reference";
import { DataTable } from "../table";
import { useMoney } from "./Holdings";

/** What the two fields of a line hold as the server has them. */
const savedOf = (holding: Holding) => ({
  value: holding.current?.value ?? "",
  note: holding.current?.note ?? "",
});

/**
 * One holding of the statement: its last value, and the value of the day with a
 * note, each saved as soon as the field is left.
 */
function Line({
  bookId,
  bookCurrency,
  date,
  holding,
  reference,
  canEdit,
}: {
  bookId: string;
  bookCurrency: string;
  date: string;
  holding: Holding;
  reference: Reference;
  canEdit: boolean;
}) {
  const { t, i18n } = useTranslation();
  const money = useMoney(bookCurrency);
  const nameOf = useNameOf(reference.defaultLanguage);
  const change = useHoldingChange(bookId);
  const type = reference.holdingTypes.find((x) => x.id === holding.typeId);

  // The fields keep what is typed; a change made elsewhere shows only where they were not touched.
  const saved = savedOf(holding);
  const [local, setLocal] = useState(saved);
  const typed = useRef(local);
  useEffect(() => {
    typed.current = local;
  });
  const base = useRef(saved);
  /** The valuation of the day as this line knows it, ahead of the reload that follows a save. */
  const known = useRef(holding.current);
  const busy = useRef(false);
  const again = useRef(false);
  useEffect(() => {
    setLocal((now) => ({
      value: now.value === base.current.value ? saved.value : now.value,
      note: now.note === base.current.note ? saved.note : now.note,
    }));
    base.current = saved;
    if (!busy.current) known.current = holding.current;
    // The values, not the objects, say when the server's copy changed.
  }, [saved.value, saved.note, holding.current?.id, holding.current?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function saveOnce() {
    setProblem(null);
    const now = typed.current;
    const text = decimalInput(now.value);
    const current = known.current;
    try {
      if (text === "") {
        if (!current) return;
        // An emptied value takes the day's valuation away.
        if (window.confirm(t("holdings.deleteValuationConfirm"))) {
          await change.mutateAsync({
            action: "deleteValuation",
            id: holding.id,
            valuationId: current.id,
          });
          known.current = null;
          setDone(true);
        } else {
          base.current = { value: current.value, note: current.note };
          setLocal(base.current);
        }
        return;
      }
      const parsed = valuationInputSchema.safeParse({ date, value: text, note: now.note });
      let fits = parsed.success;
      try {
        if (parsed.success) parseAmount(parsed.data.value, bookCurrency);
      } catch {
        fits = false;
      }
      if (!parsed.success || !fits) {
        setProblem(t("holdings.invalid"));
        return;
      }
      if (
        current &&
        parseAmount(current.value, bookCurrency).minor ===
          parseAmount(parsed.data.value, bookCurrency).minor &&
        current.note === parsed.data.note
      ) {
        return;
      }
      const result = (
        current
          ? await change.mutateAsync({
              action: "updateValuation",
              id: holding.id,
              valuationId: current.id,
              body: { ...parsed.data, version: current.version },
            })
          : await change.mutateAsync({
              action: "createValuation",
              id: holding.id,
              body: parsed.data,
            })
      ) as Valuation;
      known.current = result;
      base.current = { value: result.value, note: result.note };
      // What was typed shows as saved, unless the field moved on meanwhile.
      setLocal((latest) => ({
        value: decimalInput(latest.value) === parsed.data.value ? result.value : latest.value,
        note: latest.note === parsed.data.note ? result.note : latest.note,
      }));
      setDone(true);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  /** One save at a time: what is typed while one runs is saved right after it. */
  async function save() {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        await saveOnce();
      } while (again.current);
    } finally {
      busy.current = false;
    }
  }

  return (
    <Table.Tr>
      <Table.Td>
        <Text>{nameOf(holding.names)}</Text>
        {type && (
          <Text size="xs" c="dimmed">
            {nameOf(type.names)}
          </Text>
        )}
      </Table.Td>
      <Table.Td ta="right">
        {holding.previous ? money(holding.previous.value) : ""}
        {holding.previous && (
          <Text size="xs" c="dimmed">
            {formatDate(holding.previous.date, i18n.language)}
          </Text>
        )}
      </Table.Td>
      <Table.Td w={170}>
        <TextInput
          aria-label={t("holdings.newValue")}
          inputMode="decimal"
          disabled={!canEdit}
          value={local.value}
          error={problem ? true : undefined}
          onChange={(e) => {
            setDone(false);
            setLocal({ ...local, value: e.currentTarget.value });
          }}
          onBlur={save}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </Table.Td>
      <Table.Td>
        <TextInput
          aria-label={t("holdings.note")}
          maxLength={300}
          disabled={!canEdit}
          value={local.note}
          onChange={(e) => {
            setDone(false);
            setLocal({ ...local, note: e.currentTarget.value });
          }}
          onBlur={save}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        {problem && (
          <Text size="xs" c="red">
            {problem}
          </Text>
        )}
      </Table.Td>
      <Table.Td w={150}>
        {change.isPending && (
          <Text size="xs" c="dimmed">
            …
          </Text>
        )}
        {!change.isPending && holding.due && (
          <Tooltip
            label={t("holdings.dueText", { count: type?.frequency ?? 0 })}
            disabled={!type?.frequency}
          >
            <Badge color="orange" variant="light">
              {t("holdings.due")}
            </Badge>
          </Tooltip>
        )}
        {!change.isPending && !holding.due && (done || holding.current) && !problem && (
          <Text size="xs" c="teal">
            ✓
          </Text>
        )}
      </Table.Td>
    </Table.Tr>
  );
}

/** One line per holding: the new value and its note, saved as soon as they are entered. */
export function Statement({
  bookId,
  bookCurrency,
  canEdit,
}: {
  bookId: string;
  bookCurrency: string;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const reference = useReference(bookId);
  const [date, setDate] = useState(today());
  const holdings = useHoldings(bookId, date);
  const open = (holdings.data ?? []).filter((h) => !h.archived);

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Title order={3}>{t("holdings.statement")}</Title>
        <TextInput
          type="date"
          label={t("holdings.statementDate")}
          value={date}
          onChange={(e) => e.currentTarget.value && setDate(e.currentTarget.value)}
        />
      </Group>
      {(holdings.error ?? reference.error) && (
        <Alert color="red">
          {t("common.error", { message: (holdings.error ?? reference.error)!.message })}
        </Alert>
      )}
      {holdings.data && open.length === 0 && <Text c="dimmed">{t("holdings.none")}</Text>}
      {reference.data && open.length > 0 && (
        <DataTable minWidth={760}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("holdings.name")}</Table.Th>
              <Table.Th ta="right">{t("holdings.lastValue")}</Table.Th>
              <Table.Th>{t("holdings.newValue")}</Table.Th>
              <Table.Th>{t("holdings.note")}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {open.map((holding) => (
              <Line
                key={`${date}:${holding.id}`}
                bookId={bookId}
                bookCurrency={bookCurrency}
                date={date}
                holding={holding}
                reference={reference.data}
                canEdit={canEdit}
              />
            ))}
          </Table.Tbody>
        </DataTable>
      )}
    </Stack>
  );
}
