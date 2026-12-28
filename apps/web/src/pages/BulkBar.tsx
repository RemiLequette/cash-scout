import { Button, Checkbox, Group, Modal, Select, Stack } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Entry, JournalChange } from "../journal";
import { useProjectOptions } from "../projects";
import { usePlainSubCategoryOptions, type Reference } from "../reference";

/** A side of a transfer or a compensation, or a part of a split, goes only with its whole. */
const deletable = (e: Entry) => !e.transferId && !e.compensationId && !e.splitId;

/**
 * The actions on the entries ticked in the journal. Each applies to those it
 * can change, and tells how many it leaves.
 */
export function BulkBar({
  bookId,
  reference,
  entries,
  selected,
  busy,
  onAll,
  onChange,
  onClose,
}: {
  bookId: string;
  reference: Reference;
  /** The entries shown that can be ticked. */
  entries: Entry[];
  /** Those ticked. */
  selected: Entry[];
  /** A change is being saved, or the list is not yet the one filtered. */
  busy: boolean;
  onAll: (on: boolean) => void;
  onChange: (change: JournalChange) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [choosing, setChoosing] = useState(false);
  const [subCategoryId, setSubCategoryId] = useState<string | null>(null);
  const [projecting, setProjecting] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const options = usePlainSubCategoryOptions(reference);
  const projectOptions = useProjectOptions(bookId);
  const none = busy || selected.length === 0;

  const category = reference.subCategories.find((s) => s.id === subCategoryId)?.categoryId;
  const natureId = reference.categories.find((c) => c.id === category)?.natureId;
  const toTransfer = reference.natures.find((n) => n.id === natureId)?.transfer;
  const changeable = selected.filter(
    (e) => !e.transferId && !e.compensationId && !(toTransfer && e.splitId),
  );
  const toDelete = selected.filter(deletable);
  // The sides of a transfer have no project.
  const projectable = selected.filter((e) => !e.transferId);

  const withLeft = (text: string, count: number) =>
    count > 0 ? `${text} ${t("journal.bulk.left", { count })}` : text;

  const reconcile = (reconciled: boolean) =>
    onChange({ action: "reconcile", ids: selected.map((e) => e.id), reconciled });

  function remove() {
    const question = withLeft(
      t("journal.bulk.deleteConfirm", { count: toDelete.length }),
      selected.length - toDelete.length,
    );
    if (window.confirm(question)) {
      onChange({ action: "bulkDelete", ids: toDelete.map((e) => e.id) });
    }
  }

  return (
    <Group gap="xs" wrap="wrap">
      <Checkbox
        size="xs"
        checked={entries.length > 0 && selected.length === entries.length}
        indeterminate={selected.length > 0 && selected.length < entries.length}
        onChange={(e) => onAll(e.currentTarget.checked)}
        label={t("journal.bulk.selected", { count: selected.length })}
        miw={130}
      />
      <Button size="xs" variant="default" disabled={none} onClick={() => reconcile(true)}>
        {t("journal.markReconciled")}
      </Button>
      <Button size="xs" variant="default" disabled={none} onClick={() => reconcile(false)}>
        {t("journal.markForecast")}
      </Button>
      <Button size="xs" variant="default" disabled={none} onClick={() => setChoosing(true)}>
        {t("journal.bulk.subCategory")}
      </Button>
      {projectOptions.length > 0 && (
        <Button size="xs" variant="default" disabled={none} onClick={() => setProjecting(true)}>
          {t("project.bulk.action")}
        </Button>
      )}
      <Button
        size="xs"
        variant="default"
        c="red"
        disabled={busy || toDelete.length === 0}
        onClick={remove}
      >
        {t("common.delete")}
      </Button>
      <Button size="xs" variant="subtle" onClick={onClose}>
        {t("journal.bulk.done")}
      </Button>

      <Modal
        opened={choosing}
        onClose={() => setChoosing(false)}
        title={t("journal.bulk.subCategory")}
      >
        <Stack>
          <Select
            aria-label={t("journal.subCategory")}
            searchable
            data={options}
            value={subCategoryId}
            onChange={setSubCategoryId}
            data-autofocus
          />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setChoosing(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={busy || !subCategoryId || changeable.length === 0}
              onClick={() => {
                onChange({
                  action: "bulkSubCategory",
                  ids: changeable.map((e) => e.id),
                  subCategoryId: subCategoryId!,
                });
                setChoosing(false);
              }}
            >
              {withLeft(
                t("journal.bulk.apply", { count: changeable.length }),
                selected.length - changeable.length,
              )}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={projecting}
        onClose={() => setProjecting(false)}
        title={t("project.bulk.action")}
      >
        <Stack>
          <Select
            aria-label={t("project.one")}
            placeholder={t("project.one")}
            searchable
            clearable
            data={projectOptions}
            value={projectId}
            onChange={setProjectId}
            data-autofocus
          />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setProjecting(false)}>
              {t("common.cancel")}
            </Button>
            {(["remove", "add"] as const).map((mode) => (
              <Button
                key={mode}
                variant={mode === "remove" ? "default" : "filled"}
                disabled={busy || !projectId || projectable.length === 0}
                onClick={() => {
                  onChange({
                    action: "bulkProject",
                    ids: projectable.map((e) => e.id),
                    projectId: projectId!,
                    mode,
                  });
                  setProjecting(false);
                }}
              >
                {withLeft(
                  t(`project.bulk.${mode}`, { count: projectable.length }),
                  selected.length - projectable.length,
                )}
              </Button>
            ))}
          </Group>
        </Stack>
      </Modal>
    </Group>
  );
}
