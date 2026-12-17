# Assistant

An AI assistant (Claude, for instance) can **read** your books to answer questions: where the year will land, why a category overspent, what your net worth did. It never writes: it cannot add, change or delete anything.

## Giving access

1. Open the menu, then **Assistant access**.
2. Give the token a name (the device or the assistant it is for) and **Create**.
3. Copy the token now: it is shown **once** and cannot be read again. If you lose it, revoke it and make another.

The token acts as you, with your rights in each book: it sees the books you are a member of and nothing else. **Revoke** it from the same list as soon as you stop using it; the list shows when each token was last used.

## Connecting an assistant

The assistant talks to `https://<your server>/api/mcp` and sends the token as `Authorization: Bearer <token>`. In Claude Code:

```
claude mcp add --transport http cash-scout https://<your server>/api/mcp --header "Authorization: Bearer <token>"
```

Assistants that only offer a sign-in window (OAuth) cannot connect yet.

## What it can read

The books you belong to and their reference data, the journal (with filters), the account balances, the cash projection, the year dashboard and the years overview, the budgets, the net worth, the holdings and their returns, and the loans with their schedules.

## Your data

What the assistant reads is sent to the company that runs it. Ask only what you are happy to share with it, and use a token per assistant so that you can revoke one without the others.
