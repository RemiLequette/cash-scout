import {
  formatMoney,
  groupColors,
  parseAmount,
  type GroupColor,
  type Names,
} from "@cash-scout/domain";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  ColorSwatch,
  Anchor,
  Group,
  Menu,
  Modal,
  MultiSelect,
  Paper,
  Popover,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api";
import { currencyOptions } from "../options";
import { useBalances } from "../journal";
import {
  useNameOf,
  useReference,
  useReferenceChange,
  useSetOpening,
  type Reference,
  type ReferenceKind,
} from "../reference";
import { DataTable } from "../table";
import { taxBody, taxDrafts, TaxFields, type TaxDraftFields } from "./TaxFields";

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/**
 * Drag and drop to put the items of a list in order. The handle starts the drag, a row of the same
 * list is the target: the dragged item takes its place. Only a list's own items can be dropped on it.
 */
function useDragOrder(onReorder: (ids: string[]) => void) {
  const [drag, setDrag] = useState<{ list: string; id: string; ids: string[] } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const end = () => {
    setDrag(null);
    setOver(null);
  };
  return {
    handle: (list: string, id: string, ids: string[]) => ({
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
        const row = e.currentTarget.closest("[data-drop]");
        if (row) e.dataTransfer.setDragImage(row, 0, 0);
        setDrag({ list, id, ids });
      },
      onDragEnd: end,
    }),
    target: (list: string, id: string) => ({
      "data-drop": "",
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (drag?.list !== list) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(id);
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        if (drag?.list !== list) return;
        e.preventDefault();
        e.stopPropagation();
        const to = drag.ids.indexOf(id);
        const rest = drag.ids.filter((x) => x !== drag.id);
        if (to >= 0 && id !== drag.id) {
          rest.splice(to, 0, drag.id);
          onReorder(rest);
        }
        end();
      },
      style: {
        outline:
          over === id && drag && drag.id !== id
            ? "2px dashed var(--mantine-color-blue-5)"
            : undefined,
        opacity: drag?.id === id ? 0.5 : undefined,
      },
    }),
  };
}

/** The palette a group's colour is taken from, with "none" to inherit the parent's. */
export function ColorPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (color: GroupColor | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        {t("reference.color")}
      </Text>
      <Group gap={6}>
        <Button
          size="compact-xs"
          variant={value === null ? "filled" : "default"}
          onClick={() => onChange(null)}
        >
          {t("reference.noColor")}
        </Button>
        {groupColors.map((color) => (
          <ColorSwatch
            key={color}
            component="button"
            type="button"
            color={`var(--mantine-color-${color}-6)`}
            size={22}
            aria-label={color}
            aria-pressed={value === color}
            onClick={() => onChange(color)}
            style={{ cursor: "pointer", color: "white" }}
          >
            {value === color ? "✓" : null}
          </ColorSwatch>
        ))}
      </Group>
      <Text size="xs" c="dimmed">
        {t("reference.colorHint")}
      </Text>
    </Stack>
  );
}

/** One name field per book language; the default language is required. */
export function NamesFields({
  languages,
  value,
  onChange,
}: {
  languages: string[];
  value: Names;
  onChange: (names: Names) => void;
}) {
  const { t, i18n } = useTranslation();
  const languageNames = new Intl.DisplayNames([i18n.language], { type: "language" });
  return (
    <>
      {languages.map((language, index) => (
        <TextInput
          key={language}
          label={`${t("reference.name")} – ${languageNames.of(language)}`}
          required={index === 0}
          maxLength={100}
          value={value[language] ?? ""}
          onChange={(e) => onChange({ ...value, [language]: e.currentTarget.value })}
          data-autofocus={index === 0 ? true : undefined}
        />
      ))}
    </>
  );
}

/** Names without empty values, as the API expects. */
export function cleanNames(names: Names): Names {
  return Object.fromEntries(
    Object.entries(names)
      .map(([language, name]) => [language, name.trim()])
      .filter(([, name]) => name !== ""),
  );
}

interface EditorState {
  title: string;
  kind: ReferenceKind;
  id?: string;
  /** Revision of the item as read; the API refuses the change if the item moved on. */
  version?: number;
  names: Names;
  /** Other fields of the item, edited by `extra`. */
  fields: Record<string, unknown>;
  extra?: (fields: Record<string, unknown>, set: (f: Record<string, unknown>) => void) => ReactNode;
  /** Builds the request body from the names and fields. */
  body: (names: Names, fields: Record<string, unknown>) => unknown;
}

