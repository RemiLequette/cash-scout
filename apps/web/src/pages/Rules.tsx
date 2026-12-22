import {
  normaliseHeader,
  parseAmount,
  ruleInputSchema,
  ruleMatches,
  type RuleInput,
  type RuleTarget,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useProjectOptions, useProjects } from "../projects";
import { useNameOf, useReference, useSubCategoryOptions, type Reference } from "../reference";
import {
  useDeleteRule,
  useFormats,
  useOrderRules,
  useRules,
  useSaveRule,
  type ImportFormat,
  type Rule,
} from "../statements";
import { decimalInput } from "../journal";
import { FixedParts, newFixedPart, type FixedPartDraft } from "./FixedParts";
import { QuickCreate, WithCreate } from "./QuickCreate";
import { DataTable } from "../table";

function ErrorAlert({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  return error ? <Alert color="red">{t("common.error", { message: error.message })}</Alert> : null;
}

/** The statement lines a rule form shows how many it would touch. */
export interface RuleSample {
  currency: string;
  /** The format of the batch the lines come from, and the headers of its file. */
  formatId: string | null;
  headers: string[];
  /** A name to start a new sub-category from. */
  suggestedName?: string;
  lines: { amount: string; cells: string[] }[];
}

interface Draft {
  name: string;
  formatId: string | null;
  text: string;
  column: string | null;
  columnText: string;
  direction: "any" | "in" | "out";
  minAmount: string;
  maxAmount: string;
  subCategoryId: string | null;
  description: string;
  ignore: boolean;
  /** The label. */
  projectId: string | null;
  /** For a sub-category of a transfer nature. */
  transferAccountId: string | null;
  /** Otherwise, the fixed parts of a split, the sub-category being the remainder's. */
  splitting: boolean;
  parts: FixedPartDraft[];
}

const blank: Draft = {
  name: "",
  formatId: null,
  text: "",
  column: null,
  columnText: "",
  direction: "any",
  minAmount: "",
  maxAmount: "",
  subCategoryId: null,
  description: "",
  ignore: false,
  projectId: null,
  transferAccountId: null,
  splitting: false,
  parts: [newFixedPart()],
};

export function draftOf(rule: Partial<Rule>): Draft {
  return {
    name: rule.name ?? "",
    formatId: rule.formatId ?? null,
    text: rule.text ?? "",
    column: rule.column ?? null,
    columnText: rule.columnText ?? "",
    direction: rule.direction ?? "any",
    minAmount: rule.minAmount ?? "",
    maxAmount: rule.maxAmount ?? "",
    subCategoryId: rule.subCategoryId ?? null,
    description: rule.description ?? "",
    ignore: rule.ignore ?? false,
    projectId: rule.projectId ?? null,
    transferAccountId: rule.transferAccountId ?? null,
    splitting: (rule.parts?.length ?? 0) > 0,
    parts: rule.parts?.length ? rule.parts.map((p) => ({ ...p })) : [newFixedPart()],
  };
}

/** The request body; `transfer` says the sub-category is of a transfer nature. */
const input = (draft: Draft, transfer: boolean): RuleInput => ({
  name: draft.name.trim() || draft.text.trim() || draft.columnText.trim(),
  formatId: draft.formatId,
  text: draft.text,
  // A common rule looks at no column.
  column: draft.formatId ? draft.column : null,
  columnText: draft.formatId ? draft.columnText : null,
  direction: draft.direction,
  minAmount: draft.minAmount.trim().replace(",", ".") || null,
  maxAmount: draft.maxAmount.trim().replace(",", ".") || null,
  subCategoryId: draft.ignore ? null : draft.subCategoryId,
  description: draft.description,
  ignore: draft.ignore,
  projectId: draft.ignore || transfer ? null : draft.projectId,
  transferAccountId: !draft.ignore && transfer ? draft.transferAccountId : null,
  parts:
    !draft.ignore && !transfer && draft.splitting
      ? draft.parts.map((part) => ({
          subCategoryId: part.subCategoryId ?? "",
          description: part.description,
          amount: decimalInput(part.amount),
        }))
      : null,
});

/** Creates or changes a rule; with a sample of statement lines, says how many it fits. */
export function RuleForm(props: {
  bookId: string;
  ruleId?: string;
  initial: Draft;
  sample?: RuleSample;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const reference = useReference(props.bookId);
  const formats = useFormats(props.bookId);
  return reference.data && formats.data ? (
    <RuleFormBody {...props} reference={reference.data} formats={formats.data} />
  ) : null;
}

/** The headers of a format, each name once (Boursorama has two "Solde"). */
function columnsOf(format: ImportFormat | undefined): string[] {
  const seen = new Set<string>();
  return (format?.headers ?? []).filter((header) => {
    const name = normaliseHeader(header);
    if (name === "" || seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

const COMMON = "common";

function RuleFormBody({
  bookId,
  ruleId,
  initial,
  sample,
  onClose,
  onSaved,
  reference,
  formats,
}: {
  bookId: string;
  ruleId?: string;
  initial: Draft;
  sample?: RuleSample;
  onClose: () => void;
  onSaved?: () => void;
  reference: Reference;
  formats: ImportFormat[];
}) {
  const { t } = useTranslation();
  const save = useSaveRule(bookId);
  const [draft, setDraft] = useState(initial);
  const [creating, setCreating] = useState(false);
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));

  const options = useSubCategoryOptions(reference, initial.subCategoryId ?? undefined);
  const nameOf = useNameOf(reference.defaultLanguage);
  const labels = useProjectOptions(bookId, [initial.projectId]);
  const transferNatures = new Set(reference.natures.filter((n) => n.transfer).map((n) => n.id));
  // A split counts in the totals: none of its parts is a transfer.
  const partOptions = useSubCategoryOptions(
    reference,
    undefined,
    reference.categories.filter((c) => !transferNatures.has(c.natureId)).map((c) => c.id),
  );
  const chosenSub = reference.subCategories.find((s) => s.id === draft.subCategoryId);
  const transfer = transferNatures.has(
    reference.categories.find((c) => c.id === chosenSub?.categoryId)?.natureId ?? "",
  );
  const accounts = reference.accounts
    .filter((a) => !a.archived || a.id === initial.transferAccountId)
    .map((a) => ({ value: a.id, label: nameOf(a.names) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const parsed = ruleInputSchema.safeParse(input(draft, transfer));
  // A transfer needs its other account.
  const missingAccount = !draft.ignore && transfer && !draft.transferAccountId;
  const format = formats.find((f) => f.id === draft.formatId);
  // A rule of another format never sees these lines.
  const touched =
    parsed.success && sample && (draft.formatId === null || draft.formatId === sample.formatId)
      ? sample.lines.filter((line) => {
          const target: RuleTarget = {
            currency: sample.currency,
            amount: parseAmount(line.amount, sample.currency).minor,
            cells: line.cells,
            headers: sample.headers,
          };
          return ruleMatches(parsed.data, target);
        }).length
      : null;

  return (
    <Modal opened onClose={onClose} title={t("statements.rules.form")} size="lg">
      <Stack>
        <TextInput
          label={t("statements.rules.name")}
          placeholder={draft.text || draft.columnText}
          maxLength={100}
          value={draft.name}
          onChange={(e) => set({ name: e.currentTarget.value })}
        />
        <Text fw={600} size="sm">
          {t("statements.rules.conditions")}
        </Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
            label={t("statements.rules.format")}
            allowDeselect={false}
            data={[
              { value: COMMON, label: t("statements.rules.common") },
              ...formats.map((f) => ({ value: f.id, label: f.name })),
            ]}
            value={draft.formatId ?? COMMON}
            onChange={(value) =>
              set({ formatId: !value || value === COMMON ? null : value, column: null })
            }
          />
          <TextInput
            label={t("statements.rules.text")}
            maxLength={100}
            value={draft.text}
            onChange={(e) => set({ text: e.currentTarget.value })}
            data-autofocus
          />
          {format && (
            <>
              <Select
                label={t("statements.rules.column")}
                clearable
                data={columnsOf(format)}
                value={draft.column}
                onChange={(value) => set({ column: value })}
              />
              <TextInput
                label={t("statements.rules.columnText")}
                maxLength={100}
                disabled={!draft.column}
                value={draft.columnText}
                onChange={(e) => set({ columnText: e.currentTarget.value })}
              />
            </>
          )}
          <Select
            label={t("statements.rules.direction")}
            allowDeselect={false}
            data={[
              { value: "any", label: t("statements.rules.any") },
              { value: "in", label: t("statements.rules.in") },
              { value: "out", label: t("statements.rules.out") },
            ]}
            value={draft.direction}
            onChange={(value) => set({ direction: (value as Draft["direction"]) ?? "any" })}
          />
          <TextInput
            label={t("statements.rules.min")}
            inputMode="decimal"
            value={draft.minAmount}
            onChange={(e) => set({ minAmount: e.currentTarget.value })}
          />
          <TextInput
            label={t("statements.rules.max")}
            inputMode="decimal"
            value={draft.maxAmount}
            onChange={(e) => set({ maxAmount: e.currentTarget.value })}
          />
        </SimpleGrid>
        <Text fw={600} size="sm">
          {t("statements.rules.actions")}
        </Text>
        <Checkbox
          label={t("statements.rules.ignore")}
          checked={draft.ignore}
          onChange={(e) => set({ ignore: e.currentTarget.checked })}
        />
        {!draft.ignore && (
          <WithCreate label={t("reference.newSubCategory")} onCreate={() => setCreating(true)}>
            <Select
              label={t("statements.review.subCategory")}
              searchable
              clearable
              data={options}
              value={draft.subCategoryId}
              onChange={(value) => set({ subCategoryId: value })}
            />
          </WithCreate>
        )}
        {!draft.ignore && transfer && (
          <Select
            label={t("statements.rules.transferAccount")}
            required
            searchable
            data={accounts}
            value={draft.transferAccountId}
            onChange={(value) => set({ transferAccountId: value })}
          />
        )}
        {!draft.ignore && draft.subCategoryId && !transfer && (
          <Checkbox
            label={t("statements.rules.split")}
            checked={draft.splitting}
            onChange={(e) => set({ splitting: e.currentTarget.checked })}
          />
        )}
        {!draft.ignore && draft.subCategoryId && !transfer && draft.splitting && (
          <FixedParts
            parts={draft.parts}
            onChange={(parts) => set({ parts })}
            options={partOptions}
            remainder={chosenSub && nameOf(chosenSub.names)}
          />
        )}
        {!draft.ignore && !transfer && labels.length > 0 && (
          <Select
            label={t("project.one")}
            searchable
            clearable
            data={labels}
            value={draft.projectId}
            onChange={(value) => set({ projectId: value })}
          />
        )}
        <TextInput
          label={t("statements.review.description")}
          maxLength={500}
          value={draft.description}
          onChange={(e) => set({ description: e.currentTarget.value })}
        />
        {touched !== null && (
          <Text size="sm" c="dimmed">
            {t("statements.rules.touches", { count: touched })}
          </Text>
        )}
        {!parsed.success && (
          <Text size="sm" c="orange">
            {parsed.error.issues[0]?.message}
          </Text>
        )}
        <ErrorAlert error={save.error} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!parsed.success || missingAccount}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { id: ruleId, rule: input(draft, transfer) },
                {
                  onSuccess: () => {
                    onSaved?.();
                    onClose();
                  },
                },
              )
            }
          >
            {t("common.save")}
          </Button>
        </Group>
      </Stack>
      {creating && (
        <QuickCreate
          kind="subCategory"
          bookId={bookId}
          initialName={sample?.suggestedName}
          onClose={() => setCreating(false)}
          onCreated={(id) => set({ subCategoryId: id })}
        />
      )}
    </Modal>
  );
}

/** One group of rules: those of a format, or the common ones, in the order they are tried. */
function RuleTable({
  title,
  rules,
  moving,
  onMove,
  conditions,
  actions,
  onEdit,
  onDelete,
}: {
  title: string;
  rules: Rule[];
  moving: boolean;
  onMove: (index: number, by: -1 | 1) => void;
  conditions: (rule: Rule) => string;
  actions: (rule: Rule) => string;
  onEdit: (rule: Rule) => void;
  onDelete: (rule: Rule) => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      <Text fw={600} size="sm">
        {title}
      </Text>
      <DataTable minWidth={620} highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={70} />
            <Table.Th>{t("statements.rules.name")}</Table.Th>
            <Table.Th>{t("statements.rules.conditions")}</Table.Th>
            <Table.Th>{t("statements.rules.actions")}</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rules.map((rule, index) => (
            <Table.Tr key={rule.id}>
              <Table.Td>
                <Group gap={2} wrap="nowrap">
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    disabled={index === 0 || moving}
                    aria-label={t("statements.rules.up")}
                    onClick={() => onMove(index, -1)}
                  >
                    ↑
                  </ActionIcon>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    disabled={index === rules.length - 1 || moving}
                    aria-label={t("statements.rules.down")}
                    onClick={() => onMove(index, 1)}
                  >
                    ↓
                  </ActionIcon>
                </Group>
              </Table.Td>
              <Table.Td>{rule.name}</Table.Td>
              <Table.Td>
                <Text size="sm">{conditions(rule)}</Text>
              </Table.Td>
              <Table.Td>
                <Text size="sm">{actions(rule)}</Text>
              </Table.Td>
              <Table.Td>
                <Group gap="xs" justify="flex-end" wrap="nowrap">
                  <Button size="compact-sm" variant="light" onClick={() => onEdit(rule)}>
                    {t("statements.rules.edit")}
                  </Button>
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    aria-label={t("common.delete")}
                    onClick={() => onDelete(rule)}
                  >
                    ✕
                  </ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </DataTable>
    </Stack>
  );
}

/**
 * The rules of the book: those of each format, then the common ones. A batch
 * tries its format's rules first, then the common ones, each group in its order.
 */
export function RulesPanel({ bookId }: { bookId: string }) {
  const { t } = useTranslation();
  const reference = useReference(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const rules = useRules(bookId);
  const formats = useFormats(bookId);
  const remove = useDeleteRule(bookId);
  const order = useOrderRules(bookId);
  const labels = useProjects(bookId);
  const [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null);

  const list = rules.data ?? [];
  const groups = [
    ...(formats.data ?? []).map((format) => ({
      key: format.id,
      title: format.name,
      rules: list.filter((rule) => rule.formatId === format.id),
    })),
    {
      key: COMMON,
      title: t("statements.rules.commonRules"),
      rules: list.filter((rule) => rule.formatId === null),
    },
  ].filter((group) => group.rules.length > 0);
  const subName = (id: string) =>
    nameOf(reference.data?.subCategories.find((s) => s.id === id)?.names ?? {});
  const accountName = (id: string) =>
    nameOf(reference.data?.accounts.find((a) => a.id === id)?.names ?? {});

  const conditions = (rule: Rule) =>
    [
      rule.text && t("statements.rules.contains", { text: rule.text }),
      rule.column &&
        t("statements.rules.columnContains", { column: rule.column, text: rule.columnText }),
      rule.direction !== "any" && t(`statements.rules.${rule.direction}`),
      rule.minAmount && t("statements.rules.atLeast", { amount: rule.minAmount }),
      rule.maxAmount && t("statements.rules.atMost", { amount: rule.maxAmount }),
    ]
      .filter(Boolean)
      .join(" · ");
  const actions = (rule: Rule) =>
    [
      rule.ignore && t("statements.rules.ignoreLine"),
      rule.subCategoryId && subName(rule.subCategoryId),
      rule.transferAccountId &&
        t("statements.rules.transferWith", { account: accountName(rule.transferAccountId) }),
      rule.parts &&
        `⑂ ${rule.parts.map((p) => `${subName(p.subCategoryId)} ${p.amount}`).join(" ; ")}`,
      rule.description && `« ${rule.description} »`,
      rule.projectId &&
        `${t("project.one")} : ${labels.data?.projects.find((p) => p.id === rule.projectId)?.name ?? ""}`,
    ]
      .filter(Boolean)
      .join(" · ");

  /** Moves a rule within its group; the order of every rule is sent. */
  const move = (key: string, index: number, by: -1 | 1) => {
    const ids = groups.flatMap((group) => {
      const own = group.rules.map((r) => r.id);
      if (group.key !== key) return own;
      const [moved] = own.splice(index, 1);
      own.splice(index + by, 0, moved!);
      return own;
    });
    order.mutate(ids);
  };

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={4}>{t("statements.rules.title")}</Title>
        <Button size="compact-md" variant="light" onClick={() => setEditing({ draft: blank })}>
          {t("statements.rules.new")}
        </Button>
      </Group>
      <Text size="sm" c="dimmed">
        {t("statements.rules.intro")}
      </Text>
      <ErrorAlert error={rules.error ?? formats.error ?? remove.error ?? order.error} />
      {groups.map((group) => (
        <RuleTable
          key={group.key}
          title={group.title}
          rules={group.rules}
          moving={order.isPending}
          onMove={(index, by) => move(group.key, index, by)}
          conditions={conditions}
          actions={actions}
          onEdit={(rule) => setEditing({ id: rule.id, draft: draftOf(rule) })}
          onDelete={(rule) => {
            if (window.confirm(t("statements.rules.deleteConfirm", { name: rule.name }))) {
              remove.mutate(rule.id);
            }
          }}
        />
      ))}
      {editing && (
        <RuleForm
          bookId={bookId}
          ruleId={editing.id}
          initial={editing.draft}
          onClose={() => setEditing(null)}
        />
      )}
    </Stack>
  );
}
