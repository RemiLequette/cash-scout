import {
  draftFromMapping,
  formatMoney,
  parseAmount,
  type ColumnMapping,
  type MappingDraft,
  type StatementPreview as Preview,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Button,
  FileInput,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNameOf, useReference } from "../reference";
import {
  useAnalyse,
  useBatches,
  useDeleteBatch,
  useFormats,
  useKeepBatch,
  usePreview,
  useSaveFormat,
} from "../statements";
import { FormatEditor, FormatsPanel } from "./Formats";
import { BatchReview } from "./BatchReview";
import { QuickCreate, WithCreate } from "./QuickCreate";
import { RulesPanel } from "./Rules";
import { DataTable } from "../table";

type Money = (amount: string, currency: string) => string;

function useMoney(): Money {
  const { i18n } = useTranslation();
  return (amount, currency) => formatMoney(parseAmount(amount, currency), i18n.language);
}

function ErrorAlert({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  return error ? <Alert color="red">{t("common.error", { message: error.message })}</Alert> : null;
}

/**
 * Reads a bank statement and shows what it holds, line by line, then keeps it
 * as a batch, reviewed line by line and imported into the journal.
 */
export function Statements({ bookId }: { bookId: string }) {
  const { t } = useTranslation();
  const reference = useReference(bookId);
  const formats = useFormats(bookId);
  const analyse = useAnalyse(bookId);
  const preview = usePreview(bookId);
  const keep = useKeepBatch(bookId);
  const saveFormat = useSaveFormat(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const money = useMoney();
  const [accountId, setAccountId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pickedFormat, setFormatId] = useState<string | null>(null);
  // A format deleted meanwhile is no longer chosen.
  const formatId =
    pickedFormat !== null && formats.data?.some((f) => f.id === pickedFormat) !== false
      ? pickedFormat
      : null;
  /** The mapping screen, open on a new format or one of the book. */
  const [editing, setEditing] = useState<{
    id?: string;
    name: string;
    initial: MappingDraft;
  } | null>(null);
  const [liveMapping, setLiveMapping] = useState<ColumnMapping | null>(null);
  const [kept, setKept] = useState<{ lines: number } | null>(null);
  const [creating, setCreating] = useState(false);

  const accounts = (reference.data?.accounts ?? [])
    .filter((a) => !a.archived)
    .sort((a, b) => nameOf(a.names).localeCompare(nameOf(b.names)));
  const analysis = analyse.data;
  const rows = analysis?.rows ?? null;

  function chooseFile(next: File | null) {
    setFile(next);
    setFormatId(null);
    setEditing(null);
    setKept(null);
    keep.reset();
    analyse.reset();
    if (!next) return;
    analyse.mutate(next, {
      onSuccess: (result) => {
        if (result.formatId) setFormatId(result.formatId);
        else setEditing({ name: "", initial: result.proposal });
      },
    });
  }

  function editFormat(id: string) {
    const format = formats.data?.find((f) => f.id === id);
    if (!format || !rows) return;
    const headers = rows[format.mapping.headerRow ?? 0] ?? format.headers;
    setEditing({ id, name: format.name, initial: draftFromMapping(headers, format.mapping) });
  }

  // The preview follows the account, the file and the format, or the mapping being made.
  const request =
    !accountId || !file
      ? null
      : editing
        ? liveMapping && { mapping: liveMapping }
        : formatId && { format: formatId };
  const requestKey = request ? JSON.stringify(request) : null;
  useEffect(() => {
    if (!requestKey || !accountId || !file) {
      preview.reset();
      return;
    }
    const timer = setTimeout(
      () => preview.mutate({ file, accountId, ...(JSON.parse(requestKey) as object) }),
      300,
    );
    return () => clearTimeout(timer);
    // preview is a new object on each render; the key says what to read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, accountId, file]);
  const onMapping = useCallback((mapping: ColumnMapping | null) => setLiveMapping(mapping), []);

  function keepBatch() {
    if (!accountId || !formatId || !file || editing) return;
    keep.mutate(
      { file, format: formatId, accountId },
      {
        onSuccess: (batch) => {
          setKept({ lines: batch.lines });
          setAccountId(null);
          setFile(null);
          setFormatId(null);
          analyse.reset();
        },
      },
    );
  }

  return (
    <Stack gap="xl">
      <Stack>
        <Title order={4}>{t("statements.title")}</Title>
        <Text size="sm" c="dimmed">
          {t("statements.intro")}
        </Text>
        <Paper withBorder p="md">
          <SimpleGrid cols={{ base: 1, sm: 3 }} style={{ alignItems: "start" }}>
            <WithCreate label={t("reference.newAccount")} onCreate={() => setCreating(true)}>
              <Select
                label={t("statements.account")}
                data={accounts.map((a) => ({ value: a.id, label: nameOf(a.names) }))}
                value={accountId}
                onChange={setAccountId}
              />
            </WithCreate>
            <FileInput
              label={t("statements.file")}
              placeholder={t("statements.choose")}
              accept=".csv,.txt,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              clearable
              value={file}
              onChange={chooseFile}
            />
            {analysis && !editing && (
              <Stack gap={4}>
                <Select
                  label={t("statements.format")}
                  data={(formats.data ?? []).map((f) => ({ value: f.id, label: f.name }))}
                  value={formatId}
                  onChange={setFormatId}
                />
                <Group gap="xs">
                  <Button
                    size="compact-sm"
                    variant="subtle"
                    disabled={!formatId}
                    onClick={() => formatId && editFormat(formatId)}
                  >
                    {t("statements.formats.edit")}
                  </Button>
                  <Button
                    size="compact-sm"
                    variant="subtle"
                    onClick={() => setEditing({ name: "", initial: analysis.proposal })}
                  >
                    {t("statements.formats.new")}
                  </Button>
                </Group>
              </Stack>
            )}
          </SimpleGrid>
        </Paper>
        {editing && rows && (
          <FormatEditor
            key={editing.id ?? "new"}
            rows={rows}
            initial={editing.initial}
            name={editing.name}
            saving={saveFormat.isPending}
            error={saveFormat.error}
            onMapping={onMapping}
            onSave={(format) =>
              saveFormat.mutate(
                { id: editing.id, format },
                {
                  onSuccess: (saved) => {
                    setFormatId(saved.id);
                    setEditing(null);
                    setLiveMapping(null);
                  },
                },
              )
            }
            onCancel={() => {
              saveFormat.reset();
              setEditing(null);
              setLiveMapping(null);
            }}
          />
        )}
        <ErrorAlert error={analyse.error ?? preview.error ?? keep.error} />
        {kept && <Alert color="teal">{t("statements.kept", { count: kept.lines })}</Alert>}
        {preview.data && request && (
          <PreviewResult
            preview={preview.data}
            money={money}
            keeping={keep.isPending}
            canKeep={!editing && formatId !== null}
            onKeep={keepBatch}
          />
        )}
      </Stack>
      <SavedBatches bookId={bookId} />
      <RulesPanel bookId={bookId} />
      <FormatsPanel bookId={bookId} />
      {creating && (
        <QuickCreate
          kind="account"
          bookId={bookId}
          onClose={() => setCreating(false)}
          onCreated={(id) => setAccountId(id)}
        />
      )}
    </Stack>
  );
}

function PreviewResult({
  preview,
  money,
  keeping,
  canKeep,
  onKeep,
}: {
  preview: Preview;
  money: Money;
  keeping: boolean;
  canKeep: boolean;
  onKeep: () => void;
}) {
  const { t } = useTranslation();
  const { lines, errors, balanceBreaks, accountNumbers, currency } = preview;
  const dates = lines.map((l) => l.date).sort();
  return (
    <Stack>
      <Paper withBorder p="md">
        <Group justify="space-between" align="flex-start">
          <Stack gap={4}>
            <Text fw={600}>
              {t("statements.summary", {
                count: lines.length,
                from: dates[0] ?? "",
                to: dates.at(-1) ?? "",
              })}
            </Text>
            <Text size="sm">
              {t("statements.total", { amount: money(preview.total, currency) })}
            </Text>
            {accountNumbers.length > 0 && (
              <Text size="sm" c="dimmed">
                {t("statements.accountNumbers", { numbers: accountNumbers.join(", ") })}
              </Text>
            )}
          </Stack>
          <Button onClick={onKeep} loading={keeping} disabled={!canKeep || lines.length === 0}>
            {t("statements.keep")}
          </Button>
        </Group>
      </Paper>
      {errors.length > 0 && (
        <Alert color="red" title={t("statements.unreadable", { count: errors.length })}>
          {errors.slice(0, 10).map((e) => (
            <Text size="sm" key={e.row}>
              {t("statements.errorLine", { row: e.row, message: e.message })}
            </Text>
          ))}
        </Alert>
      )}
      {balanceBreaks.length > 0 && (
        <Alert color="orange" title={t("statements.breaks", { count: balanceBreaks.length })}>
          <Text size="sm" mb={4}>
            {t("statements.breaksHint")}
          </Text>
          {balanceBreaks.slice(0, 10).map((b) => (
            <Text size="sm" key={b.date}>
              {t("statements.breakLine", {
                date: b.date,
                expected: money(b.expected, currency),
                found: money(b.found, currency),
              })}
            </Text>
          ))}
        </Alert>
      )}
      <LinesTable lines={lines} currency={currency} money={money} />
    </Stack>
  );
}

/** The statements kept for review, and the lines of the one that is open. */
function SavedBatches({ bookId }: { bookId: string }) {
  const { t, i18n } = useTranslation();
  const reference = useReference(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const batches = useBatches(bookId);
  const remove = useDeleteBatch(bookId);
  const [openId, setOpenId] = useState<string | null>(null);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });

  if (!batches.data || batches.data.length === 0) return null;
  return (
    <Stack>
      <Title order={4}>{t("statements.saved")}</Title>
      <ErrorAlert error={batches.error ?? remove.error} />
      <DataTable minWidth={700} highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("statements.file")}</Table.Th>
            <Table.Th>{t("statements.account")}</Table.Th>
            <Table.Th>{t("statements.period")}</Table.Th>
            <Table.Th ta="right">{t("statements.lines")}</Table.Th>
            <Table.Th ta="right">{t("statements.toReview")}</Table.Th>
            <Table.Th>{t("statements.addedOn")}</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {batches.data.map((batch) => (
            <Table.Tr
              key={batch.id}
              bg={batch.id === openId ? "var(--mantine-color-blue-light)" : undefined}
            >
              <Table.Td>{batch.fileName}</Table.Td>
              <Table.Td>
                {nameOf(
                  reference.data?.accounts.find((a) => a.id === batch.accountId)?.names ?? {},
                )}
              </Table.Td>
              <Table.Td style={{ whiteSpace: "nowrap" }}>
                {batch.from} → {batch.to}
              </Table.Td>
              <Table.Td ta="right">{batch.lines}</Table.Td>
              <Table.Td ta="right">{batch.toReview}</Table.Td>
              <Table.Td>{date.format(new Date(batch.createdAt))}</Table.Td>
              <Table.Td>
                <Group gap="xs" justify="flex-end" wrap="nowrap">
                  <Button
                    size="compact-sm"
                    variant="light"
                    onClick={() => setOpenId(batch.id === openId ? null : batch.id)}
                  >
                    {batch.id === openId ? t("statements.close") : t("statements.open")}
                  </Button>
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    aria-label={t("common.delete")}
                    loading={remove.isPending && remove.variables === batch.id}
                    onClick={() => {
                      if (
                        !window.confirm(t("statements.deleteConfirm", { name: batch.fileName }))
                      ) {
                        return;
                      }
                      remove.mutate(batch.id, {
                        onSuccess: () =>
                          setOpenId((current) => (current === batch.id ? null : current)),
                      });
                    }}
                  >
                    ✕
                  </ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </DataTable>
      {openId && <BatchReview key={openId} bookId={bookId} batchId={openId} />}
    </Stack>
  );
}

function LinesTable({
  lines,
  currency,
  money,
}: {
  lines: Preview["lines"];
  currency: string;
  money: Money;
}) {
  const { t } = useTranslation();
  return (
    <Table.ScrollContainer minWidth={700} h={520}>
      <Table stickyHeader highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("statements.date")}</Table.Th>
            <Table.Th>{t("statements.counterparty")}</Table.Th>
            <Table.Th>{t("statements.label")}</Table.Th>
            <Table.Th>{t("statements.bankCategory")}</Table.Th>
            <Table.Th ta="right">{t("statements.amount")}</Table.Th>
            <Table.Th ta="right">{t("statements.balance")}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {lines.map((line) => (
            <Table.Tr key={line.row}>
              <Table.Td style={{ whiteSpace: "nowrap" }}>{line.date}</Table.Td>
              <Table.Td>{line.counterparty}</Table.Td>
              <Table.Td>
                <Text size="sm" title={line.memo || undefined}>
                  {line.label}
                </Text>
              </Table.Td>
              <Table.Td>
                <Text size="xs" c="dimmed">
                  {line.bankCategory}
                </Text>
              </Table.Td>
              <Table.Td
                ta="right"
                c={line.amount.startsWith("-") ? "red" : undefined}
                style={{ whiteSpace: "nowrap" }}
              >
                {money(line.amount, currency)}
              </Table.Td>
              <Table.Td ta="right" c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {line.balance === null ? "" : money(line.balance, currency)}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
