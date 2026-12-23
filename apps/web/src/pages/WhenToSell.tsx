/**
 * The return of keeping a holding until a later sale rather than selling today
 * (see docs/holding-decision.md). It compares, and gives no order to sell.
 */
import type { SaleAhead } from "@cash-scout/domain";
import { Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { DataTable } from "../table";
import { useRate } from "./Returns";

export function WhenToSell({
  sales,
  expected,
  text,
}: {
  sales: SaleAhead[];
  /** What the money would return elsewhere, in percent; null when not typed. */
  expected: number | null;
  text: (amount: bigint) => string;
}) {
  const { t } = useTranslation();
  const rate = useRate();
  const colorOf = (found: number | null) =>
    found === null || expected === null ? undefined : found >= expected ? "teal" : "red";
  const markOf = (found: number | null) =>
    found === null || expected === null ? "" : found >= expected ? " ▲" : " ▼";

  return (
    <DataTable minWidth={600} style={{ fontVariantNumeric: "tabular-nums" }}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{t("yields.sellAt")}</Table.Th>
          {["salePrice", "yearFlow", "gainTax", "left", "keepRate"].map((key) => (
            <Table.Th key={key} ta="right">
              {t(`yields.${key}`)}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {sales.map((s) => (
          <Table.Tr key={s.year}>
            <Table.Td>{t("yields.endOf", { year: String(s.year), years: s.years })}</Table.Td>
            <Table.Td ta="right">{text(s.price)}</Table.Td>
            <Table.Td ta="right">{text(s.flow)}</Table.Td>
            <Table.Td ta="right">{s.taxed ? text(-s.gainTax) : "–"}</Table.Td>
            <Table.Td ta="right">{text(s.inPocket)}</Table.Td>
            <Table.Td ta="right">
              <Text span fw={700} size="sm" c={colorOf(s.rate)}>
                {rate(s.rate)}
                {markOf(s.rate)}
              </Text>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </DataTable>
  );
}
