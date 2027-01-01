import { beforeEach, describe, expect, it } from "vitest";
import { KeyId, MajikKey } from "@majikah/majik-key";
import { InMemoryKeystoreAdapter } from "../src/core/storage/keystore/adapter-memory";

import {
  MajikKeyClient,
  MajikKeyClientContact,
  MajikKeyClientError,
} from "../src/majik-key-client";

// ─── Mock Concrete Client Implementation ──────────────────────────────────────

interface TestContact extends MajikKeyClientContact {
  email?: string;
}

class TestKeyClient extends MajikKeyClient<TestContact> {
  public synchronizedAccounts: string[] = [];
  public removedAccounts: string[] = [];
  public resetTriggered = false;
  public failNextRegistration = false;

  protected _buildOwnAccountContact(
    key: MajikKey,
    meta?: Partial<unknown>,
  ): TestContact {
    return {
      id: key.id,
      meta: { label: key.label, ...meta },
    };
  }

  protected _onAccountRegistered(contact: TestContact): void {
    if (this.failNextRegistration) {
      this.failNextRegistration = false;
      throw new Error("Injected account registration failure");
    }
    this.synchronizedAccounts.push(contact.id);
  }

  protected _onAccountRemoved(id: string): void {
    this.removedAccounts.push(id);
  }

  protected async _onResetKeyData(): Promise<void> {
    this.resetTriggered = true;
  }
}

class FailAfterWriteKeystoreAdapter extends InMemoryKeystoreAdapter {
  public failNextSaveAfterWrite = false;

  override async save(
    account: Parameters<InMemoryKeystoreAdapter["save"]>[0],
  ): Promise<void> {
    await super.save(account);
    if (this.failNextSaveAfterWrite) {
      this.failNextSaveAfterWrite = false;
      throw new Error("Injected persistence failure after write");
    }
  }
}

class FailAfterRemoveKeystoreAdapter extends InMemoryKeystoreAdapter {
  public failNextRemoveAfterDelete = false;

  override async remove(id: string): Promise<boolean> {
    const removed = await super.remove(id);
    if (this.failNextRemoveAfterDelete) {
      this.failNextRemoveAfterDelete = false;
      throw new Error("Injected removal failure after delete");
    }
    return removed;
  }
}

// ─── Test Suite ───────────────────────────────────────────────────────────────

