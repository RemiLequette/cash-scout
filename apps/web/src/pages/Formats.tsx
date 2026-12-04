import {
  dateFormats,
  draftFromMapping,
  draftProblems,
  mappingFromDraft,
  multiColumnFields,
  statementFields,
  type ColumnMapping,
  type ImportFormatInput,
  type MappingDraft,
  type StatementField,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteFormat, useFormats, useSaveFormat, type ImportFormat } from "../statements";
import { DataTable } from "../table";

function ErrorAlert({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  return error ? <Alert color="red">{t("common.error", { message: error.message })}</Alert> : null;
}

/** Up to three values of a column below the header line, for its option. */
function samplesOf(rows: readonly (readonly string[])[], headerRow: number, column: number) {
  return rows
    .slice(headerRow + 1)
    .map((row) => (row[column] ?? "").trim())
    .filter((v) => v !== "")
    .slice(0, 3);
}

export interface FormatEditorProps {
  /** The first lines of the file at hand; none when a format is edited without a file. */
  rows: string[][] | null;
  /** The headers of the format edited without a file. */
  storedHeaders?: string[] | undefined;
  initial: MappingDraft;
  name: string;
  saving: boolean;
  error: Error | null;
  /** The mapping as it stands, or null while it is incomplete: for the preview. */
  onMapping?: ((mapping: ColumnMapping | null) => void) | undefined;
  onSave: (format: ImportFormatInput) => void;
  onCancel: () => void;
}

/** Which column of the file is which field of a statement line, and how its values read. */
export function FormatEditor({
  rows,
  storedHeaders,
  initial,
  name: initialName,
  saving,
  error,
  onMapping,
  onSave,
  onCancel,
}: FormatEditorProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<MappingDraft>(initial);
  const [name, setName] = useState(initialName);
  const headers = useMemo(
    () => (rows ? (rows[draft.headerRow] ?? []) : (storedHeaders ?? [])),
    [rows, storedHeaders, draft.headerRow],
  );
  const problems = draftProblems(draft);
  const mapping = useMemo(
    () => (problems.length === 0 ? mappingFromDraft(headers, draft) : null),
    // problems derive from draft
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [headers, draft],
  );

  useEffect(() => {
    onMapping?.(mapping);
  }, [mapping, onMapping]);

  const required = (key: string) =>
    problems.includes(key) ? t("statements.formats.required") : undefined;
  /** The field a column is read as, if any. */
  const fieldOf = (column: number) =>
    statementFields.find((field) => draft.columns[field]?.includes(column)) ?? null;
  const usedElsewhere = (field: StatementField, column: number) =>
    (draft.columns[field] ?? []).some((c) => c !== column);
  /** Reads a column as a field, or as nothing; a single-column field leaves its former column. */
  const assign = (column: number, field: StatementField | null) =>
    setDraft((d) => {
      const columns: MappingDraft["columns"] = {};
      for (const f of statementFields) {
        const kept = (d.columns[f] ?? []).filter((c) => c !== column);
        if (kept.length > 0) columns[f] = kept;
      }
      if (field) {
        columns[field] = multiColumnFields.includes(field)
          ? [...(columns[field] ?? []), column].sort((a, b) => a - b)
          : [column];
      }
      return { ...d, columns };
    });
  /** The fields a column can still be read as: those no other column is, joinable ones aside. */
  const choices = (column: number) =>
    statementFields
      .filter((field) => {
        if (multiColumnFields.includes(field)) return true;
        if (usedElsewhere(field, column)) return false;
        // One signed amount, or a debit and a credit.
        if (field === "amount")
          return !usedElsewhere("debit", column) && !usedElsewhere("credit", column);
        if (field === "debit" || field === "credit") return !usedElsewhere("amount", column);
        return true;
      })
      .map((field) => ({ value: field, label: t(`statements.formats.fields.${field}`) }));
  const tagInvalid = Boolean(draft.counterpartyTag && !/^[A-Z]{2,8}$/.test(draft.counterpartyTag));
  /** Everything that keeps the format from being saved, said beside the button. */
  const missing = [
    name.trim() === "" ? t("statements.formats.name") : null,
    ...(["date", "amount", "label"] as const)
      .filter((field) => problems.includes(field))
      .map((field) => t(`statements.formats.fields.${field}`)),
    problems.includes("dateFormat") ? t("statements.formats.dateFormat") : null,
  ].filter((item): item is string => item !== null);
  // The tag only helps a structured description, such as ABN AMRO's /TRTP/…/NAME/…/.
  const structured =
    draft.counterpartyTag !== undefined ||
    (rows !== null &&
      (draft.columns.label ?? []).some((column) =>
        samplesOf(rows, draft.headerRow, column).some((v) => /\/[A-Z]{2,8}\//.test(v)),
      ));

  return (
    <Paper withBorder p="md">
      <Stack>
        <Group align="flex-end">
          <TextInput
            label={t("statements.formats.name")}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            required
            style={{ flex: 1 }}
          />
          {rows && (
            <NumberInput
              label={t("statements.formats.headerRow")}
              min={1}
              max={rows.length}
              w={160}
              value={draft.headerRow + 1}
              onChange={(value) =>
                typeof value === "number" &&
                setDraft((d) => ({ ...d, headerRow: value - 1, columns: {} }))
              }
            />
          )}
        </Group>
        <DataTable minWidth={500}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("statements.formats.fileColumn")}</Table.Th>
              {rows && <Table.Th>{t("statements.formats.sample")}</Table.Th>}
              <Table.Th>{t("statements.formats.meaning")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {headers.map((header, index) => (
              <Table.Tr key={index}>
                <Table.Td>
                  {header.trim() || t("statements.formats.column", { n: index + 1 })}
                </Table.Td>
                {rows && (
                  <Table.Td maw={260}>
                    <Text size="sm" c="dimmed" truncate>
                      {samplesOf(rows, draft.headerRow, index).join(" · ")}
                    </Text>
                  </Table.Td>
                )}
                <Table.Td w={240}>
                  <Select
                    aria-label={t("statements.formats.meaning")}
                    placeholder={t("statements.formats.ignored")}
                    data={choices(index)}
                    value={fieldOf(index)}
                    clearable
                    onChange={(value) => assign(index, value as StatementField | null)}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
        <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }}>
          {structured && (
            <TextInput
              label={t("statements.formats.fields.counterpartyTag")}
              placeholder="NAME"
              value={draft.counterpartyTag ?? ""}
              onChange={(e) => {
                const value = e.currentTarget.value.toUpperCase();
                setDraft((d) => ({ ...d, counterpartyTag: value || undefined }));
              }}
              error={tagInvalid ? t("statements.formats.tagInvalid") : undefined}
            />
          )}
          <Select
            label={t("statements.formats.dateFormat")}
            data={dateFormats.map((f) => ({
              value: f,
              label: t(`statements.formats.dateFormats.${f}`),
            }))}
            value={draft.dateFormat ?? null}
            error={required("dateFormat")}
            onChange={(value) =>
              setDraft((d) => ({
                ...d,
                dateFormat: (value as MappingDraft["dateFormat"]) ?? undefined,
              }))
            }
          />
          <Select
            label={t("statements.formats.decimal")}
            data={[
              { value: ",", label: "1 234,56" },
              { value: ".", label: "1,234.56" },
            ]}
            value={draft.decimal}
            allowDeselect={false}
            onChange={(value) => value && setDraft((d) => ({ ...d, decimal: value as "," | "." }))}
          />
          <Select
            label={t("statements.formats.balanceDecimal")}
            data={[
              { value: ",", label: "1 234,56" },
              { value: ".", label: "1,234.56" },
            ]}
            value={draft.balanceDecimal ?? draft.decimal}
            allowDeselect={false}
            onChange={(value) =>
              value && setDraft((d) => ({ ...d, balanceDecimal: value as "," | "." }))
            }
          />
        </SimpleGrid>
        <ErrorAlert error={error} />
        <Group justify="flex-end">
          {missing.length > 0 && (
            <Text size="sm" c="red" mr="auto">
              {t("statements.formats.missing", { fields: missing.join(", ") })}
            </Text>
          )}
          {problems.includes("amountTwice") && (
            <Text size="sm" c="red" mr="auto">
              {t("statements.formats.amountTwice")}
            </Text>
          )}
          <Button variant="default" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button
            loading={saving}
            disabled={!mapping || name.trim() === "" || tagInvalid}
            onClick={() => mapping && onSave({ name: name.trim(), headers, mapping })}
          >
            {t("common.save")}
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}

/** The import formats of the book: renamed and remapped from their stored headers, or deleted. */
export function FormatsPanel({ bookId }: { bookId: string }) {
  const { t, i18n } = useTranslation();
  const formats = useFormats(bookId);
  const save = useSaveFormat(bookId);
  const remove = useDeleteFormat(bookId);
  const [editing, setEditing] = useState<ImportFormat | null>(null);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  const list = formats.data ?? [];

  return (
    <Stack>
      <Title order={4}>{t("statements.formats.title")}</Title>
      <ErrorAlert error={formats.error ?? remove.error} />
      {list.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("statements.formats.none")}
        </Text>
      ) : (
        <DataTable minWidth={500} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("statements.formats.name")}</Table.Th>
              <Table.Th ta="right">{t("statements.formats.columns")}</Table.Th>
              <Table.Th>{t("statements.formats.lastUsed")}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.map((format) => (
              <Table.Tr
                key={format.id}
                bg={format.id === editing?.id ? "var(--mantine-color-blue-light)" : undefined}
              >
                <Table.Td>{format.name}</Table.Td>
                <Table.Td ta="right">{format.headers.length}</Table.Td>
                <Table.Td>
                  {format.lastUsedAt ? date.format(new Date(format.lastUsedAt)) : ""}
                </Table.Td>
                <Table.Td>
                  <Group gap="xs" justify="flex-end" wrap="nowrap">
                    <Button
                      size="compact-sm"
                      variant="light"
                      onClick={() => {
                        save.reset();
                        setEditing(format.id === editing?.id ? null : format);
                      }}
                    >
                      {t("statements.formats.edit")}
                    </Button>
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      aria-label={t("common.delete")}
                      loading={remove.isPending && remove.variables === format.id}
                      onClick={() => {
                        if (
                          !window.confirm(
                            t("statements.formats.deleteConfirm", { name: format.name }),
                          )
                        )
                          return;
                        remove.mutate(format.id, {
                          onSuccess: () => setEditing((e) => (e?.id === format.id ? null : e)),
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
      )}
      {editing && (
        <FormatEditor
          key={editing.id}
          rows={null}
          storedHeaders={editing.headers}
          initial={draftFromMapping(editing.headers, editing.mapping)}
          name={editing.name}
          saving={save.isPending}
          error={save.error}
          onSave={(format) =>
            save.mutate({ id: editing.id, format }, { onSuccess: () => setEditing(null) })
          }
          onCancel={() => setEditing(null)}
        />
      )}
    </Stack>
  );
}
