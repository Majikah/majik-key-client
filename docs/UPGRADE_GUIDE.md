# Upgrade Guide

## Upgrading to 1.6.0

Majik Key Client 1.6.0 aligns the client package with
`@majikah/majik-key ^1.6.0`. It adds a client-level standalone keypair import
flow, MJKC v1 keypair composition, and stricter account lifecycle and
persistence behavior.

Install the compatible packages:

```sh
npm install @majikah/majik-key-client@^1.6.0 @majikah/majik-key@^1.6.0
```

The package requires Node.js 22.12.0 or newer. CI tests Node.js 22 and 24.

## Backwards compatibility

Existing positional account APIs remain available. Key-creation options remain
a trailing argument after the mnemonic language:

```ts
const account = await client.createAccount(
  mnemonic,
  passphrase,
  "Signing account",
  undefined,
  "en",
  { keys: [KeyId.ML_DSA_65] },
);
```

Mnemonic-backup imports are now create-only: an account ID collision is
rejected before an existing stored account can be overwritten. Applications
that intentionally replace an account should continue to use
`replaceAccountFromMnemonicBackup()`.

## Import a standalone keypair

`addAccountKeypair(accountId, input, mnemonic, passphrase)` delegates
keypair validation and provenance checks to Majik Key 1.6.0. The imported pair
must be deterministically derived from the destination account's original
mnemonic, and the supplied passphrase must authorize a change to that account's
vault.

```ts
const pair = await client.getAccountKeypair(accountId, KeyId.ML_DSA_65);
const standalone = pair.toJSON();

try {
  await client.addAccountKeypair(
    accountId,
    standalone,
    mnemonic,
    passphrase,
  );
} finally {
  standalone.private.fill(0);
}
```

Standalone JSON, Base64 JSON, and CBOR keypair exports contain unencrypted
private material. Protect them as secrets and wipe their private byte buffers
when they are no longer needed. The account's previous locked/unlocked state
is preserved by the underlying Majik Key operation.

## Compose an MJKC v1 bundle

`composeAccountKeypair(accountId, keyIds)` packages selected, stored,
non-wallet keypairs into a versioned, ordered MJKC v1 container. The account
must be unlocked.

```ts
const bundle = await client.composeAccountKeypair(accountId, [
  KeyId.ED25519,
  KeyId.ML_DSA_87,
]);

try {
  const publicBytes = bundle.public;
  // Consume the public bundle according to your application protocol.
} finally {
  bundle.destroy();
}
```

MJKC is a container for independent keypairs. It does not combine their
cryptographic operations and is not a standardized RFC 10073 composite
algorithm. When a protocol requires an RFC 10073 native composite profile,
select the relevant `KeyId.COMPOSITE_*` algorithm from
`getSupportedKeyIds()` and use that profile directly. Do not substitute an
MJKC container for a native composite key.

## Inspect capabilities

Use `getSupportedKeyIds()` to discover algorithms supported by the installed
Majik Key version. Use `listAccountKeys()`, `hasAccountKey()`, and
`hasAccountKeys()` to inspect per-account availability.

`hasSigningCapability()` intentionally preserves its legacy meaning: the
default Ed25519 + ML-DSA-87 pair is present. For another profile, test the
specific required identifiers with `hasAccountKeys(accountId, keyIds)`.

## Persistence and runtime behavior

Account creation, mnemonic import, and MJKKEY import reject duplicate account
IDs rather than silently replacing an existing record. Account-registration
failures trigger compensating rollback. Passphrase/key-registry writes restore
the prior encrypted snapshot when the adapter reports a failure after a
partial write.

Account-order debouncing uses standard global timers and no longer requires a
browser `window` object. Reset cancels a pending order-save timer and waits
for an in-flight save before clearing state.

Custom adapters and subclass hooks should still be reviewed for their own
atomicity, durability, and failure behavior. The client cannot guarantee a
distributed transaction across arbitrary application-owned stores.
