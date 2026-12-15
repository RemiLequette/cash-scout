import {
  cumulative,
  formatMoney,
  money,
  projectedMonths,
  type BudgetSeries,
} from "@cash-scout/domain";
import { Text } from "@mantine/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMonthNames } from "../options";

/** Where the month columns of the grid are, measured from the grid itself. */
interface Columns {
  /** The middle of each month's column and its width, from the left of the table. */
  centers: number[];
  widths: number[];
  /** The width of the whole table, which can be wider than what shows. */
  width: number;
  scrollLeft: number;
}

/**
 * The month columns of the grid, so that the chart can stand under them: their
 * place follows the table as it resizes, and the chart scrolls with it.
 */
function useColumns(grid: HTMLElement | null): Columns | null {
  const [columns, setColumns] = useState<Columns | null>(null);
  useEffect(() => {
    const table = grid?.querySelector("table");
    if (!grid || !table) return;
    const measure = () => {
      const left = table.getBoundingClientRect().left;
      const heads = Array.from(table.querySelectorAll("thead th")).slice(1, 13);
      const rects = heads.map((th) => th.getBoundingClientRect());
      setColumns({
        centers: rects.map((r) => r.left - left + r.width / 2),
        widths: rects.map((r) => r.width),
        width: table.getBoundingClientRect().width,
        scrollLeft: grid.scrollLeft,
      });
    };
    const scroll = () => setColumns((c) => (c ? { ...c, scrollLeft: grid.scrollLeft } : c));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    observer.observe(grid);
    grid.addEventListener("scroll", scroll, { passive: true });
    return () => {
      observer.disconnect();
      grid.removeEventListener("scroll", scroll);
    };
  }, [grid]);
  return columns;
}

const TOP = 14;
const BOTTOM = 16;

/**
 * A line's budget against what is reconciled, under the month columns of the
 * grid: two bars per month, or two running totals, the actual one carried on
 * with the budget of the months left. No figures but in the tooltip.
 */
