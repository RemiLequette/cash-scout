import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Center,
  Container,
  Group,
  Loader,
  Menu,
  Modal,
  Select,
  Text,
  Title,
} from "@mantine/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { api } from "./api";
import { authClient, useSession } from "./auth";
import { languages, type Language } from "./i18n";
import { formatDate } from "./journal";
import { Admin } from "./pages/Admin";
import { Book, useBook, type BookView } from "./pages/Book";
import type { WealthTab } from "./pages/Wealth";
import { About } from "./pages/About";
import { Books, useBooks } from "./pages/Books";
import { Help } from "./pages/Help";
import { ChangePassword } from "./pages/Password";
import { Tokens } from "./pages/Tokens";
import { SignIn } from "./pages/SignIn";
import { UndoButtons } from "./undo";

function LanguageSelect() {
  const { t, i18n } = useTranslation();
  return (
    <Select
      aria-label={t("language")}
      w={130}
      value={i18n.language}
      allowDeselect={false}
      onChange={(value) => value && void i18n.changeLanguage(value as Language)}
      data={Object.entries(languages).map(([value, label]) => ({ value, label }))}
    />
  );
}

/** The book open in the page, if any, and the part of it shown. */
function useOpenBook(): { bookId?: string; view: BookView } {
  const { bookId } = useParams({ strict: false });
  const { view } = useSearch({ strict: false });
  return { bookId, view: view ?? "journal" };
}

/** The name of a part of a book; none for the journal, the part a book opens on. */
function useViewName(view: BookView): string | undefined {
  const { t } = useTranslation();
  if (view === "journal") return undefined;
  return t(
    view === "reference"
      ? "book.referenceData"
      : view === "budget"
        ? "book.budget"
        : view === "wealth"
          ? "book.wealth"
          : view === "projects"
            ? "book.projects"
            : view === "dashboard"
              ? "book.dashboard"
              : view === "evolution"
                ? "book.evolution"
                : view === "import"
                  ? "book.import"
                  : "book.settingsAndMembers",
  );
}

/**
 * Names the browser tab, and so a bookmark, after the open book. The book comes first: a narrow tab
 * cuts the end.
 */
