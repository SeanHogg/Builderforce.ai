import { describe, expect, it } from "vitest";
import { migrateConfigEntryId } from "./config-entry-id-migration.js";

type Entries = Record<string, { tag: string }>;
type Account = { entries?: Entries };

function migrate(params: {
  accounts?: Record<string, Account>;
  accountId?: string | null;
  globalEntries?: Entries;
  oldId?: string;
  newId?: string;
}) {
  return migrateConfigEntryId<Account, { tag: string }>({
    accounts: params.accounts,
    accountId: params.accountId,
    entriesOf: (account) => account?.entries,
    globalEntries: params.globalEntries,
    oldId: params.oldId ?? "old",
    newId: params.newId ?? "new",
  });
}

describe("migrateConfigEntryId", () => {
  it("migrates the account and global entries in one pass", () => {
    const accounts = { Primary: { entries: { old: { tag: "account" } } as Entries } };
    const globalEntries: Entries = { old: { tag: "global" } };

    expect(migrate({ accounts, accountId: "primary", globalEntries })).toEqual({
      migrated: true,
      skippedExisting: false,
      scopes: ["account", "global"],
    });
    expect(accounts.Primary.entries).toEqual({ new: { tag: "account" } });
    expect(globalEntries).toEqual({ new: { tag: "global" } });
  });

  it("migrates one scope while keeping an existing entry in the other", () => {
    const accounts = { primary: { entries: { old: { tag: "a" }, new: { tag: "b" } } as Entries } };
    const globalEntries: Entries = { old: { tag: "global" } };

    expect(migrate({ accounts, accountId: "primary", globalEntries })).toEqual({
      migrated: true,
      skippedExisting: true,
      scopes: ["global"],
    });
    expect(accounts.primary.entries).toEqual({ old: { tag: "a" }, new: { tag: "b" } });
  });

  it("does nothing without a matching entry, an account id, or an id change", () => {
    const untouched = { migrated: false, skippedExisting: false, scopes: [] };
    const accounts = { primary: { entries: { old: { tag: "a" } } as Entries } };

    expect(migrate({})).toEqual(untouched);
    expect(migrate({ accounts, accountId: null })).toEqual(untouched);
    expect(migrate({ globalEntries: { old: { tag: "g" } }, newId: "old" })).toEqual(untouched);
    expect(accounts.primary.entries).toEqual({ old: { tag: "a" } });
  });
});
