import { ActionIcon, Button, Select, Stack, Table, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { useSubCategoryOptions } from "../reference";

/** A fixed part of a split being chosen; the remainder is the line, or the rule's sub-category. */
export interface FixedPartDraft {
  subCategoryId: string | null;
  description: string;
  amount: string;
}

export const newFixedPart = (): FixedPartDraft => ({
  subCategoryId: null,
  description: "",
  amount: "",
});

/**
 * The fixed parts of a split proposed for a statement line, then its remainder:
 * a sub-category chosen elsewhere, whose amount is what the parts leave.
 */
export function FixedParts({
  parts,
  onChange,
  options,
  remainder,
  remainderAmount,
}: {
  parts: FixedPartDraft[];
  onChange: (parts: FixedPartDraft[]) => void;
  /** Sub-categories a part may use: none of a transfer nature. */
  options: ReturnType<typeof useSubCategoryOptions>;
  /** The name of the remainder's sub-category, once chosen. */
  remainder: string | undefined;
  /** What the remainder takes, when the bank amount is known. */
  remainderAmount?: string | undefined;
}) {
  const { t } = useTranslation();
  const patch = (index: number, change: Partial<FixedPartDraft>) =>
    onChange(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
  return (
    <Stack gap={4}>
      <Table verticalSpacing={4} horizontalSpacing={4}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("journal.subCategory")}</Table.Th>
            <Table.Th>{t("journal.description")}</Table.Th>
            <Table.Th w={120} ta="right">
              {t("journal.amount")}
            </Table.Th>
            <Table.Th w={34} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {parts.map((part, index) => (
            <Table.Tr key={index}>
              <Table.Td>
                <Select
                  aria-label={t("journal.subCategory")}
                  searchable
                  data={options}
                  value={part.subCategoryId}
                  onChange={(value) => patch(index, { subCategoryId: value })}
                />
              </Table.Td>
              <Table.Td>
                <TextInput
                  aria-label={t("journal.description")}
                  maxLength={500}
                  value={part.description}
                  onChange={(e) => patch(index, { description: e.currentTarget.value })}
                />
              </Table.Td>
              <Table.Td>
                <TextInput
                  aria-label={t("journal.amount")}
                  inputMode="decimal"
                  styles={{ input: { textAlign: "right" } }}
                  value={part.amount}
                  onChange={(e) => patch(index, { amount: e.currentTarget.value })}
                />
              </Table.Td>
              <Table.Td>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={t("split.removePart")}
                  title={t("split.removePart")}
                  disabled={parts.length <= 1}
                  onClick={() => onChange(parts.filter((_, i) => i !== index))}
                >
                  ×
                </ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
          <Table.Tr>
            <Table.Td>
              <Text size="sm" c="dimmed">
                {t("split.remainder")} : {remainder ?? "—"}
              </Text>
            </Table.Td>
            <Table.Td />
            <Table.Td ta="right">
              <Text size="sm" c="dimmed">
                {remainderAmount ?? ""}
              </Text>
            </Table.Td>
            <Table.Td />
          </Table.Tr>
        </Table.Tbody>
      </Table>
      <Button
        variant="subtle"
        size="compact-sm"
        style={{ alignSelf: "flex-start" }}
        onClick={() => onChange([...parts, newFixedPart()])}
      >
        {t("split.addPart")}
      </Button>
    </Stack>
  );
}