function Editor({
  bookId,
  languages,
  state,
  onClose,
}: {
  bookId: string;
  languages: string[];
  state: EditorState;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const change = useReferenceChange(bookId);
  const [names, setNames] = useState(state.names);
  const [fields, setFields] = useState(state.fields);

  function submit(event: FormEvent) {
    event.preventDefault();
    change.mutate(
      {
        kind: state.kind,
        id: state.id,
        method: state.id ? "PATCH" : "POST",
        body: {
          ...(state.body(cleanNames(names), fields) as object),
          ...(state.id && { version: state.version }),
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Stack component="form" onSubmit={submit}>
      {change.error && (
        <Alert color="red">{t("common.error", { message: change.error.message })}</Alert>
      )}
      <NamesFields languages={languages} value={names} onChange={setNames} />
      {state.extra?.(fields, (f) => setFields({ ...fields, ...f }))}
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={change.isPending}>
          {state.id ? t("common.save") : t("common.create")}
        </Button>
      </Group>
    </Stack>
  );
}

/** Menu of actions on an item: edit, archive or restore, delete. */
function ItemMenu({
  bookId,
  kind,
  id,
  version,
  archived,
  canEdit,
  onEdit,
  children,
}: {
  bookId: string;
  kind: ReferenceKind;
  id: string;
  version: number;
  archived: boolean;
  canEdit: boolean;
  onEdit: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const change = useReferenceChange(bookId);
  if (!canEdit) return null;
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" aria-label={t("reference.actions")}>
          ⋯
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {children}
        <Menu.Item onClick={onEdit}>{t("reference.edit")}</Menu.Item>
        <Menu.Item
          onClick={() =>
            change.mutate({ kind, id, method: "PATCH", body: { archived: !archived, version } })
          }
        >
          {archived ? t("reference.restore") : t("reference.archive")}
        </Menu.Item>
        <Menu.Item
          color="red"
          onClick={() =>
            change.mutate(
              { kind, id, method: "DELETE" },
              {
                onError: (error) => {
                  const used = error instanceof ApiError ? error.references : undefined;
                  window.alert(
                    used
                      ? t("reference.inUse", {
                          list: used
                            .map((r) => t(`reference.usedBy.${r.type}`, { count: r.count }))
                            .join(", "),
                        })
                      : error.message,
                  );
                },
              },
            )
          }
        >
          {t("common.delete")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

/** A name that opens its editor on a click; plain text when the book cannot be edited. */
function EditLink({
  canEdit,
  onEdit,
  children,
}: {
  canEdit: boolean;
  onEdit: () => void;
  children: ReactNode;
}) {
  if (!canEdit) return <>{children}</>;
  return (
    <Anchor
      component="button"
      type="button"
      c="inherit"
      fw="inherit"
      fz="inherit"
      underline="hover"
      onClick={onEdit}
    >
      {children}
    </Anchor>
  );
}

/** Adds sub-categories to a category by typing their name: Enter creates one and the field stays. */
function QuickAdd({
  bookId,
  categoryId,
  language,
}: {
  bookId: string;
  categoryId: string;
  language: string;
}) {
  const { t } = useTranslation();
  const change = useReferenceChange(bookId);
  const [name, setName] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean || change.isPending) return;
    change.mutate(
      {
        kind: "sub-categories",
        method: "POST",
        body: { categoryId, names: { [language]: clean } },
      },
      { onSuccess: () => setName("") },
    );
  }
  return (
    <form onSubmit={submit}>
      <TextInput
        size="xs"
        mt={4}
        ml="md"
        w={240}
        maxLength={100}
        placeholder={t("reference.quickAdd")}
        aria-label={t("reference.quickAdd")}
        value={name}
        error={change.error ? change.error.message : undefined}
        onChange={(e) => setName(e.currentTarget.value)}
      />
    </form>
  );
}

function ArchivedBadge({ archived }: { archived: boolean }) {
  const { t } = useTranslation();
  return archived ? (
    <Badge size="xs" color="gray" variant="outline">
      {t("reference.archived")}
    </Badge>
  ) : null;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

function CategoriesTab({ bookId, reference, canEdit, showArchived, openEditor, edit }: TabProps) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const visible = <T extends { archived: boolean }>(items: T[]) =>
    showArchived ? items : items.filter((item) => !item.archived);
  /** Groups the user has folded; everything starts open. */
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const toggleFold = (id: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const groupOptions = reference.groups.map((g) => ({ value: g.id, label: nameOf(g.names) }));
  const categoryOptions = reference.categories.map((c) => ({
    value: c.id,
    label: nameOf(c.names),
  }));
  const natureName = (id: string) => {
    const found = reference.natures.find((n) => n.id === id);
    return found ? nameOf(found.names) : "";
  };

  /** "Assets › Home": a group's name with those of the groups around it. */
  const groupPath = (id: string): string => {
    const names: string[] = [];
    for (
      let at = reference.groups.find((g) => g.id === id);
      at && names.length < 20;
      at = at.parentId === null ? undefined : reference.groups.find((g) => g.id === at!.parentId)
    ) {
      names.unshift(nameOf(at.names));
    }
    return names.join(" › ");
  };

  /** The ids of a group's descendants, which cannot become its parent. */
  const descendantsOf = (id: string): Set<string> => {
    const found = new Set<string>();
    for (let added = true; added;) {
      added = false;
      for (const g of reference.groups) {
        if (
          !found.has(g.id) &&
          g.parentId !== null &&
          (g.parentId === id || found.has(g.parentId))
        ) {
          found.add(g.id);
          added = true;
        }
      }
    }
    return found;
  };

  const groupEditor = (
    group?: Reference["groups"][number],
    parentId: string | null = null,
  ): EditorState => ({
    title: group ? t("reference.editGroup") : t("reference.newGroup"),
    kind: "groups",
    id: group?.id,
    version: group?.version,
    names: group?.names ?? {},
    fields: {
      position: reference.groups.filter((g) => g.parentId === parentId).length,
      parentId: group ? group.parentId : parentId,
      color: group?.color ?? null,
      categoryMoves: {},
      groupMoves: {},
    },
    extra: (fields, set) => {
      const excluded = group ? new Set([group.id, ...descendantsOf(group.id)]) : new Set<string>();
      return (
        <>
          <Select
            label={t("reference.parentGroup")}
            description={t("reference.parentGroupHint")}
            clearable
            searchable
            data={reference.groups
              .filter((g) => !excluded.has(g.id) && (!g.archived || g.id === fields.parentId))
              .map((g) => ({ value: g.id, label: groupPath(g.id) }))}
            value={(fields.parentId as string | null) ?? null}
            onChange={(value) => set({ parentId: value })}
          />
          <ColorPicker
            value={(fields.color as string | null) ?? null}
            onChange={(color) => set({ color })}
          />
          {group && members(group, fields, set)}
        </>
      );
    },
    // An existing group keeps its place among its siblings; the arrows move it.
    body: (names, fields) => ({
      names,
      ...(group ? {} : { position: fields.position }),
      parentId: (fields.parentId as string | null) ?? null,
      color: (fields.color as string | null) ?? null,
      ...(group && {
        categoryMoves: Object.entries(fields.categoryMoves as Record<string, string | null>).map(
          ([id, groupId]) => ({ id, groupId }),
        ),
        groupMoves: Object.entries(fields.groupMoves as Record<string, string | null>).map(
          ([id, parentId]) => ({ id, parentId }),
        ),
      }),
    }),
  });

  /**
   * The categories and groups inside a group, with the means to take more in or
   * let some go. Changes are kept in the editor's fields and sent with Save:
   * `categoryMoves` and `groupMoves` give the new place of each item moved.
   */
  const members = (
    group: Reference["groups"][number],
    fields: Record<string, unknown>,
    set: (f: Record<string, unknown>) => void,
  ) => {
    const catMoves = fields.categoryMoves as Record<string, string | null>;
    const groupMoves = fields.groupMoves as Record<string, string | null>;
    const catHome = (c: Reference["categories"][number]) =>
      c.id in catMoves ? catMoves[c.id] : c.groupId;
    const groupHome = (g: Reference["groups"][number]) =>
      g.id in groupMoves ? groupMoves[g.id] : g.parentId;
    const inside = {
      categories: reference.categories.filter((c) => catHome(c) === group.id),
      groups: reference.groups.filter((g) => g.id !== group.id && groupHome(g) === group.id),
    };
    // A group cannot take in itself or the groups it is part of.
    const above = new Set<string>([group.id]);
    for (
      let at = reference.groups.find((g) => g.id === group.id);
      at?.parentId && !above.has(at.parentId);
      at = reference.groups.find((g) => g.id === at!.parentId)
    ) {
      above.add(at.parentId);
    }
    const setCategory = (c: Reference["categories"][number], to: string | null) => {
      const next = { ...catMoves };
      if (to === c.groupId) delete next[c.id];
      else next[c.id] = to;
      set({ categoryMoves: next });
    };
    const setGroup = (g: Reference["groups"][number], to: string | null) => {
      const next = { ...groupMoves };
      if (to === g.parentId) delete next[g.id];
      else next[g.id] = to;
      set({ groupMoves: next });
    };
    const addable = [
      {
        group: t("reference.categories"),
        items: reference.categories
          .filter((c) => catHome(c) !== group.id && !c.archived)
          .map((c) => ({
            value: `c:${c.id}`,
            label: `${nameOf(c.names)}${catHome(c) ? ` (${groupPath(catHome(c)!)})` : ""}`,
          })),
      },
      {
        group: t("reference.groupsLabel"),
        items: reference.groups
          .filter((g) => !above.has(g.id) && groupHome(g) !== group.id && !g.archived)
          .map((g) => ({ value: `g:${g.id}`, label: groupPath(g.id) })),
      },
    ].filter((section) => section.items.length > 0);
    return (
      <Stack gap="xs">
        <Text size="sm" fw={500}>
          {t("reference.members")}
        </Text>
        {inside.groups.length + inside.categories.length === 0 && (
          <Text size="sm" c="dimmed">
            {t("reference.noMembers")}
          </Text>
        )}
        {inside.groups.map((g) => (
          <Group key={g.id} gap="xs" wrap="nowrap">
            <Badge variant="outline" color="gray">
              {t("reference.group")}
            </Badge>
            <Text size="sm" style={{ flex: 1 }}>
              {nameOf(g.names)}
            </Text>
            <Button size="compact-xs" variant="default" onClick={() => setGroup(g, null)}>
              {t("reference.removeMember")}
            </Button>
          </Group>
        ))}
        {inside.categories.map((c) => (
          <Group key={c.id} gap="xs" wrap="nowrap">
            <Text size="sm" style={{ flex: 1 }}>
              {nameOf(c.names)}
            </Text>
            <Button
              size="compact-xs"
              variant="default"
              onClick={() => setCategory(c, c.groupId === group.id ? null : c.groupId)}
            >
              {t("reference.removeMember")}
            </Button>
          </Group>
        ))}
        <Select
          placeholder={t("reference.addMember")}
          aria-label={t("reference.addMember")}
          searchable
          data={addable}
          value={null}
          onChange={(value) => {
            if (!value) return;
            const id = value.slice(2);
            if (value.startsWith("c:")) {
              const found = reference.categories.find((c) => c.id === id);
              if (found) setCategory(found, group.id);
            } else {
              const found = reference.groups.find((g) => g.id === id);
              if (found) setGroup(found, group.id);
            }
          }}
        />
      </Stack>
    );
  };

  const categoryEditor = (
    groupId: string | null,
    item?: Reference["categories"][number],
  ): EditorState => ({
    title: item ? t("reference.editCategory") : t("reference.newCategory"),
    kind: "categories",
    id: item?.id,
    version: item?.version,
    names: item?.names ?? {},
    fields: {
      groupId: item ? item.groupId : groupId,
      natureId:
        item?.natureId ??
        reference.natures.find((n) => !n.transfer && !n.archived)?.id ??
        reference.natures[0]?.id ??
        null,
    },
    extra: (fields, set) => (
      <>
        <Select
          label={t("reference.nature")}
          required
          data={reference.natures
            .filter((n) => !n.archived || n.id === fields.natureId)
            .map((n) => ({ value: n.id, label: nameOf(n.names) }))}
          allowDeselect={false}
          value={(fields.natureId as string | null) ?? null}
          onChange={(value) => value && set({ natureId: value })}
        />
        <Select
          label={t("reference.group")}
          placeholder={t("reference.noGroup")}
          data={groupOptions}
          clearable
          searchable
          value={(fields.groupId as string | null) ?? null}
          onChange={(value) => set({ groupId: value })}
        />
      </>
    ),
    body: (names, fields) => ({ names, ...fields }),
  });

  const subCategoryEditor = (
    categoryId: string,
    item?: Reference["subCategories"][number],
  ): EditorState => ({
    title: item ? t("reference.editSubCategory") : t("reference.newSubCategory"),
    kind: "sub-categories",
    id: item?.id,
    version: item?.version,
    names: item?.names ?? {},
    fields: { categoryId: item?.categoryId ?? categoryId },
    extra: (fields, set) => (
      <Select
        label={t("reference.category")}
        description={item ? t("reference.moveHint") : undefined}
        data={categoryOptions}
        searchable
        allowDeselect={false}
        value={fields.categoryId as string}
        onChange={(value) => value && set({ categoryId: value })}
      />
    ),
    body: (names, fields) => ({ names, categoryId: fields.categoryId }),
  });

  const groups = visible(reference.groups);
  /** Categories shown directly under their nature in the dashboard. */
  const ungrouped = visible(reference.categories.filter((c) => c.groupId === null));
  const change = useReferenceChange(bookId);
  const navigate = useNavigate();
  const opened = useRef(false);
  // A link from the dashboard opens the editor of the item it names, once.
  useEffect(() => {
    if (!edit || opened.current || !canEdit) return;
    opened.current = true;
    const group = reference.groups.find((g) => g.id === edit);
    const item = reference.categories.find((c) => c.id === edit);
    const sub = reference.subCategories.find((s) => s.id === edit);
    if (group) openEditor(groupEditor(group));
    else if (item) openEditor(categoryEditor(item.groupId, item));
    else if (sub) openEditor(subCategoryEditor(sub.categoryId, sub));
    void navigate({
      to: "/books/$bookId",
      params: { bookId },
      search: { view: "reference" },
      replace: true,
    });
  });
  /** The groups directly under a parent, in their order. */
  const siblings = (parentId: string | null) =>
    groups
      .filter(
        (g) =>
          (g.parentId !== null && groups.some((p) => p.id === g.parentId) ? g.parentId : null) ===
          parentId,
      )
      .sort((a, b) => a.position - b.position || nameOf(a.names).localeCompare(nameOf(b.names)));
  const reorderGroups = (ids: string[]) =>
    change.mutate({ kind: "groups", id: "reorder", method: "POST", body: { ids } });
  const reorderCategories = (ids: string[]) =>
    change.mutate({ kind: "categories", id: "reorder", method: "POST", body: { ids } });
  const groupDrag = useDragOrder(reorderGroups);
  const categoryDrag = useDragOrder(reorderCategories);
  /** Swaps an item with its neighbour: the whole row of siblings is renumbered at once. */
  const swap = (ids: string[], id: string, by: -1 | 1) => {
    const at = ids.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to]!, ids[at]!];
    return ids;
  };
  const move = (group: Reference["groups"][number], by: -1 | 1) => {
    const ids = swap(
      siblings(group.parentId).map((g) => g.id),
      group.id,
      by,
    );
    if (ids) reorderGroups(ids);
  };
  const moveCategory = (ids: string[], id: string, by: -1 | 1) => {
    const swapped = swap([...ids], id, by);
    if (swapped) reorderCategories(swapped);
  };

  /** The categories of a group, or those without a group, each with its sub-categories. */
  const categoryTable = (categories: Reference["categories"], groupId: string | null) => {
    const list = `categories:${groupId ?? ""}`;
    const ids = categories.map((c) => c.id);
    return (
      <Table>
        <Table.Tbody>
          {categories.map((item, index) => {
            const subCategories = visible(
              reference.subCategories.filter((s) => s.categoryId === item.id),
            ).sort((a, b) => nameOf(a.names).localeCompare(nameOf(b.names)));
            return (
              <Table.Tr key={item.id} {...categoryDrag.target(list, item.id)}>
                {canEdit && (
                  <Table.Td w={64} valign="top">
                    <Group gap={0} wrap="nowrap">
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        size="sm"
                        style={{ cursor: "grab" }}
                        aria-label={t("reference.drag")}
                        {...categoryDrag.handle(list, item.id, ids)}
                      >
                        ⠿
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        size="sm"
                        aria-label={t("reference.moveUp")}
                        disabled={index === 0 || change.isPending}
                        onClick={() => moveCategory(ids, item.id, -1)}
                      >
                        ↑
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        size="sm"
                        aria-label={t("reference.moveDown")}
                        disabled={index === ids.length - 1 || change.isPending}
                        onClick={() => moveCategory(ids, item.id, 1)}
                      >
                        ↓
                      </ActionIcon>
                    </Group>
                  </Table.Td>
                )}
                <Table.Td valign="top">
                  <Group gap="xs">
                    <Text fw={500}>
                      <EditLink
                        canEdit={canEdit}
                        onEdit={() => openEditor(categoryEditor(groupId, item))}
                      >
                        {nameOf(item.names)}
                      </EditLink>
                    </Text>
                    <Badge size="xs" variant="dot">
                      {natureName(item.natureId)}
                    </Badge>
                    <ArchivedBadge archived={item.archived} />
                  </Group>
                  <Stack gap={2} mt={4} pl="md">
                    {subCategories.map((sub) => (
                      <Group key={sub.id} gap="xs" wrap="nowrap">
                        <Text size="sm">
                          <EditLink
                            canEdit={canEdit}
                            onEdit={() => openEditor(subCategoryEditor(item.id, sub))}
                          >
                            {nameOf(sub.names)}
                          </EditLink>
                        </Text>
                        <ArchivedBadge archived={sub.archived} />
                        <ItemMenu
                          bookId={bookId}
                          kind="sub-categories"
                          id={sub.id}
                          version={sub.version}
                          archived={sub.archived}
                          canEdit={canEdit}
                          onEdit={() => openEditor(subCategoryEditor(item.id, sub))}
                        />
                      </Group>
                    ))}
                  </Stack>
                  {canEdit && (
                    <QuickAdd
                      bookId={bookId}
                      categoryId={item.id}
                      language={reference.defaultLanguage}
                    />
                  )}
                </Table.Td>
                <Table.Td w={50} valign="top">
                  <ItemMenu
                    bookId={bookId}
                    kind="categories"
                    id={item.id}
                    version={item.version}
                    archived={item.archived}
                    canEdit={canEdit}
                    onEdit={() => openEditor(categoryEditor(groupId, item))}
                  >
                    <Menu.Item onClick={() => openEditor(subCategoryEditor(item.id))}>
                      {t("reference.newSubCategory")}
                    </Menu.Item>
                  </ItemMenu>
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    );
  };

  const renderGroup = (group: Reference["groups"][number], depth: number) => {
    const row = siblings(group.parentId);
    const at = row.findIndex((g) => g.id === group.id);
    const categories = visible(reference.categories.filter((c) => c.groupId === group.id));
    const children = siblings(group.id);
    const isFolded = folded.has(group.id);
    return (
      <Paper
        key={group.id}
        withBorder
        p="sm"
        {...groupDrag.target(`groups:${group.parentId ?? ""}`, group.id)}
        style={{
          ...groupDrag.target(`groups:${group.parentId ?? ""}`, group.id).style,
          ...(group.color
            ? { borderLeft: `4px solid var(--mantine-color-${group.color}-6)` }
            : undefined),
        }}
      >
        <Group justify="space-between" mb={isFolded ? 0 : "xs"}>
          <Group gap="xs">
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              aria-expanded={!isFolded}
              aria-label={isFolded ? t("reference.expand") : t("reference.collapse")}
              onClick={() => toggleFold(group.id)}
            >
              {isFolded ? "▸" : "▾"}
            </ActionIcon>
            {canEdit && (
              <Group gap={0}>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  style={{ cursor: "grab" }}
                  aria-label={t("reference.drag")}
                  {...groupDrag.handle(
                    `groups:${group.parentId ?? ""}`,
                    group.id,
                    row.map((g) => g.id),
                  )}
                >
                  ⠿
                </ActionIcon>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={t("reference.moveUp")}
                  disabled={at <= 0 || change.isPending}
                  onClick={() => move(group, -1)}
                >
                  ↑
                </ActionIcon>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={t("reference.moveDown")}
                  disabled={at < 0 || at >= row.length - 1 || change.isPending}
                  onClick={() => move(group, 1)}
                >
                  ↓
                </ActionIcon>
              </Group>
            )}
            <Popover withinPortal disabled={!canEdit}>
              <Popover.Target>
                <ColorSwatch
                  component="button"
                  type="button"
                  size={18}
                  color={
                    group.color
                      ? `var(--mantine-color-${group.color}-6)`
                      : "var(--mantine-color-gray-3)"
                  }
                  aria-label={t("reference.color")}
                  style={{ cursor: canEdit ? "pointer" : "default" }}
                />
              </Popover.Target>
              <Popover.Dropdown>
                <ColorPicker
                  value={group.color}
                  onChange={(color) =>
                    change.mutate({
                      kind: "groups",
                      id: group.id,
                      method: "PATCH",
                      body: { color, version: group.version },
                    })
                  }
                />
              </Popover.Dropdown>
            </Popover>
            <Title order={depth === 0 ? 4 : 5}>
              <EditLink canEdit={canEdit} onEdit={() => openEditor(groupEditor(group))}>
                {nameOf(group.names)}
              </EditLink>
            </Title>
            <ArchivedBadge archived={group.archived} />
            {isFolded && (
              <Text size="sm" c="dimmed">
                {t("reference.foldedCount", { count: categories.length })}
              </Text>
            )}
          </Group>
          <ItemMenu
            bookId={bookId}
            kind="groups"
            id={group.id}
            version={group.version}
            archived={group.archived}
            canEdit={canEdit}
            onEdit={() => openEditor(groupEditor(group))}
          >
            <Menu.Item onClick={() => openEditor(categoryEditor(group.id))}>
              {t("reference.newCategory")}
            </Menu.Item>
            <Menu.Item onClick={() => openEditor(groupEditor(undefined, group.id))}>
              {t("reference.newSubGroup")}
            </Menu.Item>
          </ItemMenu>
        </Group>
        {!isFolded && categoryTable(categories, group.id)}
        {!isFolded && children.length > 0 && (
          <Stack mt="sm" ml="md">
            {children.map((child) => renderGroup(child, depth + 1))}
          </Stack>
        )}
      </Paper>
    );
  };

  return (
    <Stack>
      <Group>
        {canEdit && (
          <Button onClick={() => openEditor(groupEditor())}>{t("reference.newGroup")}</Button>
        )}
        {canEdit && (
          <Button variant="default" onClick={() => openEditor(categoryEditor(null))}>
            {t("reference.newCategory")}
          </Button>
        )}
        <Button variant="default" onClick={() => setFolded(new Set())}>
          {t("reference.expandAll")}
        </Button>
        <Button variant="default" onClick={() => setFolded(new Set(groups.map((g) => g.id)))}>
          {t("reference.collapseAll")}
        </Button>
      </Group>
      {groups.length === 0 && <Text c="dimmed">{t("reference.emptyCategories")}</Text>}
      {siblings(null).map((group) => renderGroup(group, 0))}
      {ungrouped.length > 0 && (
        <Paper withBorder p="sm">
          <Group mb="xs">
            <Title order={4} c="dimmed">
              {t("reference.noGroup")}
            </Title>
          </Group>
          {categoryTable(ungrouped, null)}
        </Paper>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

/**
 * Sets an account's opening balance: from the balance read in the online bank
 * (the usual way), or straight to an amount. The result is shown before saving.
 */
function OpeningForm({
  bookId,
  bookCurrency,
  account,
  onClose,
}: {
  bookId: string;
  bookCurrency: string;
  account: Reference["accounts"][number];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const set = useSetOpening(bookId);
  const balances = useBalances(bookId);
  const [mode, setMode] = useState<"balance" | "opening">("balance");
  const [amount, setAmount] = useState("");
  const [rate, setRate] = useState("");
  const needsRate = account.currency !== bookCurrency;
  const text = amount.trim().replace(",", ".");
  const parsed = (() => {
    try {
      return text === "" ? null : parseAmount(text, account.currency).minor;
    } catch {
      return null;
    }
  })();
  const current = parseAmount(account.openingBalance, account.currency).minor;
  const reconciled = balances.data?.find((b) => b.accountId === account.id)?.reconciled;
  // The reconciled balance holds the opening balance: take it out to get what the entries add up to.
  const entries =
    reconciled === undefined ? null : parseAmount(reconciled, account.currency).minor - current;
  const result =
    parsed === null
      ? null
      : mode === "opening"
        ? parsed
        : entries === null
          ? null
          : parsed - entries;
  const show = (minor: bigint) => formatMoney({ minor, currency: account.currency }, i18n.language);

  function submit(event: FormEvent) {
    event.preventDefault();
    set.mutate(
      {
        accountId: account.id,
        body: mode === "balance" ? { balance: text } : { opening: text },
        exchangeRate: needsRate ? rate.trim().replace(",", ".") : undefined,
        version: account.version,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Stack component="form" onSubmit={submit}>
      {set.error && <Alert color="red">{t("common.error", { message: set.error.message })}</Alert>}
      <Text size="sm" c="dimmed">
        {t("reference.openingIntro")}
      </Text>
      <SegmentedControl
        value={mode}
        onChange={(value) => setMode(value as "balance" | "opening")}
        data={[
          { value: "balance", label: t("reference.openingFromBalance") },
          { value: "opening", label: t("reference.openingAmount") },
        ]}
      />
      <TextInput
        label={mode === "balance" ? t("reference.bankBalance") : t("reference.openingBalance")}
        description={
          mode === "balance" ? t("reference.bankBalanceHint") : t("reference.openingAmountHint")
        }
        required
        data-autofocus
        value={amount}
        onChange={(e) => setAmount(e.currentTarget.value)}
        rightSection={<Text size="xs">{account.currency}</Text>}
        rightSectionWidth={44}
      />
      {needsRate && (
        <TextInput
          label={t("journal.exchangeRate")}
          description={t("reference.openingRateHint", { from: account.currency, to: bookCurrency })}
          value={rate}
          onChange={(e) => setRate(e.currentTarget.value)}
        />
      )}
      <Text size="sm">
        {t("reference.openingNow", { amount: show(current) })}
        {result !== null && (
          <>
            <br />
            <b>{t("reference.openingAfter", { amount: show(result) })}</b>{" "}
            {result !== current && `(${show(result - current)})`}
          </>
        )}
      </Text>
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={set.isPending} disabled={parsed === null}>
          {t("common.save")}
        </Button>
      </Group>
    </Stack>
  );
}

function AccountsTab({
  bookId,
  bookCurrency,
  reference,
  canEdit,
  showArchived,
  openEditor,
}: TabProps) {
  const { t, i18n } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const [openingOf, setOpeningOf] = useState<Reference["accounts"][number] | null>(null);
  const accounts = reference.accounts
    .filter((a) => showArchived || !a.archived)
    .sort((a, b) => nameOf(a.names).localeCompare(nameOf(b.names)));

  const editor = (item?: Reference["accounts"][number]): EditorState => ({
    title: item ? t("reference.editAccount") : t("reference.newAccount"),
    kind: "accounts",
    id: item?.id,
    version: item?.version,
    names: item?.names ?? {},
    fields: {
      currency: item?.currency ?? "EUR",
      lowBalanceThreshold: item?.lowBalanceThreshold ?? "",
      holdingTypeId: item?.holdingTypeId ?? null,
    },
    extra: (fields, set) => (
      <>
        <Select
          label={t("books.currency")}
          description={t("reference.currencyHint")}
          disabled={!!item}
          searchable
          data={currencyOptions(i18n.language)}
          allowDeselect={false}
          value={fields.currency as string}
          onChange={(value) => value && set({ currency: value })}
        />
        <TextInput
          label={t("reference.threshold")}
          description={t("reference.thresholdHint")}
          placeholder="-500"
          value={fields.lowBalanceThreshold as string}
          onChange={(e) => set({ lowBalanceThreshold: e.currentTarget.value })}
        />
        <Select
          label={t("reference.holdingType")}
          clearable
          data={reference.holdingTypes
            .filter((type) => !type.archived || type.id === fields.holdingTypeId)
            .map((type) => ({ value: type.id, label: nameOf(type.names) }))}
          value={(fields.holdingTypeId as string | null) ?? null}
          onChange={(value) => set({ holdingTypeId: value })}
        />
      </>
    ),
    body: (names, fields) => {
      const lowBalanceThreshold =
        fields.lowBalanceThreshold !== ""
          ? String(fields.lowBalanceThreshold).replace(",", ".")
          : null;
      const holdingTypeId = (fields.holdingTypeId as string | null) ?? null;
      return item
        ? { names, lowBalanceThreshold, holdingTypeId }
        : { names, currency: fields.currency, lowBalanceThreshold, holdingTypeId };
    },
  });

  return (
    <Stack>
      {canEdit && (
        <Group>
          <Button onClick={() => openEditor(editor())}>{t("reference.newAccount")}</Button>
        </Group>
      )}
      {accounts.length === 0 && <Text c="dimmed">{t("reference.emptyAccounts")}</Text>}
      {accounts.length > 0 && (
        <DataTable minWidth={700}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("reference.name")}</Table.Th>
              <Table.Th>{t("books.currency")}</Table.Th>
              <Table.Th>{t("reference.threshold")}</Table.Th>
              <Table.Th>{t("reference.openingBalance")}</Table.Th>
              <Table.Th>{t("reference.holdingType")}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {accounts.map((item) => (
              <Table.Tr key={item.id}>
                <Table.Td>
                  <Group gap="xs">
                    {nameOf(item.names)}
                    <ArchivedBadge archived={item.archived} />
                  </Group>
                </Table.Td>
                <Table.Td>{item.currency}</Table.Td>
                <Table.Td>
                  {item.lowBalanceThreshold === null
                    ? ""
                    : formatMoney(
                        parseAmount(item.lowBalanceThreshold, item.currency),
                        i18n.language,
                      )}
                </Table.Td>
                <Table.Td>
                  {formatMoney(parseAmount(item.openingBalance, item.currency), i18n.language)}
                </Table.Td>
                <Table.Td>
                  {item.holdingTypeId
                    ? nameOf(
                        reference.holdingTypes.find((type) => type.id === item.holdingTypeId)
                          ?.names ?? {},
                      )
                    : ""}
                </Table.Td>
                <Table.Td w={50}>
                  <ItemMenu
                    bookId={bookId}
                    kind="accounts"
                    id={item.id}
                    version={item.version}
                    archived={item.archived}
                    canEdit={canEdit}
                    onEdit={() => openEditor(editor(item))}
                  >
                    <Menu.Item onClick={() => setOpeningOf(item)}>
                      {t("reference.setOpening")}
                    </Menu.Item>
                  </ItemMenu>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
      )}
      <Modal
        opened={openingOf !== null}
        onClose={() => setOpeningOf(null)}
        title={t("reference.setOpeningTitle", { name: openingOf ? nameOf(openingOf.names) : "" })}
      >
        {openingOf && (
          <OpeningForm
            bookId={bookId}
            bookCurrency={bookCurrency}
            account={openingOf}
            onClose={() => setOpeningOf(null)}
          />
        )}
      </Modal>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Natures and balances: one list, in the order the dashboard shows it
// ---------------------------------------------------------------------------

function NaturesTab({ bookId, reference, canEdit, showArchived, openEditor }: TabProps) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const change = useReferenceChange(bookId);

  const lines = [
    ...reference.natures.map((n) => ({ kind: "nature" as const, item: n })),
    ...reference.balances.map((b) => ({ kind: "balance" as const, item: b })),
  ]
    .filter(({ item }) => showArchived || !item.archived)
    .sort((a, b) => a.item.position - b.item.position);
  const natureName = (id: string) => {
    const found = reference.natures.find((n) => n.id === id);
    return found ? nameOf(found.names) : "";
  };
  const placeOf = (kind: "nature" | "balance", id: string) =>
    reference.natures.some((n) => kind === "nature" && n.id === id)
      ? reference.natures.find((n) => n.id === id)!.position
      : (reference.balances.find((b) => b.id === id)?.position ?? 0);

  /** Swaps a line with its neighbour: the whole list is renumbered at once. */
  const move = (at: number, by: -1 | 1) => {
    const to = at + by;
    if (to < 0 || to >= lines.length) return;
    const items = lines.map(({ kind, item }) => ({ kind, id: item.id }));
    [items[at], items[to]] = [items[to]!, items[at]!];
    change.mutate({ kind: "lines", id: "reorder", method: "POST", body: { items } });
  };

  const natureEditor = (item?: Reference["natures"][number]): EditorState => ({
    title: item ? t("reference.editNature") : t("reference.newNature"),
    kind: "natures",
    id: item?.id,
    version: item?.version,
    names: item?.names ?? {},
    fields: { sign: item?.sign ?? -1, transfer: item?.transfer ?? false },
    extra: (fields, set) => (
      <>
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            {t("reference.sign")}
          </Text>
          <SegmentedControl
            data={[
              { value: "1", label: t("reference.signAsEntered") },
              { value: "-1", label: t("reference.signReversed") },
            ]}
            value={String(fields.sign)}
            onChange={(value) => set({ sign: Number(value) })}
          />
        </Stack>
        <Switch
          label={t("reference.transfer")}
          description={t("reference.transferHint")}
          checked={fields.transfer === true}
          onChange={(event) => set({ transfer: event.currentTarget.checked })}
        />
      </>
    ),
    body: (names, fields) => ({ names, sign: fields.sign, transfer: fields.transfer }),
  });

  const balanceEditor = (item?: Reference["balances"][number]): EditorState => ({
    title: item ? t("reference.editBalance") : t("reference.newBalance"),
    kind: "balances",
    id: item?.id,
    version: item?.version,
    names: item?.names ?? {},
    fields: { natureIds: item?.natureIds ?? [] },
    extra: (fields, set) => (
      <MultiSelect
        label={t("reference.balanceNatures")}
        description={t("reference.balanceNaturesHint")}
        required
        data={reference.natures
          .filter((n) => !n.archived || (fields.natureIds as string[]).includes(n.id))
          .map((n) => ({ value: n.id, label: nameOf(n.names) }))}
        value={fields.natureIds as string[]}
        onChange={(natureIds) => set({ natureIds })}
      />
    ),
    body: (names, fields) => ({ names, natureIds: fields.natureIds }),
  });

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t("reference.naturesIntro")}
      </Text>
      {canEdit && (
        <Group>
          <Button onClick={() => openEditor(natureEditor())}>{t("reference.newNature")}</Button>
          <Button variant="default" onClick={() => openEditor(balanceEditor())}>
            {t("reference.newBalance")}
          </Button>
        </Group>
      )}
      <Table>
        <Table.Tbody>
          {lines.map(({ kind, item }, at) => {
            // A balance listed above one of its natures still adds it up: only a hint.
            const early =
              kind === "balance" &&
              (item as Reference["balances"][number]).natureIds.some(
                (id) => placeOf("nature", id) > item.position,
              );
            return (
              <Table.Tr key={`${kind}:${item.id}`}>
                {canEdit && (
                  <Table.Td w={70}>
                    <Group gap={0} wrap="nowrap">
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        size="sm"
                        aria-label={t("reference.moveUp")}
                        disabled={at === 0 || change.isPending}
                        onClick={() => move(at, -1)}
                      >
                        ↑
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        size="sm"
                        aria-label={t("reference.moveDown")}
                        disabled={at === lines.length - 1 || change.isPending}
                        onClick={() => move(at, 1)}
                      >
                        ↓
                      </ActionIcon>
                    </Group>
                  </Table.Td>
                )}
                <Table.Td>
                  <Group gap="xs">
                    <Text fw={kind === "balance" ? 700 : 500}>{nameOf(item.names)}</Text>
                    {kind === "nature" ? (
                      <>
                        {(item as Reference["natures"][number]).transfer && (
                          <Badge size="xs" variant="dot">
                            {t("reference.transferBadge")}
                          </Badge>
                        )}
                        <Badge size="xs" variant="light" color="gray">
                          {(item as Reference["natures"][number]).sign === -1
                            ? t("reference.signReversed")
                            : t("reference.signAsEntered")}
                        </Badge>
                      </>
                    ) : (
                      <>
                        <Badge size="xs" variant="light" color="grape">
                          {t("reference.balance")}
                        </Badge>
                        <Text size="sm" c="dimmed">
                          {(item as Reference["balances"][number]).natureIds
                            .map(natureName)
                            .join(" + ")}
                        </Text>
                        {early && (
                          <Badge size="xs" variant="outline" color="yellow">
                            {t("reference.balanceAbove")}
                          </Badge>
                        )}
                      </>
                    )}
                    <ArchivedBadge archived={item.archived} />
                  </Group>
                </Table.Td>
                <Table.Td w={50}>
                  <ItemMenu
                    bookId={bookId}
                    kind={kind === "nature" ? "natures" : "balances"}
                    id={item.id}
                    version={item.version}
                    archived={item.archived}
                    canEdit={canEdit}
                    onEdit={() =>
                      openEditor(
                        kind === "nature"
                          ? natureEditor(item as Reference["natures"][number])
                          : balanceEditor(item as Reference["balances"][number]),
                      )
                    }
                  />
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Holding types, in the order they stack in the net worth
// ---------------------------------------------------------------------------

function HoldingTypesTab({ bookId, reference, canEdit, showArchived, openEditor }: TabProps) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const change = useReferenceChange(bookId);
  const types = reference.holdingTypes
    .filter((type) => showArchived || !type.archived)
    .sort((a, b) => a.position - b.position);

  /** Swaps a type with its neighbour: the whole list is renumbered at once. */
  const move = (at: number, by: -1 | 1) => {
    const to = at + by;
    if (to < 0 || to >= types.length) return;
    const ids = types.map((type) => type.id);
    [ids[at], ids[to]] = [ids[to]!, ids[at]!];
    change.mutate({ kind: "holding-types", id: "reorder", method: "POST", body: { ids } });
  };

  const editor = (item?: Reference["holdingTypes"][number]): EditorState => ({
    title: item ? t("reference.editHoldingType") : t("reference.newHoldingType"),
    kind: "holding-types",
    id: item?.id,
    version: item?.version,
    names: item?.names ?? {},
    fields: { frequency: item?.frequency === null || !item ? "" : String(item.frequency) },
    extra: (fields, set) => (
      <TextInput
        label={t("reference.frequency")}
        inputMode="numeric"
        placeholder={t("reference.frequencyNone")}
        value={fields.frequency as string}
        onChange={(e) => set({ frequency: e.currentTarget.value })}
      />
    ),
    body: (names, fields) => {
      const months = String(fields.frequency).trim();
      return { names, frequency: months === "" ? null : Number(months) };
    },
  });

  return (
    <Stack>
      {canEdit && (
        <Group>
          <Button onClick={() => openEditor(editor())}>{t("reference.newHoldingType")}</Button>
        </Group>
      )}
      {types.length === 0 && <Text c="dimmed">{t("reference.emptyHoldingTypes")}</Text>}
      <Table>
        <Table.Tbody>
          {types.map((item, at) => (
            <Table.Tr key={item.id}>
              {canEdit && (
                <Table.Td w={70}>
                  <Group gap={0} wrap="nowrap">
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      size="sm"
                      aria-label={t("reference.moveUp")}
                      disabled={at === 0 || change.isPending}
                      onClick={() => move(at, -1)}
                    >
                      ↑
                    </ActionIcon>
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      size="sm"
                      aria-label={t("reference.moveDown")}
                      disabled={at === types.length - 1 || change.isPending}
                      onClick={() => move(at, 1)}
                    >
                      ↓
                    </ActionIcon>
                  </Group>
                </Table.Td>
              )}
              <Table.Td>
                <Group gap="xs">
                  <Text fw={500}>{nameOf(item.names)}</Text>
                  {item.frequency !== null && (
                    <Badge size="xs" variant="light" color="gray">
                      {t("reference.frequencyBadge", { count: item.frequency })}
                    </Badge>
                  )}
                  <ArchivedBadge archived={item.archived} />
                </Group>
              </Table.Td>
              <Table.Td w={50}>
                <ItemMenu
                  bookId={bookId}
                  kind="holding-types"
                  id={item.id}
                  version={item.version}
                  archived={item.archived}
                  canEdit={canEdit}
                  onEdit={() => openEditor(editor(item))}
                />
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Tax regimes
// ---------------------------------------------------------------------------

function TaxRegimesTab({ bookId, reference, canEdit, showArchived, openEditor }: TabProps) {
  const { t } = useTranslation();
  const nameOf = useNameOf(reference.defaultLanguage);
  const regimes = reference.taxRegimes
    .filter((regime) => showArchived || !regime.archived)
    .sort((a, b) => nameOf(a.names).localeCompare(nameOf(b.names)));

  const editor = (item?: Reference["taxRegimes"][number]): EditorState => ({
    title: item ? t("reference.editTaxRegime") : t("reference.newTaxRegime"),
    kind: "tax-regimes",
    id: item?.id,
    version: item?.version,
    names: item?.names ?? {},
    fields: {
      gainTaxes: taxDrafts(item?.gainTaxes ?? []),
      addBackDepreciation: item?.addBackDepreciation ?? false,
      distributionRate: item?.distributionRate ?? "0",
    },
    extra: (fields, set) => <TaxFields fields={fields as unknown as TaxDraftFields} set={set} />,
    body: (names, fields) => ({ names, ...taxBody(fields as unknown as TaxDraftFields) }),
  });

  return (
    <Stack>
      {canEdit && (
        <Group>
          <Button onClick={() => openEditor(editor())}>{t("reference.newTaxRegime")}</Button>
        </Group>
      )}
      {regimes.length === 0 && <Text c="dimmed">{t("reference.emptyTaxRegimes")}</Text>}
      <Table>
        <Table.Tbody>
          {regimes.map((item) => (
            <Table.Tr key={item.id}>
              <Table.Td>
                <Group gap="xs">
                  <Text fw={500}>{nameOf(item.names)}</Text>
                  {item.gainTaxes.map((tax, at) => (
                    <Badge key={at} size="xs" variant="light" color="gray">
                      {tax.name} {tax.rate} %
                    </Badge>
                  ))}
                  <ArchivedBadge archived={item.archived} />
                </Group>
              </Table.Td>
              <Table.Td w={50}>
                <ItemMenu
                  bookId={bookId}
                  kind="tax-regimes"
                  id={item.id}
                  version={item.version}
                  archived={item.archived}
                  canEdit={canEdit}
                  onEdit={() => openEditor(editor(item))}
                />
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

interface TabProps {
  bookId: string;
  bookCurrency: string;
  reference: Reference;
  canEdit: boolean;
  showArchived: boolean;
  openEditor: (state: EditorState) => void;
  /** An item to open in its editor at once, from a link elsewhere in the book. */
  edit?: string;
}

export function ReferenceData({
  bookId,
  bookCurrency,
  canEdit,
  edit,
}: {
  bookId: string;
  bookCurrency: string;
  canEdit: boolean;
  edit?: string;
}) {
  const { t } = useTranslation();
  const reference = useReference(bookId);
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);

  if (reference.error) {
    return <Alert color="red">{t("common.error", { message: reference.error.message })}</Alert>;
  }
  if (!reference.data) return null;

  const props: TabProps = {
    bookId,
    bookCurrency,
    reference: reference.data,
    canEdit,
    showArchived,
    openEditor: setEditor,
    edit,
  };

  return (
    <Stack>
      <Tabs defaultValue="categories" keepMounted={false}>
        <Group justify="space-between">
          <Tabs.List>
            <Tabs.Tab value="categories">{t("reference.categories")}</Tabs.Tab>
            <Tabs.Tab value="natures">{t("reference.natures")}</Tabs.Tab>
            <Tabs.Tab value="accounts">{t("reference.accounts")}</Tabs.Tab>
            <Tabs.Tab value="holdingTypes">{t("reference.holdingTypes")}</Tabs.Tab>
            <Tabs.Tab value="taxRegimes">{t("reference.taxRegimes")}</Tabs.Tab>
          </Tabs.List>
          <Switch
            label={t("reference.showArchived")}
            checked={showArchived}
            onChange={(e) => setShowArchived(e.currentTarget.checked)}
          />
        </Group>
        <Tabs.Panel value="categories" pt="md">
          <CategoriesTab {...props} />
        </Tabs.Panel>
        <Tabs.Panel value="natures" pt="md">
          <NaturesTab {...props} />
        </Tabs.Panel>
        <Tabs.Panel value="accounts" pt="md">
          <AccountsTab {...props} />
        </Tabs.Panel>
        <Tabs.Panel value="holdingTypes" pt="md">
          <HoldingTypesTab {...props} />
        </Tabs.Panel>
        <Tabs.Panel value="taxRegimes" pt="md">
          <TaxRegimesTab {...props} />
        </Tabs.Panel>
      </Tabs>
      <Modal opened={editor !== null} onClose={() => setEditor(null)} title={editor?.title}>
        {editor && (
          <Editor
            bookId={bookId}
            languages={reference.data.languages}
            state={editor}
            onClose={() => setEditor(null)}
          />
        )}
      </Modal>
    </Stack>
  );
}