function useDocumentTitle(bookId: string | undefined, view: BookView) {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const book = useBook(session ? bookId : undefined);
  const viewName = useViewName(view);
  const bookName = session && bookId ? book.data?.name : undefined;
  const title = [bookName, bookName && viewName, t("app.title")].filter(Boolean).join(" · ");
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/**
 * The open book, as a list of the user's books to switch to another one quickly,
 * and the part shown, next to the app title. The other book opens on the same part.
 */
function BookTitle({ bookId, view }: { bookId: string; view: BookView }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const book = useBook(bookId);
  const books = useBooks();
  const viewName = useViewName(view);
  if (!book.data) return null;
  const data = (books.data ?? [{ id: bookId, name: book.data.name }])
    .map((b) => ({ value: b.id, label: b.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Group gap={4} wrap="nowrap" miw={0}>
      <Select
        aria-label={t("nav.switchBook")}
        variant="unstyled"
        allowDeselect={false}
        searchable={data.length > 8}
        data={data}
        value={bookId}
        onChange={(id) =>
          id &&
          id !== bookId &&
          void navigate({
            to: "/books/$bookId",
            params: { bookId: id },
            search: view === "journal" ? {} : { view },
          })
        }
        comboboxProps={{ width: 280, position: "bottom-start" }}
        w={`calc(${Math.min(book.data.name.length, 28)}ch + 40px)`}
        styles={{ input: { fontWeight: 600, fontSize: "var(--mantine-font-size-md)" } }}
      />
      {viewName && (
        <Text c="dimmed" truncate>
          {"· "}
          {viewName}
        </Text>
      )}
      {book.data.demoDate && (
        <Badge color="orange" variant="light" style={{ flexShrink: 0 }}>
          {t("book.demoBadge", { date: formatDate(book.data.demoDate, i18n.language) })}
        </Badge>
      )}
    </Group>
  );
}

/** All navigation in one menu: the open book, the books, the language and the account. */
function NavMenu({
  onChangePassword,
  onTokens,
  onAbout,
  onSignOut,
}: {
  onChangePassword: () => void;
  onTokens: () => void;
  onAbout: () => void;
  onSignOut: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { data: session } = useSession();
  const { bookId, view } = useOpenBook();
  const book = useBook(bookId);
  const [opened, setOpened] = useState(false);
  const mark = (on: boolean) => (
    <span style={{ display: "inline-block", width: 14 }}>{on ? "✓" : ""}</span>
  );
  const open = (next: BookView) =>
    void navigate({
      to: "/books/$bookId",
      params: { bookId: bookId! },
      search: next === "journal" ? {} : { view: next },
    });
  return (
    <Menu opened={opened} onChange={setOpened} position="bottom-start" width={260} withinPortal>
      <Menu.Target>
        <Burger opened={opened} size="sm" aria-label={t("nav.menu")} />
      </Menu.Target>
      {/* On a phone the menu is taller than the screen: it scrolls on its own. */}
      <Menu.Dropdown
        style={{
          maxHeight: "calc(100dvh - 60px)",
          overflowY: "auto",
          overscrollBehavior: "contain",
        }}
      >
        {bookId && book.data && (
          <>
            <Menu.Label>
              {book.data.name} · {book.data.currency} · {t(`roles.${book.data.role}`)}
            </Menu.Label>
            <Menu.Item leftSection={mark(view === "journal")} onClick={() => open("journal")}>
              {t("book.journal")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "dashboard")} onClick={() => open("dashboard")}>
              {t("book.dashboard")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "evolution")} onClick={() => open("evolution")}>
              {t("book.evolution")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "budget")} onClick={() => open("budget")}>
              {t("book.budget")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "wealth")} onClick={() => open("wealth")}>
              {t("book.wealth")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "projects")} onClick={() => open("projects")}>
              {t("book.projects")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "reference")} onClick={() => open("reference")}>
              {t("book.referenceData")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "import")} onClick={() => open("import")}>
              {t("book.import")}
            </Menu.Item>
            <Menu.Item leftSection={mark(view === "settings")} onClick={() => open("settings")}>
              {t("book.settingsAndMembers")}
            </Menu.Item>
            {/* A plain link: the browser saves the file the API sends. */}
            <Menu.Item
              component="a"
              leftSection={mark(false)}
              href={`/api/books/${bookId}/export`}
              download
            >
              {t("book.export")}
            </Menu.Item>
            <Menu.Divider />
          </>
        )}
        <Menu.Item leftSection={mark(false)} onClick={() => void navigate({ to: "/" })}>
          {t("nav.books")}
        </Menu.Item>
        {session?.user.role === "admin" && (
          <Menu.Item leftSection={mark(false)} onClick={() => void navigate({ to: "/admin" })}>
            {t("nav.admin")}
          </Menu.Item>
        )}
        <Menu.Divider />
        <Menu.Label>{t("language")}</Menu.Label>
        {Object.entries(languages).map(([value, label]) => (
          <Menu.Item
            key={value}
            leftSection={mark(i18n.language === value)}
            onClick={() => void i18n.changeLanguage(value as Language)}
          >
            {label}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Label>{t("help.menu")}</Menu.Label>
        <Menu.Item
          leftSection={mark(false)}
          onClick={() =>
            void navigate({ to: "/help/$topic", params: { topic: "getting-started" } })
          }
        >
          {t("help.online")}
        </Menu.Item>
        <Menu.Item leftSection={mark(false)} onClick={onAbout}>
          {t("help.about")}
        </Menu.Item>
        <Menu.Divider />
        {session && <Menu.Label>{session.user.name}</Menu.Label>}
        <Menu.Item leftSection={mark(false)} onClick={onChangePassword}>
          {t("password.change")}
        </Menu.Item>
        <Menu.Item leftSection={mark(false)} onClick={onTokens}>
          {t("tokens.menu")}
        </Menu.Item>
        <Menu.Item leftSection={mark(false)} color="red" onClick={onSignOut}>
          {t("nav.signOut")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function BookUndo({ bookId }: { bookId: string }) {
  const book = useBook(bookId);
  return book.data ? <UndoButtons bookId={bookId} role={book.data.role} /> : null;
}

/** Shown only when the API cannot reach the database. */
function HealthAlert() {
  const { t } = useTranslation();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async () => (await api.health.$get()).ok,
    refetchInterval: 60_000,
  });
  return health.data === false ? (
    <Alert color="red" title={t("health.title")} mb="md">
      {t("health.error")}
    </Alert>
  ) : null;
}

function Layout() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: session, isPending } = useSession();
  const [changingPassword, setChangingPassword] = useState(false);
  const [tokensOpen, setTokensOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const { bookId, view } = useOpenBook();
  useDocumentTitle(bookId, view);

  if (isPending) {
    return (
      <Center mih="100vh">
        <Loader />
      </Center>
    );
  }

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
  }

  return (
    <AppShell header={{ height: 48 }} padding="sm">
      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Group gap="sm" wrap="nowrap" miw={0}>
              {session && (
                <NavMenu
                  onChangePassword={() => setChangingPassword(true)}
                  onTokens={() => setTokensOpen(true)}
                  onAbout={() => setAboutOpen(true)}
                  onSignOut={() => void signOut()}
                />
              )}
              {/* Decorative: the title beside it names the app. */}
              <img src="/logo-mark.png" alt="" width={32} height={32} />
              <Title order={4} style={{ flexShrink: 0 }}>
                {t("app.title")}
              </Title>
              {session && bookId && <BookTitle bookId={bookId} view={view} />}
            </Group>
            {!session && <LanguageSelect />}
            {session && bookId && <BookUndo bookId={bookId} />}
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main>
        {/* The dashboard's grid has 14 columns: it takes the whole width, as the evolution and the labels. */}
        <Container
          size="lg"
          fluid={view === "dashboard" || view === "evolution" || view === "projects"}
        >
          <HealthAlert />
          {session ? <Outlet /> : <SignIn />}
        </Container>
      </AppShell.Main>
      <Modal
        opened={changingPassword}
        onClose={() => setChangingPassword(false)}
        title={t("password.change")}
      >
        <ChangePassword onClose={() => setChangingPassword(false)} />
      </Modal>
      <Modal
        opened={tokensOpen}
        onClose={() => setTokensOpen(false)}
        title={t("tokens.menu")}
        size="lg"
      >
        <Tokens />
      </Modal>
      <Modal opened={aboutOpen} onClose={() => setAboutOpen(false)} title={t("help.about")}>
        <About />
      </Modal>
    </AppShell>
  );
}