export function BudgetChart({
  grid,
  series,
  current,
  month,
  start,
  view,
  currency,
  height,
}: {
  grid: HTMLElement | null;
  series: BudgetSeries;
  /** The month under way: 0 for a year not begun, 13 for a year over. */
  current: number;
  /** The month of the selected cell, if any. */
  month: number | null;
  /** The first month of the book's year, 1 for January. */
  start: number;
  view: "monthly" | "cumulative";
  currency: string;
  height: number;
}) {
  const { t, i18n } = useTranslation();
  const monthNames = useMonthNames("short", start);
  const columns = useColumns(grid);
  const [hover, setHover] = useState<number | null>(null);
  if (!columns) return null;

  const show = (minor: bigint) => formatMoney(money(minor, currency), i18n.language);
  const plot = height - TOP - BOTTOM;

  const budgetTotals = cumulative(series.budget);
  const projected = cumulative(projectedMonths(series, current));
  // What is reconciled so far: nothing is drawn for the months ahead.
  const known = Math.min(current, 12);
  const actualTotals = cumulative(series.reconciled).slice(0, known);

  const values =
    view === "monthly"
      ? [...series.budget, ...series.reconciled]
      : [...budgetTotals, ...projected, ...actualTotals];
  const high = values.reduce((a, b) => (b > a ? b : a), 0n);
  const low = values.reduce((a, b) => (b < a ? b : a), 0n);
  const span = Number(high - low) || 1;
  const y = (minor: bigint) => TOP + (Number(high - minor) / span) * plot;
  const zero = y(0n);

  const path = (points: readonly (readonly [number, bigint])[]) =>
    points.map(([x, v], i) => `${i === 0 ? "M" : "L"}${x},${y(v)}`).join(" ");
  const at = (m: number) => columns.centers[m]!;

  const tooltip = (m: number) => {
    const lines =
      view === "monthly"
        ? [
            [t("dashboard.budgetActual"), series.reconciled[m]!],
            [t("dashboard.budgetPlanned"), series.budget[m]!],
          ]
        : [
            ...(m < known ? [[t("dashboard.budgetActualTotal"), actualTotals[m]!]] : []),
            [t("dashboard.budgetPlannedTotal"), budgetTotals[m]!],
            ...(known > 0 && known < 12 && m >= known - 1
              ? [[t("dashboard.budgetProjected"), projected[m]!]]
              : []),
          ];
    return lines as [string, bigint][];
  };

  return (
    <div style={{ position: "relative", overflow: "hidden", height }}>
      <svg
        width={columns.width}
        height={height}
        role="img"
        aria-label={t("dashboard.budgetTab")}
        style={{ display: "block", transform: `translateX(${-columns.scrollLeft}px)` }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
          let nearest = 0;
          columns.centers.forEach((c, i) => {
            if (Math.abs(c - x) < Math.abs(columns.centers[nearest]! - x)) nearest = i;
          });
          setHover(
            x < columns.centers[0]! - columns.widths[0]! / 2 ||
              x > columns.centers[11]! + columns.widths[11]! / 2
              ? null
              : nearest,
          );
        }}
      >
        {columns.centers.map((center, m) => {
          const lit = hover === m || month === m + 1;
          return (
            <g key={m}>
              {lit && (
                <rect
                  x={center - columns.widths[m]! / 2}
                  y={0}
                  width={columns.widths[m]}
                  height={height}
                  fill="var(--mantine-color-blue-light)"
                  opacity={hover === m ? 0.9 : 0.5}
                />
              )}
              <text
                x={center}
                y={height - 4}
                textAnchor="middle"
                fontSize={10}
                fill="var(--mantine-color-dimmed)"
              >
                {monthNames[m]}
              </text>
            </g>
          );
        })}
        <line
          x1={0}
          x2={columns.width}
          y1={zero}
          y2={zero}
          stroke="var(--mantine-color-default-border)"
        />
        {view === "monthly" &&
          columns.centers.map((center, m) => {
            const bar = Math.max(4, Math.min(16, columns.widths[m]! * 0.28));
            const draw = (minor: bigint, offset: number, fill: string) => {
              const top = Math.min(y(minor), zero);
              return (
                <rect
                  x={center + offset}
                  y={top}
                  width={bar}
                  height={Math.abs(y(minor) - zero)}
                  fill={fill}
                />
              );
            };
            return (
              <g key={m}>
                {draw(series.budget[m]!, -bar - 1, "var(--mantine-color-gray-5)")}
                {draw(series.reconciled[m]!, 1, "var(--mantine-color-blue-6)")}
              </g>
            );
          })}
        {view === "cumulative" && (
          <>
            <path
              d={path(budgetTotals.map((v, m) => [at(m), v] as const))}
              fill="none"
              stroke="var(--mantine-color-gray-6)"
              strokeWidth={2}
            />
            {known < 12 && current > 0 && (
              <path
                d={path(projected.map((v, m) => [at(m), v] as const).slice(Math.max(0, known - 2)))}
                fill="none"
                stroke="var(--mantine-color-blue-6)"
                strokeWidth={2}
                strokeDasharray="5 4"
              />
            )}
            {known > 0 && (
              <path
                d={path(actualTotals.map((v, m) => [at(m), v] as const))}
                fill="none"
                stroke="var(--mantine-color-blue-6)"
                strokeWidth={2.5}
              />
            )}
          </>
        )}
      </svg>
      {hover !== null && (
        <div
          style={{
            position: "absolute",
            top: 6,
            left: Math.min(
              Math.max(at(hover) - columns.scrollLeft + 12, 4),
              Math.max(4, (grid?.clientWidth ?? 400) - 190),
            ),
            minWidth: 170,
            padding: "4px 8px",
            pointerEvents: "none",
            background: "var(--mantine-color-body)",
            border: "1px solid var(--mantine-color-default-border)",
            borderRadius: 4,
            boxShadow: "var(--mantine-shadow-sm)",
            fontSize: 12,
          }}
        >
          <Text size="xs" fw={600}>
            {monthNames[hover]}
          </Text>
          {tooltip(hover).map(([label, minor]) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <span>{label}</span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{show(minor)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
