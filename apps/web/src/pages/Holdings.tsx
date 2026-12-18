import {
  allocationUpdateSchema,
  formatMoney,
  holdingUpdateSchema,
  parseAmount,
  sharesTotal,
  type Names,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  MultiSelect,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useAllocations,
  useHoldingChange,
  useHoldings,
  useReturns,
  type Allocation,
  type Holding,
} from "../holdings";
import { currentYear, decimalInput, formatDate, today } from "../journal";
import { useLoans } from "../loans";
import { useNameOf, useReference, type Reference } from "../reference";
import { DataTable } from "../table";
import { QuickCreate, WithCreate } from "./QuickCreate";
import { cleanNames, NamesFields } from "./Reference";
import { signColor, useRate } from "./Returns";

function ErrorAlert({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  return error ? <Alert color="red">{t("common.error", { message: error.message })}</Alert> : null;
}

export function useMoney(currency: string) {
  const { i18n } = useTranslation();
  return (amount: string) => formatMoney(parseAmount(amount, currency), i18n.language);
}

/**
 * The categories an allocation can take: no transfer, none already shared, and none
 * with a sub-category that a holding owns.
 */
function useCategoryOptions(
  reference: Reference,
  holdings: Holding[],
  allocations: Allocation[],
  /** Categories the item being edited holds already, which stay offered. */
  own: string[],
) {
  const nameOf = useNameOf(reference.defaultLanguage);
  const transfers = new Set(reference.natures.filter((n) => n.transfer).map((n) => n.id));
  const categoryOf = new Map(reference.subCategories.map((s) => [s.id, s.categoryId]));
  const taken = new Set([
    ...holdings.flatMap((h) => h.subCategories.map((c) => categoryOf.get(c.subCategoryId))),
    ...allocations.map((a) => a.categoryId),
  ]);
  return reference.categories
    .filter((c) => !transfers.has(c.natureId))
    .filter((c) => own.includes(c.id) || (!c.archived && !taken.has(c.id)))
    .map((c) => ({ value: c.id, label: `${nameOf(c.names)}` }));
}

/**
 * The sub-categories a holding can take, under their category: no transfer, none of a
 * shared category, none another holding owns. Archived ones only if the holding has them.
 */
function useSubCategoryChoices(
  reference: Reference,
  holdings: Holding[],
  allocations: Allocation[],
  /** The sub-categories the holding being edited has already. */
  own: string[],
) {
  const nameOf = useNameOf(reference.defaultLanguage);
  const transfers = new Set(reference.natures.filter((n) => n.transfer).map((n) => n.id));
  const shared = new Set(allocations.map((a) => a.categoryId));
  const taken = new Set(holdings.flatMap((h) => h.subCategories.map((c) => c.subCategoryId)));
  return reference.categories
    .filter((c) => !transfers.has(c.natureId) && !shared.has(c.id))
    .map((c) => ({
      group: nameOf(c.names),
      items: reference.subCategories
        .filter(
          (s) => s.categoryId === c.id && (own.includes(s.id) || (!s.archived && !taken.has(s.id))),
        )
        .map((s) => ({ value: s.id, label: nameOf(s.names) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .filter((group) => group.items.length > 0);
}

/** The options of a list without what the other list holds. */
const without = (groups: ReturnType<typeof useSubCategoryChoices>, ids: string[]) =>
  groups
    .map((group) => ({ ...group, items: group.items.filter((i) => !ids.includes(i.value)) }))
    .filter((group) => group.items.length > 0);

// ---------------------------------------------------------------------------
// The form of a holding
// ---------------------------------------------------------------------------

interface HoldingDraft {
  id?: string;
  version?: number;
  names: Names;
  typeId: string | null;
  capital: string[];
  income: string[];
  loanIds: string[];
  acquisitionDate: string;
  acquisitionCost: string;
}

export const emptyHolding = (typeId: string | null): HoldingDraft => ({
  names: {},
  typeId,
  capital: [],
  income: [],
  loanIds: [],
  acquisitionDate: "",
  acquisitionCost: "",
});

export const draftOfHolding = (holding: Holding): HoldingDraft => ({
  id: holding.id,
  version: holding.version,
  names: holding.names,
  typeId: holding.typeId,
  capital: holding.subCategories.filter((c) => c.role === "capital").map((c) => c.subCategoryId),
  income: holding.subCategories.filter((c) => c.role === "income").map((c) => c.subCategoryId),
  loanIds: holding.loanIds,
  acquisitionDate: holding.acquisitionDate ?? "",
  acquisitionCost: holding.acquisitionCost ?? "",
});

export function HoldingForm({
  bookId,
  bookCurrency,
  reference,
  initial,
  onClose,
  onSaved,
}: {
  bookId: string;
  bookCurrency: string;
  reference: Reference;
  initial: HoldingDraft;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const change = useHoldingChange(bookId);
  const holdings = useHoldings(bookId, today());
  const allocations = useAllocations(bookId);
  const loans = useLoans(bookId, today());
  const [draft, setDraft] = useState(initial);
  const [problems, setProblems] = useState<string[]>([]);
  const set = (patch: Partial<HoldingDraft>) => setDraft({ ...draft, ...patch });

  const others = (holdings.data ?? []).filter((h) => h.id !== initial.id);
  const [creating, setCreating] = useState<"capital" | "income" | null>(null);
  const options = useSubCategoryChoices(reference, others, allocations.data ?? [], [
    ...initial.capital,
    ...initial.income,
  ]);
  const types = reference.holdingTypes
    .filter((type) => !type.archived || type.id === initial.typeId)
    .map((type) => ({ value: type.id, label: nameOf(type.names) }));
  const loanOptions = (loans.data ?? [])
    .filter((loan) => loan.holdingId === null || loan.holdingId === initial.id)
    .map((loan) => ({ value: loan.id, label: loan.name }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const cost = decimalInput(draft.acquisitionCost);
    const parsed = holdingUpdateSchema.safeParse({
      names: cleanNames(draft.names),
      typeId: draft.typeId ?? "",
      subCategories: [
        ...draft.capital.map((subCategoryId) => ({ subCategoryId, role: "capital" })),
        ...draft.income.map((subCategoryId) => ({ subCategoryId, role: "income" })),
      ],
      loanIds: draft.loanIds,
      acquisitionDate: draft.acquisitionDate || null,
      acquisitionCost: cost || null,
      version: draft.version,
    });
    const found: string[] = [];
    if (!cleanNames(draft.names)[reference.defaultLanguage]) found.push("name");
    if (!draft.typeId) found.push("type");
    if (!draft.acquisitionDate !== !cost) found.push("acquisition");
    else if (cost) {
      try {
        parseAmount(cost, bookCurrency);
      } catch {
        found.push("cost");
      }
    }
    if (!parsed.success || found.length > 0) {
      setProblems(found.length > 0 ? found : ["other"]);
      return;
    }
    const { version, ...body } = parsed.data;
    change.mutate(
      draft.id
        ? { action: "update", id: draft.id, body: { ...body, version } }
        : { action: "create", body },
      {
        onSuccess: (saved) => {
          onSaved?.((saved as Holding).id);
          onClose();
        },
      },
    );
  }

  return (
    <>
      <form onSubmit={submit} noValidate>
        <Stack>
          <ErrorAlert error={change.error} />
          <NamesFields
            languages={reference.languages}
            value={draft.names}
            onChange={(names) => set({ names })}
          />
          <Select
            label={t("holdings.type")}
            description={t("holdings.typeHelp")}
            required
            allowDeselect={false}
            data={types}
            value={draft.typeId}
            onChange={(value) => set({ typeId: value })}
          />
          <WithCreate label={t("reference.newSubCategory")} onCreate={() => setCreating("capital")}>
            <MultiSelect
              label={t("holdings.capitalCategories")}
              description={t("holdings.capitalHelp")}
              searchable
              data={without(options, draft.income)}
              value={draft.capital}
              onChange={(capital) => set({ capital })}
            />
          </WithCreate>
          <WithCreate label={t("reference.newSubCategory")} onCreate={() => setCreating("income")}>
            <MultiSelect
              label={t("holdings.incomeCategories")}
              description={t("holdings.incomeHelp")}
              searchable
              data={without(options, draft.capital)}
              value={draft.income}
              onChange={(income) => set({ income })}
            />
          </WithCreate>
          <MultiSelect
            label={t("holdings.loans")}
            description={t("holdings.loansHelp")}
            data={loanOptions}
            value={draft.loanIds}
            onChange={(loanIds) => set({ loanIds })}
          />
          <Group grow align="flex-start">
            <TextInput
              type="date"
              label={t("holdings.acquisitionDate")}
              description={t("holdings.acquisitionHelp")}
              value={draft.acquisitionDate}
              onChange={(e) => set({ acquisitionDate: e.currentTarget.value })}
            />
            <TextInput
              label={`${t("holdings.acquisitionCost")} (${bookCurrency})`}
              inputMode="decimal"
              value={draft.acquisitionCost}
              onChange={(e) => set({ acquisitionCost: e.currentTarget.value })}
            />
          </Group>
          {problems.length > 0 && !change.error && (
            <Stack gap={2}>
              {problems.map((problem) => (
                <Text key={problem} c="red" size="sm">
                  {t(`holdings.problem.${problem}`)}
                </Text>
              ))}
            </Stack>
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
      {/* Outside the form: its own submission must not save the holding. */}
      {creating && (
        <QuickCreate
          kind="subCategory"
          bookId={bookId}
          onClose={() => setCreating(null)}
          onCreated={(id) =>
            setDraft((current) => ({ ...current, [creating]: [...current[creating], id] }))
          }
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// The form of an allocated category
// ---------------------------------------------------------------------------

interface AllocationDraft {
  id?: string;
  version?: number;
  categoryId: string | null;
  holdingIds: string[];
  /** The percentages typed for each year, by holding. */
  years: { year: string; shares: Record<string, string> }[];
}

const emptyAllocation = (): AllocationDraft => ({ categoryId: null, holdingIds: [], years: [] });

const draftOfAllocation = (allocation: Allocation): AllocationDraft => ({
  id: allocation.id,
  version: allocation.version,
  categoryId: allocation.categoryId,
  holdingIds: allocation.holdingIds,
  years: allocation.years.map(({ year, shares }) => ({
    year: String(year),
    shares: Object.fromEntries(shares.map((share) => [share.holdingId, share.percent])),
  })),
});

function AllocationForm({
  bookId,
  reference,
  holdings,
  allocations,
  initial,
  onClose,
}: {
  bookId: string;
  reference: Reference;
  holdings: Holding[];
  allocations: Allocation[];
  initial: AllocationDraft;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const change = useHoldingChange(bookId);
  const [draft, setDraft] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const set = (patch: Partial<AllocationDraft>) => setDraft({ ...draft, ...patch });

  const categories = useCategoryOptions(
    reference,
    holdings,
    allocations,
    initial.categoryId ? [initial.categoryId] : [],
  );
  const holdingName = (id: string) => nameOf(holdings.find((h) => h.id === id)?.names ?? {});
  const holdingOptions = holdings
    .filter((h) => !h.archived || initial.holdingIds.includes(h.id))
    .map((h) => ({ value: h.id, label: nameOf(h.names) }));

  const setShare = (index: number, holdingId: string, percent: string) =>
    set({
      years: draft.years.map((y, at) =>
        at === index ? { ...y, shares: { ...y.shares, [holdingId]: percent } } : y,
      ),
    });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = allocationUpdateSchema.safeParse({
      categoryId: draft.categoryId ?? "",
      holdingIds: draft.holdingIds,
      years: draft.years.map(({ year, shares }) => ({
        year: Number(year),
        shares: draft.holdingIds.map((holdingId) => ({
          holdingId,
          percent: decimalInput(shares[holdingId] ?? ""),
        })),
      })),
      version: draft.version,
    });
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    const { version, ...body } = parsed.data;
    change.mutate(
      draft.id
        ? { action: "updateAllocation", id: draft.id, body: { ...body, version } }
        : { action: "createAllocation", body },
      { onSuccess: onClose },
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <ErrorAlert error={change.error} />
        <Select
          label={t("holdings.sharedCategory")}
          required
          searchable
          data={categories}
          value={draft.categoryId}
          onChange={(categoryId) => set({ categoryId })}
        />
        <MultiSelect
          label={t("holdings.sharedBy")}
          required
          data={holdingOptions}
          value={draft.holdingIds}
          onChange={(holdingIds) => set({ holdingIds })}
        />
        <Group justify="space-between">
          <Text size="sm" fw={500}>
            {t("holdings.percentages")}
          </Text>
          <Button
            size="compact-sm"
            variant="light"
            disabled={draft.holdingIds.length < 2}
            onClick={() =>
              set({
                years: [
                  ...draft.years,
                  {
                    year: String(
                      draft.years.length === 0
                        ? currentYear()
                        : Math.max(...draft.years.map((y) => Number(y.year))) + 1,
                    ),
                    shares: {},
                  },
                ],
              })
            }
          >
            {t("holdings.addYear")}
          </Button>
        </Group>
        {draft.years.map((entry, index) => {
          const total = sharesTotal(
            draft.holdingIds.map((id) => decimalInput(entry.shares[id] ?? "") || "0"),
          );
          return (
            <Group key={index} align="flex-end" wrap="nowrap">
              <TextInput
                label={t("holdings.year")}
                w={80}
                inputMode="numeric"
                value={entry.year}
                onChange={(e) =>
                  set({
                    years: draft.years.map((y, at) =>
                      at === index ? { ...y, year: e.currentTarget.value } : y,
                    ),
                  })
                }
              />
              {draft.holdingIds.map((id) => (
                <TextInput
                  key={id}
                  label={holdingName(id)}
                  inputMode="decimal"
                  rightSection="%"
                  value={entry.shares[id] ?? ""}
                  onChange={(e) => setShare(index, id, e.currentTarget.value)}
                  style={{ flex: 1 }}
                />
              ))}
              <Text size="sm" c={total === "100" ? "dimmed" : "red"} w={60} ta="right">
                {total} %
              </Text>
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={t("common.delete")}
                onClick={() => set({ years: draft.years.filter((_, at) => at !== index) })}
              >
                ✕
              </ActionIcon>
            </Group>
          );
        })}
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

function SharedCategories({
  bookId,
  reference,
  holdings,
  canEdit,
}: {
  bookId: string;
  reference: Reference;
  holdings: Holding[];
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const allocations = useAllocations(bookId);
  const change = useHoldingChange(bookId);
  const [editing, setEditing] = useState<AllocationDraft | null>(null);
  const list = allocations.data ?? [];
  const categoryName = (id: string) => {
    const found = reference.categories.find((c) => c.id === id);
    return found ? `${nameOf(found.names)}` : "";
  };
  const holdingName = (id: string) => nameOf(holdings.find((h) => h.id === id)?.names ?? {});

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Title order={4}>{t("holdings.shared")}</Title>
        {canEdit && (
          <Button size="compact-sm" variant="light" onClick={() => setEditing(emptyAllocation())}>
            {t("holdings.share")}
          </Button>
        )}
      </Group>
      <ErrorAlert error={allocations.error ?? change.error} />
      {allocations.data && list.length === 0 && <Text c="dimmed">{t("holdings.sharedNone")}</Text>}
      {list.length > 0 && (
        <DataTable minWidth={600}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("holdings.sharedCategory")}</Table.Th>
              <Table.Th>{t("holdings.sharedBy")}</Table.Th>
              <Table.Th>{t("holdings.percentageYears")}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.map((allocation) => (
              <Table.Tr key={allocation.id}>
                <Table.Td>{categoryName(allocation.categoryId)}</Table.Td>
                <Table.Td>{allocation.holdingIds.map(holdingName).join(" · ")}</Table.Td>
                <Table.Td>{allocation.years.map((y) => y.year).join(", ")}</Table.Td>
                <Table.Td w={50}>
                  {canEdit && (
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <ActionIcon variant="subtle" aria-label={t("reference.actions")}>
                          ⋯
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item onClick={() => setEditing(draftOfAllocation(allocation))}>
                          {t("reference.edit")}
                        </Menu.Item>
                        <Menu.Item
                          color="red"
                          onClick={() =>
                            window.confirm(t("holdings.unshareConfirm")) &&
                            change.mutate({ action: "deleteAllocation", id: allocation.id })
                          }
                        >
                          {t("common.delete")}
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
      )}
      <Modal
        opened={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? t("holdings.editShared") : t("holdings.share")}
        size="lg"
      >
        {editing && (
          <AllocationForm
            bookId={bookId}
            reference={reference}
            holdings={holdings}
            allocations={list}
            initial={editing}
            onClose={() => setEditing(null)}
          />
        )}
      </Modal>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

/** The holdings of a book, their last value, and the categories they share. */
export function Holdings({
  bookId,
  bookCurrency,
  canEdit,
  onOpen,
}: {
  bookId: string;
  bookCurrency: string;
  canEdit: boolean;
  onOpen: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const money = useMoney(bookCurrency);
  const reference = useReference(bookId);
  const holdings = useHoldings(bookId, today());
  const returns = useReturns(bookId);
  const rate = useRate();
  // With everything counted for a holding with income and costs.
  const returnOf = (id: string) => {
    const found = returns.data?.holdings.find((h) => h.id === id);
    return found?.full ? found.full.total : found?.total;
  };
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<HoldingDraft | null>(null);
  const types = reference.data?.holdingTypes ?? [];
  const typeName = (id: string) => nameOf(types.find((type) => type.id === id)?.names ?? {});
  const shown = (holdings.data ?? []).filter((h) => showArchived || !h.archived);

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Title order={3}>{t("holdings.title")}</Title>
        <Group align="flex-end">
          <Switch
            label={t("reference.showArchived")}
            checked={showArchived}
            onChange={(e) => setShowArchived(e.currentTarget.checked)}
          />
          {canEdit && (
            <Button
              onClick={() =>
                setEditing(emptyHolding(types.find((type) => !type.archived)?.id ?? null))
              }
              disabled={!reference.data || types.every((type) => type.archived)}
            >
              {t("holdings.new")}
            </Button>
          )}
        </Group>
      </Group>
      <ErrorAlert error={holdings.error ?? reference.error ?? returns.error} />
      {reference.data && types.length === 0 && <Text c="dimmed">{t("holdings.noType")}</Text>}
      {holdings.data && types.length > 0 && shown.length === 0 && (
        <Text c="dimmed">{t("holdings.none")}</Text>
      )}
      {shown.length > 0 && (
        <DataTable minWidth={1000} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("holdings.name")}</Table.Th>
              <Table.Th>{t("holdings.type")}</Table.Th>
              <Table.Th ta="right">{t("holdings.value")}</Table.Th>
              <Table.Th>{t("holdings.valueDate")}</Table.Th>
              <Table.Th>{t("returns.since")}</Table.Th>
              <Table.Th ta="right">{t("returns.gain")}</Table.Th>
              <Table.Th ta="right">{t("returns.rate")}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((holding) => (
              <Table.Tr
                key={holding.id}
                style={{ cursor: "pointer" }}
                onClick={() => onOpen(holding.id)}
              >
                <Table.Td>
                  <Group gap="xs">
                    {nameOf(holding.names)}
                    {holding.archived && (
                      <Badge size="xs" color="gray" variant="outline">
                        {t("reference.archived")}
                      </Badge>
                    )}
                  </Group>
                </Table.Td>
                <Table.Td>{typeName(holding.typeId)}</Table.Td>
                <Table.Td ta="right">{holding.last ? money(holding.last.value) : ""}</Table.Td>
                <Table.Td>
                  {holding.last ? formatDate(holding.last.date, i18n.language) : ""}
                </Table.Td>
                <Table.Td>
                  {returnOf(holding.id)
                    ? formatDate(returnOf(holding.id)!.from, i18n.language)
                    : ""}
                </Table.Td>
                <Table.Td ta="right" c={signColor(returnOf(holding.id)?.gain)}>
                  {returnOf(holding.id) ? money(returnOf(holding.id)!.gain) : ""}
                </Table.Td>
                <Table.Td ta="right" c={signColor(returnOf(holding.id)?.rate)}>
                  {returnOf(holding.id) ? rate(returnOf(holding.id)!.rate) : ""}
                </Table.Td>
                <Table.Td>
                  {holding.due && (
                    <Badge color="orange" variant="light">
                      {t("holdings.due")}
                    </Badge>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
      )}
      {reference.data && holdings.data && (
        <SharedCategories
          bookId={bookId}
          reference={reference.data}
          holdings={holdings.data}
          canEdit={canEdit}
        />
      )}
      <Modal
        opened={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? t("holdings.edit") : t("holdings.new")}
        size="lg"
      >
        {editing && reference.data && (
          <HoldingForm
            bookId={bookId}
            bookCurrency={bookCurrency}
            reference={reference.data}
            initial={editing}
            onClose={() => setEditing(null)}
            onSaved={onOpen}
          />
        )}
      </Modal>
    </Stack>
  );
}