function NotFound() {
  const { t } = useTranslation();
  return <Text c="dimmed">{t("notFound")}</Text>;
}

const rootRoute = createRootRoute({ component: Layout, notFoundComponent: NotFound });

const booksRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: Books });

const bookRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/books/$bookId",
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    view?: Exclude<BookView, "journal">;
    tab?: WealthTab;
    holding?: string;
    edit?: string;
    project?: string;
  } => {
    // The loans have been a part of the wealth since it holds more than them.
    if (search.view === "loans") return { view: "wealth", tab: "loans" };
    if (search.view === "wealth") {
      const tab =
        search.tab === "loans" || search.tab === "holdings" || search.tab === "statement"
          ? search.tab
          : "networth";
      return {
        view: "wealth",
        tab,
        ...(tab === "holdings" && typeof search.holding === "string"
          ? { holding: search.holding }
          : {}),
      };
    }
    return search.view === "dashboard" ||
      search.view === "evolution" ||
      search.view === "budget" ||
      search.view === "import" ||
      search.view === "settings"
      ? { view: search.view }
      : search.view === "projects"
        ? {
            view: "projects",
            ...(typeof search.project === "string" ? { project: search.project } : {}),
          }
        : search.view === "reference"
          ? { view: "reference", ...(typeof search.edit === "string" ? { edit: search.edit } : {}) }
          : {};
  },
  component: function BookPage() {
    const { bookId } = bookRoute.useParams();
    const { view, tab, holding, edit, project } = bookRoute.useSearch();
    return (
      <Book
        key={bookId}
        bookId={bookId}
        view={view ?? "journal"}
        tab={tab}
        holding={holding}
        edit={edit}
        project={project}
      />
    );
  },
});

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  component: Admin,
});

const helpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/help/$topic",
  component: function HelpPage() {
    const { topic } = helpRoute.useParams();
    return <Help topic={topic} />;
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([booksRoute, bookRoute, adminRoute, helpRoute]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
