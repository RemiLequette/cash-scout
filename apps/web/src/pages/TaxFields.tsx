/** The fields of a tax regime's editor, in the reference data. */
import { ActionIcon, Button, Checkbox, Fieldset, Group, Stack, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { decimalInput } from "../journal";

interface RangeDraft {
  from: string;
  to: string;
  percent: string;
}

interface TaxDraft {
  name: string;
  rate: string;
  allowances: RangeDraft[];
}

export interface TaxDraftFields {
  gainTaxes: TaxDraft[];
  addBackDepreciation: boolean;
  distributionRate: string;
}

export const taxDrafts = (
  taxes: readonly {
    name: string;
    rate: string;
    allowances: { from: number; to: number; percent: string }[];
  }[],
): TaxDraft[] =>
  taxes.map((tax) => ({
    name: tax.name,
    rate: tax.rate,
    allowances: tax.allowances.map((r) => ({
      from: String(r.from),
      to: String(r.to),
      percent: r.percent,
    })),
  }));

/** The body sent; the API checks it. */
export const taxBody = (fields: TaxDraftFields) => ({
  gainTaxes: fields.gainTaxes.map((tax) => ({
    name: tax.name,
    rate: decimalInput(tax.rate),
    allowances: tax.allowances.map((r) => ({
      from: Number(r.from),
      to: Number(r.to),
      percent: decimalInput(r.percent),
    })),
  })),
  addBackDepreciation: fields.addBackDepreciation,
  distributionRate: decimalInput(fields.distributionRate || "0"),
});

/** A list with one item replaced, or removed without a replacement. */
const replaced = <T,>(list: T[], at: number, item?: T) =>
  list.flatMap((old, i) => (i !== at ? [old] : item ? [item] : []));

export function TaxFields({
  fields,
  set,
}: {
  fields: TaxDraftFields;
  set: (patch: Partial<TaxDraftFields>) => void;
}) {
  const { t } = useTranslation();
  const change = (at: number, tax?: TaxDraft) =>
    set({ gainTaxes: replaced(fields.gainTaxes, at, tax) });

  return (
    <Stack gap="sm">
      {fields.gainTaxes.map((tax, at) => (
        <Fieldset key={at} legend={t("reference.gainTax")}>
          <Stack gap="xs">
            <Group grow align="flex-end">
              <TextInput
                label={t("reference.name")}
                required
                value={tax.name}
                onChange={(e) => change(at, { ...tax, name: e.currentTarget.value })}
              />
              <TextInput
                label={t("reference.taxRate")}
                required
                inputMode="decimal"
                value={tax.rate}
                onChange={(e) => change(at, { ...tax, rate: e.currentTarget.value })}
              />
            </Group>
            {tax.allowances.map((range, i) => {
              const field = (key: keyof RangeDraft, label: string) => (
                <TextInput
                  size="xs"
                  label={label}
                  inputMode="decimal"
                  value={range[key]}
                  onChange={(e) =>
                    change(at, {
                      ...tax,
                      allowances: replaced(tax.allowances, i, {
                        ...range,
                        [key]: e.currentTarget.value,
                      }),
                    })
                  }
                />
              );
              return (
                <Group key={i} gap="xs" align="flex-end" wrap="nowrap">
                  {field("from", t("reference.fromYear"))}
                  {field("to", t("reference.toYear"))}
                  {field("percent", t("reference.allowancePercent"))}
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    aria-label={t("common.delete")}
                    onClick={() => change(at, { ...tax, allowances: replaced(tax.allowances, i) })}
                  >
                    ✕
                  </ActionIcon>
                </Group>
              );
            })}
            <Group justify="space-between">
              <Button
                size="compact-xs"
                variant="light"
                onClick={() =>
                  change(at, {
                    ...tax,
                    allowances: [...tax.allowances, { from: "", to: "", percent: "" }],
                  })
                }
              >
                {t("reference.addAllowance")}
              </Button>
              <Button size="compact-xs" variant="subtle" color="red" onClick={() => change(at)}>
                {t("common.delete")}
              </Button>
            </Group>
          </Stack>
        </Fieldset>
      ))}
      <Button
        variant="light"
        w="fit-content"
        size="compact-sm"
        onClick={() =>
          set({ gainTaxes: [...fields.gainTaxes, { name: "", rate: "", allowances: [] }] })
        }
      >
        {t("reference.addGainTax")}
      </Button>
      <Checkbox
        label={t("reference.addBackDepreciation")}
        checked={fields.addBackDepreciation}
        onChange={(e) => set({ addBackDepreciation: e.currentTarget.checked })}
      />
      <TextInput
        label={t("reference.distributionRate")}
        inputMode="decimal"
        value={fields.distributionRate}
        onChange={(e) => set({ distributionRate: e.currentTarget.value })}
      />
    </Stack>
  );
}