describe("MajikKeyClient — abstract root client integration suite", () => {
  let client: TestKeyClient;

  beforeEach(async () => {
    client = new TestKeyClient({});
    await client.hydrate();
  });

  describe("Initialization, hydration & events", () => {
    it("creates and hydrates with default in-memory adapters", () => {
      expect(client.keyManager).toBeDefined();
      expect(client.stateManager).toBeDefined();
    });

    it("registers and triggers domain events through the internal event system", async () => {
      const seen: Array<{ event: string; payload: unknown }> = [];

      client.on("new-account", (contact) =>
        seen.push({ event: "new-account", payload: contact }),
      );
      client.on("active-account-change", (active, prev) =>
        seen.push({
          event: "active-account-change",
          payload: { active, prev },
        }),
      );
      client.on("removed-account", (id) =>
        seen.push({ event: "removed-account", payload: id }),
      );

      const mnemonic = await client.generateMnemonic(128, "en");
      const created = await client.createAccount(
        mnemonic,
        "passphrase",
        "Event Test",
      );

      expect(seen.map((entry) => entry.event)).toEqual(
        expect.arrayContaining(["new-account", "active-account-change"]),
      );

      await client.removeOwnAccount(created.id);
      expect(seen.map((entry) => entry.event)).toContain("removed-account");
    });

    it("supports off(event, callback) and off(event) listener removal", async () => {
      let callbackCount = 0;
      const callback = () => {
        callbackCount += 1;
      };

      client.on("new-account", callback);

      const mnemonic1 = await client.generateMnemonic(128);
      await client.createAccount(mnemonic1, "pass", "A");
      expect(callbackCount).toBe(1);

      client.off("new-account", callback);
      const mnemonic2 = await client.generateMnemonic(128);
      await client.createAccount(mnemonic2, "pass", "B");
      expect(callbackCount).toBe(1); // Should not increment

      client.on("new-account", callback);
      client.off("new-account"); // Clears all
      const mnemonic3 = await client.generateMnemonic(128);
      await client.createAccount(mnemonic3, "pass", "C");
      expect(callbackCount).toBe(1); // Still should not increment
    });
  });

  describe("Account and identity management lifecycle", () => {
    it("generates a mnemonic", async () => {
      const mnemonic = await client.generateMnemonic(128, "en");
      expect(typeof mnemonic).toBe("string");
      expect(mnemonic.trim().split(/\s+/)).toHaveLength(12);
    });

    it("creates an account, synchronizes subclasses, locks, verifies, and unlocks", async () => {
      const mnemonic = await client.generateMnemonic(128, "en");
      const passphrase = "secure-passphrase";

      const created = await client.createAccount(
        mnemonic,
        passphrase,
        "Main Account",
      );

      expect(created.id).toBeTruthy();
      expect(created.fingerprint).toBeTruthy();
      expect(created.backup).toBeTruthy();

      // Verify subclass hooks
      expect(client.synchronizedAccounts).toContain(created.id);

      const ownContact = client.getOwnAccountById(created.id);
      expect(ownContact?.meta?.label).toBe("Main Account");

      client.lockAccount(created.id);
      expect(await client.verifyPassphrase(created.id, passphrase)).toBe(true);

      await client.unlockAccount(created.id, passphrase);
      expect(client.getActiveAccountKey()?.isLocked).toBe(false);
    });

    it("restores durable account data when an adapter deletes and then rejects removal", async () => {
      const adapter = new FailAfterRemoveKeystoreAdapter();
      const persistentClient = new TestKeyClient({ adapters: { keys: adapter } });
      await persistentClient.hydrate();

      const mnemonic = await persistentClient.generateMnemonic(128);
      const created = await persistentClient.createAccount(
        mnemonic,
        "partial-remove-pass",
        "Partial Remove Account",
      );

      adapter.failNextRemoveAfterDelete = true;
      await expect(
        persistentClient.removeOwnAccount(created.id),
      ).rejects.toThrow("Injected removal failure after delete");

      expect(persistentClient.getOwnAccountById(created.id)).toBeDefined();
      expect(await adapter.exists(created.id)).toBe(true);
      expect((await adapter.getById(created.id))?.label).toBe("Partial Remove Account");
      expect((await persistentClient.keyManager.load(created.id))?.label)
        .toBe("Partial Remove Account");
    });

    it("rolls back a newly stored key when subclass registration fails", async () => {
      const adapter = new InMemoryKeystoreAdapter();
      const failingClient = new TestKeyClient({ adapters: { keys: adapter } });
      await failingClient.hydrate();

      failingClient.failNextRegistration = true;
      const mnemonic = await failingClient.generateMnemonic(128);

      await expect(
        failingClient.createAccount(
          mnemonic,
          "registration-pass",
          "Registration Failure",
        ),
      ).rejects.toThrow("Injected account registration failure");

      expect(await adapter.count()).toBe(0);
      expect(failingClient.listOwnAccounts()).toHaveLength(0);
    });

    it("imports a mnemonic backup and registers it as an own account", async () => {
      const sourceClient = new TestKeyClient({});
      const mnemonic = await sourceClient.generateMnemonic(128, "en");
      const passphrase = "import-passphrase";

      const created = await sourceClient.createAccount(
        mnemonic,
        passphrase,
        "Source",
      );

      const backup = await sourceClient.exportAccountMnemonicBackup(
        created.id,
        mnemonic,
      );

      const imported = await client.importAccountFromMnemonicBackup(
        backup,
        mnemonic,
        passphrase,
        "Imported",
      );

      expect(imported.id).toBe(created.id);
      expect(imported.fingerprint).toBe(created.fingerprint);
      expect(client.getOwnAccountById(imported.id)?.meta?.label).toBe(
        "Imported",
      );
    });

    it("rejects duplicate imported account IDs", async () => {
      const mnemonic = await client.generateMnemonic(128, "en");
      const passphrase = "duplicate-pass";

      const created = await client.createAccount(
        mnemonic,
        passphrase,
        "Original",
      );
      const backup = await client.exportAccountMnemonicBackup(
        created.id,
        mnemonic,
      );

      await expect(
        client.importAccountFromMnemonicBackup(
          backup,
          mnemonic,
          passphrase,
          "Duplicate",
        ),
      ).rejects.toThrow(/already exists/i);

      // Duplicate import must not replace the existing encrypted record.
      expect((await client.keyManager.load(created.id))?.label).toBe("Original");
    });

    it("rejects duplicate account creation without replacing the existing record", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(mnemonic, "same-pass", "Original");

      await expect(
        client.createAccount(mnemonic, "same-pass", "Replacement"),
      ).rejects.toThrow();

      expect((await client.keyManager.load(created.id))?.label).toBe("Original");
      expect(client.getOwnAccountById(created.id)?.meta?.label).toBe("Original");
    });

    it("replaces an account from a mnemonic backup", async () => {
      const mnemonic = await client.generateMnemonic(128, "en");
      const passphrase = "replace-pass";

      const initial = await client.createAccount(
        mnemonic,
        passphrase,
        "Initial",
      );
      const backup = await client.exportAccountMnemonicBackup(
        initial.id,
        mnemonic,
      );

      const newMnemonic = await client.generateMnemonic(128, "en");
      const newInitial = await client.createAccount(
        newMnemonic,
        passphrase,
        "New Initial",
      );
      await client.setActiveAccount(newInitial.id, true);

      // Clean up the initial account to properly simulate restoring an external backup
      await client.removeOwnAccount(initial.id);

      const replaced = await client.replaceAccountFromMnemonicBackup(
        backup,
        mnemonic,
        passphrase,
        "Replaced Label",
      );

      expect(replaced.id).toBe(initial.id);
      expect(client.getOwnAccountById(initial.id)?.meta?.label).toBe(
        "Replaced Label",
      );
      expect(client.getActiveAccount()?.id).toBe(initial.id);
      expect(client.removedAccounts).toContain(newInitial.id);
    });

    it("updates own-account metadata label in cache and keys", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(mnemonic, "pass", "Old Label");

      await client.updateAccountLabel(created.id, "New Label");

      expect(client.getOwnAccountById(created.id)?.meta?.label).toBe(
        "New Label",
      );
      expect(client.getActiveAccountKey()?.label).toBe("New Label");
    });
  });

  describe("Active account & Passphrase operations", () => {
    it("manages active account state and verifies signing capability", async () => {
      const mnemonicA = await client.generateMnemonic(128);
      const accA = await client.createAccount(mnemonicA, "pass", "A");

      const mnemonicB = await client.generateMnemonic(128);
      const accB = await client.createAccount(mnemonicB, "pass", "B");

      expect(client.isAccountActive(accB.id)).toBe(false);

      const activated = await client.setActiveAccount(accB.id, true);

      expect(activated).toBe(true);
      expect(client.isAccountActive(accB.id)).toBe(true);
      expect(client.getActiveAccount()?.id).toBe(accB.id);

      const list = client.listOwnAccounts();
      expect(list[0].id).toBe(accB.id);
      expect(list[1].id).toBe(accA.id);

      expect(client.hasSigningCapability(accB.id)).toBe(true);
    });

    it("updates passphrase on a loaded account", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(
        mnemonic,
        "old-pass",
        "Target",
      );

      await client.updatePassphrase(created.id, "old-pass", "new-pass");

      expect(await client.verifyPassphrase(created.id, "new-pass")).toBe(true);
      expect(await client.verifyPassphrase(created.id, "old-pass")).toBe(false);
    });

    it("updates a locked hydrated account without leaving it unlocked", async () => {
      const adapter = new InMemoryKeystoreAdapter();
      const firstClient = new TestKeyClient({ adapters: { keys: adapter } });
      await firstClient.hydrate();

      const mnemonic = await firstClient.generateMnemonic(128);
      const created = await firstClient.createAccount(
        mnemonic,
        "persisted-old-pass",
        "Persisted Account",
      );
      firstClient.lockAccount(created.id);

      const restartedClient = new TestKeyClient({
        adapters: { keys: adapter },
      });
      await restartedClient.hydrate();
      expect(restartedClient.getActiveAccountKey()?.isLocked).toBe(true);

      await restartedClient.updatePassphrase(
        created.id,
        "persisted-old-pass",
        "persisted-new-pass",
      );

      expect(await restartedClient.verifyPassphrase(
        created.id,
        "persisted-new-pass",
      )).toBe(true);
      expect(await restartedClient.verifyPassphrase(
        created.id,
        "persisted-old-pass",
      )).toBe(false);
      expect(restartedClient.getActiveAccountKey()?.isLocked).toBe(true);
    });

    it("replaces passphrase using mnemonic recovery", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(
        mnemonic,
        "old-pass",
        "Target",
      );

      const backup = await client.exportAccountMnemonicBackup(
        created.id,
        mnemonic,
      );

      const recoveredKey = await client.replacePassphrase(
        backup,
        mnemonic,
        "recovered-pass",
        created.id,
      );

      expect(recoveredKey.id).toBe(created.id);
      expect(await client.verifyPassphrase(created.id, "recovered-pass")).toBe(
        true,
      );
    });
  });

  describe("Crypto-agile key registry and MJKKEY", () => {
    it("creates accounts with optional algorithms and exposes registry metadata", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(
        mnemonic,
        "registry-pass",
        "Registry Account",
        undefined,
        "en",
        { keys: [KeyId.ML_DSA_65] },
      );

      const inventory = await client.listAccountKeys(created.id);
      expect(inventory.map((entry) => entry.id)).toContain(KeyId.ML_DSA_65);
      expect(await client.hasAccountKey(created.id, KeyId.ML_DSA_65)).toBe(true);
      expect(
        await client.hasAccountKeys(created.id, [
          KeyId.ED25519,
          KeyId.ML_DSA_87,
          KeyId.ML_DSA_65,
        ]),
      ).toBe(true);
      expect(client.getSupportedKeyIds()).toContain(KeyId.ML_DSA_65);

      const keypair = await client.getAccountKeypair(
        created.id,
        KeyId.ML_DSA_65,
      );
      expect(keypair.id).toBe(KeyId.ML_DSA_65);
      expect(keypair.isUnlocked).toBe(true);
      expect(keypair.public.byteLength).toBeGreaterThan(0);
    });

    it("exposes all native RFC 10073 composite profiles supported by Majik Key 1.6.0", () => {
      const supported = client.getSupportedKeyIds();

      expect(supported).toContain(KeyId.COMPOSITE_ML_DSA_44_ED25519);
      expect(supported).toContain(KeyId.COMPOSITE_ML_DSA_65_ED25519);
      expect(supported).toContain(KeyId.COMPOSITE_ML_DSA_65_ECDSA_P256);
    });

    it("adds optional algorithms to an existing account", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(
        mnemonic,
        "add-key-pass",
        "Add Key Account",
      );

      client.lockAccount(created.id);
      const added = await client.addAccountKeys(
        created.id,
        [KeyId.ML_DSA_65],
        mnemonic,
        "add-key-pass",
      );

      expect(added).toContain(KeyId.ML_DSA_65);
      expect(await client.hasAccountKey(created.id, KeyId.ML_DSA_65)).toBe(true);
      expect(client.getActiveAccountKey()?.isLocked).toBe(true);
    });

    it("restores the durable key snapshot after an adapter partially writes a key-registry update", async () => {
      const adapter = new FailAfterWriteKeystoreAdapter();
      const persistentClient = new TestKeyClient({ adapters: { keys: adapter } });
      await persistentClient.hydrate();

      const mnemonic = await persistentClient.generateMnemonic(128);
      const created = await persistentClient.createAccount(
        mnemonic,
        "partial-write-pass",
        "Partial Write Account",
      );

      adapter.failNextSaveAfterWrite = true;
      await expect(
        persistentClient.addAccountKeys(
          created.id,
          [KeyId.ML_DSA_65],
          mnemonic,
          "partial-write-pass",
        ),
      ).rejects.toThrow("Injected persistence failure after write");

      expect(await persistentClient.hasAccountKey(created.id, KeyId.ML_DSA_65))
        .toBe(false);
      expect(persistentClient.getActiveAccountKey()?.isLocked).toBe(false);

      const rehydratedClient = new TestKeyClient({ adapters: { keys: adapter } });
      await rehydratedClient.hydrate();
      expect(await rehydratedClient.hasAccountKey(created.id, KeyId.ML_DSA_65))
        .toBe(false);
    });

    it("imports a standalone keypair after verifying mnemonic provenance and preserves lock state", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const target = await client.createAccount(
        mnemonic,
        "target-pass",
        "Standalone Import Target",
      );

      const sourceClient = new TestKeyClient({});
      await sourceClient.hydrate();
      const source = await sourceClient.createAccount(
        mnemonic,
        "source-pass",
        "Standalone Import Source",
        undefined,
        "en",
        { keys: [KeyId.ML_DSA_65] },
      );
      const standalone = (await sourceClient.getAccountKeypair(
        source.id,
        KeyId.ML_DSA_65,
      )).toJSON();

      client.lockAccount(target.id);
      const added = await client.addAccountKeypair(
        target.id,
        standalone,
        mnemonic,
        "target-pass",
      );

      expect(added).toBe(KeyId.ML_DSA_65);
      expect(await client.hasAccountKey(target.id, KeyId.ML_DSA_65)).toBe(true);
      expect(client.getActiveAccountKey()?.isLocked).toBe(true);

      // The detached test export contains plaintext private bytes.
      standalone.private.fill(0);
    });

    it("composes ordered stored keypairs into a disposable MJKC bundle", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(
        mnemonic,
        "compose-pass",
        "Composition Account",
      );

      const bundle = await client.composeAccountKeypair(created.id, [
        KeyId.ML_DSA_87,
        KeyId.ED25519,
        KeyId.ML_DSA_87,
      ]);

      expect(bundle.algorithms).toEqual([KeyId.ML_DSA_87, KeyId.ED25519]);
      expect(bundle.purpose).toBe("signature");
      const privateBundle = bundle.private;
      expect(privateBundle.byteLength).toBeGreaterThan(0);
      privateBundle.fill(0);
      bundle.dispose();
      expect(() => bundle.public).toThrow();
    });

    it("round-trips a locked MJKKEY account", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(
        mnemonic,
        "mjkkey-pass",
        "MJKKEY Account",
        undefined,
        "en",
        { keys: [KeyId.ML_DSA_65] },
      );

      const bytes = await client.exportAccountMJKKEY(created.id);
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(client.getActiveAccountKey()?.isLocked).toBe(true);

      const importedClient = new TestKeyClient({
        adapters: { keys: new InMemoryKeystoreAdapter() },
      });
      await importedClient.hydrate();
      const imported = await importedClient.importAccountMJKKEY(bytes);

      expect(imported.id).toBe(created.id);
      expect(imported.fingerprint).toBe(created.fingerprint);
      expect(importedClient.getActiveAccountKey()?.isLocked).toBe(true);
      expect(
        await importedClient.hasAccountKey(created.id, KeyId.ML_DSA_65),
      ).toBe(true);
      await expect(importedClient.importAccountMJKKEY(bytes)).rejects.toThrow();
      expect(importedClient.getActiveAccountKey()?.isLocked).toBe(true);
    });

    it("preserves optional stored algorithms during passphrase replacement", async () => {
      const mnemonic = await client.generateMnemonic(128);
      const created = await client.createAccount(
        mnemonic,
        "old-registry-pass",
        "Preserve Registry",
        undefined,
        "en",
        { keys: [KeyId.ML_DSA_65] },
      );
      const backup = await client.exportAccountMnemonicBackup(
        created.id,
        mnemonic,
      );

      await client.replacePassphrase(
        backup,
        mnemonic,
        "new-registry-pass",
        created.id,
      );

      expect(await client.verifyPassphrase(created.id, "new-registry-pass")).toBe(
        true,
      );
      expect(await client.hasAccountKey(created.id, KeyId.ML_DSA_65)).toBe(true);
    });
  });

  describe("Client reset & cleanup", () => {
    it("resets all data, triggers subclass cleanup, and emits null active account", async () => {
      const mnemonic = await client.generateMnemonic(128);
      await client.createAccount(mnemonic, "pass", "To Be Deleted");

      let nullEmitted = false;
      client.on("active-account-change", (active) => {
        if (active === null) nullEmitted = true;
      });

      await client.resetData();

      expect(client.resetTriggered).toBe(true);
      expect(client.listOwnAccounts()).toHaveLength(0);
      expect(client.getActiveAccount()).toBeNull();
      expect(nullEmitted).toBe(true);
    });
  });
});
