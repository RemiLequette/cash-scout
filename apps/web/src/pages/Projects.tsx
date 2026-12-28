import {
  formatMoney,
  money,
  parseAmount,
  toDecimalString,
  type ProjectInput,
} from "@cash-scout/domain";
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  SegmentedControl,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { formatDate, useJournal, type Entry } from "../journal";
import {
  useProject,
  useProjectChange,
  useProjects,
  type Project,
  type ProjectDetail,
} from "../projects";
import { useNameOf, useReference, type Reference } from "../reference";
import { DataTable } from "../table";
import { LabelGrid } from "./LabelGrid";

/** A cost reads positive: what the entries add up to, reversed. */
function costOf(amount: string, currency: string): string {
  return toDecimalString(money(-parseAmount(amount, currency).minor, currency));
}

function useCost(currency: string) {
  const { i18n } = useTranslation();
  return (amount: string) =>
    formatMoney(parseAmount(costOf(amount, currency), currency), i18n.language);
}

function ErrorAlert({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  return error ? <Alert color="red">{t("common.error", { message: error.message })}</Alert> : null;
}

/** The period of a project, as "3 Apr 2027 → 20 Apr 2027", or what is known of it. */
function usePeriod() {
  const { i18n } = useTranslation();
  return (project: { startDate: string | null; endDate: string | null }) => {
    const { startDate, endDate } = project;
    if (startDate && endDate) {
      return `${formatDate(startDate, i18n.language)} → ${formatDate(endDate, i18n.language)}`;
    }
    if (startDate) return `${formatDate(startDate, i18n.language)} →`;
    if (endDate) return `→ ${formatDate(endDate, i18n.language)}`;
    return "";
  };
}

// ---------------------------------------------------------------------------
// The form of a project
// ---------------------------------------------------------------------------

function ProjectForm({
  bookId,
  project,
  onClose,
  onSaved,
}: {
  bookId: string;
  /** Edited, or created when absent. */
  project?: Pick<Project, "id" | "name" | "startDate" | "endDate" | "version">;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const change = useProjectChange(bookId);
  const [name, setName] = useState(project?.name ?? "");
  const [startDate, setStartDate] = useState(project?.startDate ?? "");
  const [endDate, setEndDate] = useState(project?.endDate ?? "");
  const ordered = !startDate || !endDate || startDate <= endDate;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !ordered) return;
    const body: ProjectInput = {
      name: name.trim(),
      startDate: startDate || null,
      endDate: endDate || null,
    };
    change.mutate(
      project
        ? { action: "update", id: project.id, body: { ...body, version: project.version } }
        : { action: "create", body },
      {
        onSuccess: (saved) => {
          onSaved?.((saved as { id: string }).id);
          onClose();
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <ErrorAlert error={change.error} />
        <TextInput
          label={t("project.name")}
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          data-autofocus
        />
        <Group grow align="flex-start">
          <TextInput
            label={t("project.start")}
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.currentTarget.value)}
          />
          <TextInput
            label={t("project.end")}
            type="date"
            value={endDate}
            error={ordered ? undefined : t("project.endBeforeStart")}
            onChange={(e) => setEndDate(e.currentTarget.value)}
          />
        </Group>
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" loading={change.isPending} disabled={!name.trim() || !ordered}>
            {project ? t("common.save") : t("common.create")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

// ---------------------------------------------------------------------------
// The list of projects
// ---------------------------------------------------------------------------

function ProjectList({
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
  const { t } = useTranslation();
  const projects = useProjects(bookId);
  const cost = useCost(bookCurrency);
  const period = usePeriod();
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState(false);

  const all = projects.data?.projects ?? [];
  const shown = all.filter((p) => archived || !p.archived);

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={4}>{t("project.title")}</Title>
        <Group gap="md">
          {all.some((p) => p.archived) && (
            <Switch
              size="xs"
              label={t("project.showArchived")}
              checked={archived}
              onChange={(e) => setArchived(e.currentTarget.checked)}
            />
          )}
          {canEdit && <Button onClick={() => setCreating(true)}>{t("project.new")}</Button>}
        </Group>
      </Group>
      <ErrorAlert error={projects.error} />
      {projects.isPending && <Loader size="sm" />}
      {projects.data && shown.length === 0 && <Text c="dimmed">{t("project.empty")}</Text>}
      {shown.length > 0 && (
        <DataTable minWidth={560} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("project.name")}</Table.Th>
              <Table.Th>{t("project.period")}</Table.Th>
              <Table.Th ta="right">{t("project.entries")}</Table.Th>
              <Table.Th ta="right">{t("project.cost")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((project) => (
              <Table.Tr
                key={project.id}
                style={{ cursor: "pointer" }}
                onClick={() => onOpen(project.id)}
              >
                <Table.Td>
                  {project.name}
                  {project.archived && (
                    <Badge variant="light" color="gray" size="xs" ml={6}>
                      {t("project.archived")}
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td style={{ whiteSpace: "nowrap" }}>{period(project)}</Table.Td>
                <Table.Td ta="right">{project.entries}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                  {cost(project.net)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
      )}
      <Modal opened={creating} onClose={() => setCreating(false)} title={t("project.new")}>
        <ProjectForm
          bookId={bookId}
          onClose={() => setCreating(false)}
          onSaved={(id) => onOpen(id)}
        />
      </Modal>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// One project
// ---------------------------------------------------------------------------

interface Slice {
  id: string;
  label: string;
  /** In minor units, as the entries add up (a cost reads reversed). */
  minor: bigint;
  entries: number;
}

/** What the project's sub-categories add up to, by category then by sub-category. */
function byCategory(detail: ProjectDetail, reference: Reference, nameOf: (n: never) => string) {
  const subs = new Map(reference.subCategories.map((s) => [s.id, s]));
  const categories = new Map(reference.categories.map((c) => [c.id, c]));
  const currency = detail.bookCurrency;
  const perSub = new Map<string, Slice>();
  for (const cell of detail.cells) {
    const sub = subs.get(cell.subCategoryId);
    const found = perSub.get(cell.subCategoryId) ?? {
      id: cell.subCategoryId,
      label: sub ? nameOf(sub.names as never) : "",
      minor: 0n,
      entries: 0,
    };
    found.minor += parseAmount(cell.total, currency).minor;
    found.entries += cell.entries;
    perSub.set(cell.subCategoryId, found);
  }
  const perCategory = new Map<string, { slice: Slice; subs: Slice[] }>();
  for (const [subId, slice] of perSub) {
    const categoryId = subs.get(subId)?.categoryId ?? "";
    const category = categories.get(categoryId);
    const entry = perCategory.get(categoryId) ?? {
      slice: {
        id: categoryId,
        label: category ? nameOf(category.names as never) : "",
        minor: 0n,
        entries: 0,
      },
      subs: [],
    };
    entry.slice.minor += slice.minor;
    entry.slice.entries += slice.entries;
    entry.subs.push(slice);
    perCategory.set(categoryId, entry);
  }
  // The heaviest costs first: a cost is the reverse of what the entries add up to.
  const bySize = (a: Slice, b: Slice) => (a.minor < b.minor ? -1 : a.minor > b.minor ? 1 : 0);
  return [...perCategory.values()]
    .map((c) => ({ ...c, subs: c.subs.sort(bySize) }))
    .sort((a, b) => bySize(a.slice, b.slice));
}

/** What the project's entries add up to, month by month. */
function byMonth(detail: ProjectDetail) {
  const months = new Map<string, Slice>();
  for (const cell of detail.cells) {
    const found = months.get(cell.month) ?? {
      id: cell.month,
      label: cell.month,
      minor: 0n,
      entries: 0,
    };
    found.minor += parseAmount(cell.total, detail.bookCurrency).minor;
    found.entries += cell.entries;
    months.set(cell.month, found);
  }
  return [...months.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function ProjectPage({
  bookId,
  bookCurrency,
  canEdit,
  id,
  onBack,
}: {
  bookId: string;
  bookCurrency: string;
  canEdit: boolean;
  id: string;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const reference = useReference(bookId);
  const nameOf = useNameOf(reference.data?.defaultLanguage);
  const detail = useProject(bookId, id);
  const entries = useJournal(bookId, { projectId: id, limit: 1000, offset: 0 });
  const change = useProjectChange(bookId);
  const period = usePeriod();
  const [editing, setEditing] = useState(false);
  const format = (minor: bigint) => formatMoney(money(-minor, bookCurrency), i18n.language);
  const month = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}-01T00:00:00Z`));

  if (detail.error) {
    return (
      <Stack>
        <Anchor component="button" onClick={onBack}>
          {t("project.back")}
        </Anchor>
        <ErrorAlert error={detail.error} />
      </Stack>
    );
  }
  if (!detail.data || !reference.data) return <Loader size="sm" />;
  const project = detail.data.project;
  const net = detail.data.cells.reduce(
    (sum, cell) => sum + parseAmount(cell.total, bookCurrency).minor,
    0n,
  );
  const count = detail.data.cells.reduce((sum, cell) => sum + cell.entries, 0);
  const categories = byCategory(detail.data, reference.data, nameOf as (n: never) => string);
  const months = byMonth(detail.data);

  const accounts = new Map(reference.data.accounts.map((a) => [a.id, nameOf(a.names)]));
  const subs = new Map(reference.data.subCategories.map((s) => [s.id, nameOf(s.names)]));

  const archive = (archived: boolean) =>
    change.mutate({ action: "update", id, body: { archived, version: project.version } });
  const remove = () =>
    window.confirm(t("project.deleteConfirm", { count })) &&
    change.mutate({ action: "delete", id }, { onSuccess: onBack });

  return (
    <Stack>
      <Anchor component="button" onClick={onBack} style={{ alignSelf: "flex-start" }}>
        {t("project.back")}
      </Anchor>
      <Group justify="space-between" align="flex-start">
        <Stack gap={2}>
          <Title order={3}>
            {project.name}
            {project.archived && (
              <Badge variant="light" color="gray" size="sm" ml={8}>
                {t("project.archived")}
              </Badge>
            )}
          </Title>
          <Text c="dimmed" size="sm">
            {period(project)}
          </Text>
        </Stack>
        {canEdit && (
          <Group gap="xs">
            <Button variant="default" onClick={() => setEditing(true)}>
              {t("project.editButton")}
            </Button>
            <Button
              variant="default"
              loading={change.isPending && change.variables?.action === "update"}
              onClick={() => archive(!project.archived)}
            >
              {project.archived ? t("project.unarchive") : t("project.archive")}
            </Button>
            <Button variant="default" color="red" c="red" onClick={remove}>
              {t("common.delete")}
            </Button>
          </Group>
        )}
      </Group>
      <ErrorAlert error={change.error ?? entries.error} />
      <Group gap="xl">
        <Stack gap={0}>
          <Text size="xs" c="dimmed">
            {t("project.cost")}
          </Text>
          <Text size="xl" fw={600}>
            {format(net)}
          </Text>
        </Stack>
        <Stack gap={0}>
          <Text size="xs" c="dimmed">
            {t("project.entries")}
          </Text>
          <Text size="xl" fw={600}>
            {count}
          </Text>
        </Stack>
      </Group>

      {count === 0 ? (
        <Text c="dimmed">{t("project.noEntries")}</Text>
      ) : (
        <>
          <Title order={5}>{t("project.byCategory")}</Title>
          <DataTable minWidth={420}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("journal.category")}</Table.Th>
                <Table.Th ta="right">{t("project.entries")}</Table.Th>
                <Table.Th ta="right">{t("project.cost")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {categories.flatMap(({ slice, subs: children }) => [
                <Table.Tr key={slice.id}>
                  <Table.Td fw={500}>{slice.label}</Table.Td>
                  <Table.Td ta="right">{slice.entries}</Table.Td>
                  <Table.Td ta="right" fw={500}>
                    {format(slice.minor)}
                  </Table.Td>
                </Table.Tr>,
                ...children.map((child) => (
                  <Table.Tr key={child.id}>
                    <Table.Td pl="lg" c="dimmed">
                      {child.label}
                    </Table.Td>
                    <Table.Td ta="right" c="dimmed">
                      {child.entries}
                    </Table.Td>
                    <Table.Td ta="right" c="dimmed">
                      {format(child.minor)}
                    </Table.Td>
                  </Table.Tr>
                )),
              ])}
            </Table.Tbody>
          </DataTable>

          {months.length > 1 && (
            <>
              <Title order={5}>{t("project.byMonth")}</Title>
              <DataTable minWidth={420}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t("project.month")}</Table.Th>
                    <Table.Th ta="right">{t("project.entries")}</Table.Th>
                    <Table.Th ta="right">{t("project.cost")}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {months.map((m) => (
                    <Table.Tr key={m.id}>
                      <Table.Td>{month(m.id)}</Table.Td>
                      <Table.Td ta="right">{m.entries}</Table.Td>
                      <Table.Td ta="right">{format(m.minor)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </DataTable>
            </>
          )}

          <Title order={5}>{t("project.entriesList")}</Title>
          <DataTable minWidth={620}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("journal.date")}</Table.Th>
                <Table.Th>{t("journal.description")}</Table.Th>
                <Table.Th>{t("journal.subCategory")}</Table.Th>
                <Table.Th>{t("journal.account")}</Table.Th>
                <Table.Th ta="right">{t("journal.amount")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {[...(entries.data?.entries ?? [])].reverse().map((entry: Entry) => (
                <Table.Tr key={entry.id}>
                  <Table.Td style={{ whiteSpace: "nowrap" }}>
                    {formatDate(entry.date, i18n.language)}
                  </Table.Td>
                  <Table.Td>{entry.description}</Table.Td>
                  <Table.Td>{subs.get(entry.subCategoryId) ?? ""}</Table.Td>
                  <Table.Td>{accounts.get(entry.accountId ?? "") ?? ""}</Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                    {formatMoney(parseAmount(entry.bookAmount, bookCurrency), i18n.language)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </DataTable>
          {entries.data && entries.data.total > entries.data.entries.length && (
            <Text size="xs" c="dimmed">
              {t("journal.truncated", {
                shown: entries.data.entries.length,
                total: entries.data.total,
              })}
            </Text>
          )}
        </>
      )}
      <Modal opened={editing} onClose={() => setEditing(false)} title={t("project.edit")}>
        <ProjectForm bookId={bookId} project={project} onClose={() => setEditing(false)} />
      </Modal>
    </Stack>
  );
}

/** The projects of a book: the list, and one project's page (online help: Projects). */
export function Projects({
  bookId,
  bookCurrency,
  canEdit,
  project,
}: {
  bookId: string;
  bookCurrency: string;
  canEdit: boolean;
  /** The project open, if any. */
  project?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const open = (id?: string) =>
    void navigate({
      to: "/books/$bookId",
      params: { bookId },
      search: id ? { view: "projects", project: id } : { view: "projects" },
    });
  const [tab, setTab] = useLocalStorage<string>({
    key: "cash-scout:labels-tab",
    defaultValue: "grid",
    getInitialValueInEffect: false,
  });
  return project ? (
    <ProjectPage
      key={project}
      bookId={bookId}
      bookCurrency={bookCurrency}
      canEdit={canEdit}
      id={project}
      onBack={() => open()}
    />
  ) : (
    <Stack>
      <SegmentedControl
        size="xs"
        style={{ alignSelf: "flex-start" }}
        value={tab}
        onChange={setTab}
        data={[
          { value: "grid", label: t("project.tabs.grid") },
          { value: "list", label: t("project.tabs.list") },
        ]}
      />
      {tab === "list" ? (
        <ProjectList bookId={bookId} bookCurrency={bookCurrency} canEdit={canEdit} onOpen={open} />
      ) : (
        <LabelGrid bookId={bookId} bookCurrency={bookCurrency} onOpen={open} />
      )}
    </Stack>
  );
}
