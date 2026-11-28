import { Stack, Tabs } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { HoldingPage } from "./HoldingPage";
import { Holdings } from "./Holdings";
import { Loans } from "./Loans";
import { NetWorth } from "./NetWorth";
import { Statement } from "./Statement";

export type WealthTab = "networth" | "loans" | "holdings" | "statement";

/** What a book owns and owes: its net worth, its holdings, their statement, and its loans. */
export function Wealth({
  bookId,
  bookCurrency,
  canEdit,
  tab,
  holding,
}: {
  bookId: string;
  bookCurrency: string;
  canEdit: boolean;
  tab: WealthTab;
  /** The holding whose page is open, on the Holdings tab. */
  holding?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const go = (search: { tab: WealthTab; holding?: string }) =>
    void navigate({
      to: "/books/$bookId",
      params: { bookId },
      search: { view: "wealth", ...search },
    });

  return (
    <Tabs value={tab} onChange={(value) => value && go({ tab: value as WealthTab })}>
      <Tabs.List>
        <Tabs.Tab value="networth">{t("wealth.netWorth")}</Tabs.Tab>
        <Tabs.Tab value="holdings">{t("wealth.holdings")}</Tabs.Tab>
        <Tabs.Tab value="statement">{t("wealth.statement")}</Tabs.Tab>
        <Tabs.Tab value="loans">{t("wealth.loans")}</Tabs.Tab>
      </Tabs.List>
      <Stack pt="md">
        {tab === "networth" && <NetWorth bookId={bookId} bookCurrency={bookCurrency} />}
        {tab === "holdings" &&
          (holding ? (
            <HoldingPage
              bookId={bookId}
              bookCurrency={bookCurrency}
              holdingId={holding}
              canEdit={canEdit}
              onBack={() => go({ tab: "holdings" })}
            />
          ) : (
            <Holdings
              bookId={bookId}
              bookCurrency={bookCurrency}
              canEdit={canEdit}
              onOpen={(id) => go({ tab: "holdings", holding: id })}
            />
          ))}
        {tab === "statement" && (
          <Statement bookId={bookId} bookCurrency={bookCurrency} canEdit={canEdit} />
        )}
        {tab === "loans" && <Loans bookId={bookId} bookCurrency={bookCurrency} canEdit={canEdit} />}
      </Stack>
    </Tabs>
  );
}
