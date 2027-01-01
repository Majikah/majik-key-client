# Majik Key Client


[![Developed by Zelijah](https://img.shields.io/badge/Developed%20by-Zelijah-red?logo=github&logoColor=white&style=for-the-badge)](https://thezelijah.world) ![GitHub Sponsors](https://img.shields.io/github/sponsors/jedlsf?style=for-the-badge&label=Sponsors&link=https%3A%2F%2Fgithub.com%2Fsponsors%2Fjedlsf)

![npm](https://img.shields.io/npm/v/@majikah/majik-key-client) ![npm downloads](https://img.shields.io/npm/dm/@majikah/majik-key-client) [![Socket Badge](https://badge.socket.dev/npm/package/@majikah/majik-key-client)](https://badge.socket.dev/npm/package/@majikah/majik-key-client) ![TypeScript](https://img.shields.io/badge/TypeScript-Ready-blue) [![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

**Majik Key Client** is the foundational root class that powers all Majikah application clients. It acts as the central orchestration layer for `@majikah/majik-key`, handling everything from multi-account lifecycle management to client state persistence, so downstream apps (like Majik Signature or Majik Buwiz) get unified, battle-tested cryptographic management out of the box.

---

## Why Majik Key Client?
[![Zenodo](https://img.shields.io/badge/Technical%20Whitepaper-Zenodo-1682D4?style=for-the-badge&logo=zenodo&logoColor=white)](https://doi.org/10.5281/zenodo.23208491) [![Majikah](https://img.shields.io/badge/Read%20the%20Article-Majikah-EA7F05?style=for-the-badge)](https://majikah.solutions/articles/majik-key-whitepaper)

When building products on top of `Majik Key` (which turns a BIP-39 mnemonic into a hybrid post-quantum identity), applications consistently need the same infrastructure:
- **Account Management**: Creating, importing, updating, and removing cryptographic identities.
- **State Persistence**: Safely storing locked `MajikKey` instances in a keystore, tracking which account is active, and persisting user preferences.
- **Session Security**: Providing unified lock/unlock flows, passphrase verification, and lifecycle events.

Instead of duplicating this logic in every app, `@majikah/majik-key-client` provides it all in a single abstract class: `MajikKeyClient`. 

By extending this class, a child client gets robust, event-driven key management for free, leaving the child class responsible only for its specific domain logic (e.g., managing a contact directory or signing files).

---

## Features

- **Centralized Keystore Management**: Uses `MajikKeyManager` to seamlessly read and write `MajikKey` data to any storage adapter (in-memory by default, extensible to SQLite, IndexedDB, etc.).
- **Client State Synchronization**: Manages the ordering of loaded accounts and tracks the currently active identity via `MajikKeyClientStateManager`.
- **Event-Driven Architecture**: Exposes typed event hooks (`new-account`, `unlock`, `active-account-change`, `error`, etc.) making it easy to wire up reactive UIs.
- **Account Hydration & Recovery**: Built-in methods to hydrate keys from storage on boot, and robust flows to import or replace accounts from Mnemonic backups.
- **Agnostic Domain Logic**: Deliberately abstracts away the contact directory shape via hooks (`_buildOwnAccountContact`, `_onAccountRegistered`, `_onAccountRemoved`). Subclasses define what a "Contact" looks like in their ecosystem.

---

## Architecture Overview

```mermaid
flowchart TD
    A[12/24-word BIP-39 Seed Phrase] --> B[Majik Key]

    %% Signing branch
    B --> S[Signing]
    S --> S1[Ed25519]
    S --> S2[ML-DSA-87]

    %% Encryption branch
    B --> E[Encryption]
    E --> E1[ML-KEM-768]
    E --> E2[AES-256-GCM]

    %% Identity branch
    B --> I[Identity]
    I --> I1[BIP-39]
    I --> I2[X25519]

    %% Experimental Web3 branch
    B -.-> W[Web3 - Experimental]
    W -.-> W1[Bitcoin - BIP-32/84]
    W -.-> W2[Solana - Ed25519-derived]

    %% Products (fan-in)
    S1 --> P1[Majik Signature]
    S2 --> P1

    S1 --> P2[Majik Buwiz]
    S2 --> P2
    E1 --> P2
    E2 --> P2
    I1 --> P2
    I2 --> P2
    

    E1 --> P3[Majik Message]
    E2 --> P3

    I1 --> P4[Majik Universal ID]
    I2 --> P4

    P4 --> P5[Majik SLink]
```


## Ecosystem

- [Majik Signature Web App](https://signature.majikah.solutions)
- [Majik Signature on Microsoft Store](https://apps.microsoft.com/detail/9pl9g3xzvd1x)
- [Majik Signature Official Repository](https://github.com/Majikah/majik-signature)
- [Majikah Solutions](https://majikah.solutions)

---

## License

**License:** [Apache-2.0](LICENSE) — free for personal and commercial use.

## Author

Developed by **Josef Elijah Fabian (Zelijah)** | [Majikah Solutions OPC](https://majikah.solutions/about)


**Developer**: [Josef Elijah Fabian](https://github.com/jedlsf)

**GitHub**: [https://github.com/Majikah](https://github.com/Majikah)

**Project Repository**: [https://github.com/Majikah/majik-key-client](https://github.com/Majikah/majik-key-client)

**Technical Whitepaper**: [https://zenodo.org/records/23208491](https://zenodo.org/records/23208491)

---

## Contact

- **Business Email**: [business@majikah.solutions](mailto:business@majikah.solutions)
- **Official Website**: [https://www.thezelijah.world](https://www.thezelijah.world)
- **Majikah Ecosystem**: [https://majikah.solutions](https://majikah.solutions)

## Crypto-agile account and key registry

Majik Key Client exposes the key registry introduced by `@majikah/majik-key`.
Existing account methods remain available; optional algorithm selection is
provided as a trailing options argument so existing positional calls continue
to work.

```ts
import { KeyId } from "@majikah/majik-key";

const account = await client.createAccount(
  mnemonic,
  passphrase,
  "Signing account",
  undefined,
  "en",
  { keys: [KeyId.ML_DSA_65] },
);

const inventory = await client.listAccountKeys(account.id);
const canSignWithHybridBaseline = client.hasSigningCapability(account.id);

const added = await client.addAccountKeys(
  account.id,
  [KeyId.ML_DSA_44],
  mnemonic,
  passphrase,
);
```

Use `getSupportedKeyIds()` to discover algorithms this installed Majik Key
version can create. Use `listAccountKeys()`, `hasAccountKey()`, and
`hasAccountKeys()` to inspect a stored account. `getAccountKeypair()`
returns an account-backed handle: public metadata remains accessible while the
account is locked, while private-key access requires it to be unlocked.

### Standalone keypair import and ordered composition

A standalone keypair can be added only when it matches the account's original
mnemonic and the caller supplies the current vault passphrase. The core library
validates both proofs and preserves the account's lock state.

```ts
const source = await client.getAccountKeypair(accountId, KeyId.ML_DSA_65);

// Standalone JSON exports contain unencrypted private bytes.
// Protect this value in transit and storage, and wipe its private array.
const exported = source.toJSON();

const addedKeyId = await client.addAccountKeypair(
  accountId,
  exported,
  mnemonic,
  passphrase,
);
exported.private.fill(0);
```

To package existing stored keys in a stable input order, use the disposable
MJKC v1 container:

```ts
const bundle = await client.composeAccountKeypair(accountId, [
  KeyId.ED25519,
  KeyId.ML_DSA_87,
]);

try {
  const publicBundle = bundle.public;
  // Consume the public bundle as required by your application protocol.
  // Any private bundle bytes are plaintext and must be handled as secrets.
} finally {
  bundle.destroy();
}
```

MJKC is an ordered container of independent keypairs. It is not an RFC 10073
native composite algorithm, a signature combiner, or a key-agreement scheme.
Use a dedicated `KeyId.COMPOSITE_*` profile when the consuming protocol
specifically requires a standardized native composite algorithm. Available
profiles can be discovered through `getSupportedKeyIds()`.

### Portable MJKKEY accounts

The client can export and import the binary `.mjkkey` account container:

```ts
const artifact = await client.exportAccountMJKKEY(accountId);
const restored = await client.importAccountMJKKEY(artifact);
```

The export follows Majik Key's lock-before-serialization behavior. Imported
accounts remain locked and must be explicitly unlocked before private-key
operations. MJKKEY is intended for portable account transfer; the built-in
IndexedDB and SQLite adapters continue to persist the safe-at-rest
`MajikKeyJSON` representation.

### Recovery and optional algorithms

Account creation and mnemonic-backup import accept an optional
`{ keys: KeyId[] }` configuration after the existing mnemonic-language
argument. Mnemonic backups do not inherently retain the full optional-key
inventory, so request the algorithms to regenerate when restoring a backup.
Passphrase replacement automatically re-derives the account's additional
supported stored algorithms. MJKKEY is the preferred artifact when the goal is
to transfer the existing account registry as a whole.

For migration details, see the [Upgrade Guide](./docs/UPGRADE_GUIDE.md) and
[Release Notes](./docs/RELEASE_NOTES.md). For security-sensitive integrations,
the underlying [Majik Key crypto-agility contract](https://github.com/Majikah/majik-key/blob/main/CRYPTO_AGILITY.md).
