# Security Policy

Majik Key Client orchestrates account lifecycle, key registry operations,
application-specific registration hooks, and persistence adapters around
`@majikah/majik-key`. This policy covers vulnerabilities in this client
package and its integration boundaries. Cryptographic implementation findings
belong in the upstream Majik Key security process.

## Reporting a vulnerability

Please do not disclose security vulnerabilities in public issues or pull
requests.

Report privately through
[GitHub Security Advisories](https://github.com/Majikah/majik-key-client/security)
or email [business@majikah.solutions](mailto:business@majikah.solutions)
with `SECURITY` in the subject line.

Include the affected package version, runtime and adapter, a concise impact
description, and reproducible steps or a minimal proof of concept. Do not
include real mnemonics, passphrases, private keys, or customer data in a
report.

Reports are reviewed on a best-effort basis. The project does not promise a
contractual response or remediation timeline. Coordinated disclosure is
preferred; reporter credit is optional.

## Supported versions

Until a formal long-term-support policy is published, security fixes target
the latest published version of this package. Upgrade to the latest release
before reporting an issue that may already have been addressed.

## Scope

In scope:

- Account creation, import, replacement, removal, hydration, ordering, and
  reset behavior implemented by this package.
- Incorrect duplicate handling, inconsistent state between a keystore and
  client contact directory, or failure to recover safely from adapter errors.
- Exposure of mnemonics, passphrases, or private-key material through this
  package's APIs, errors, events, logs, or persistence orchestration.
- Unsafe assumptions about account lock state, standalone keypair imports,
  MJKC bundle ownership, or caller-visible key registry metadata.

Report cryptographic algorithm, key derivation, KDF, authenticated-encryption,
key validation, and Majik Key serialization vulnerabilities to
[Majik Key Security](https://github.com/Majikah/majik-key/security). If an
issue crosses both packages, report it to both projects and explain the
cross-package impact.

Upstream dependency issues should also be reported to their respective
maintainers. Security findings that require a fully compromised runtime,
malicious browser extension with equivalent page privileges, or compromised
host operating system are outside this package's normal threat boundary,
although responsible reports are still welcome.

## Handling key material

- `MajikKeyJSON` and binary `.mjkkey` account containers store private-key
  material encrypted at rest. They are still sensitive account-recovery
  artifacts and must be protected from unauthorized access.
- `getAccountKeypair()` returns an account-backed handle. Its public metadata
  can be read while locked; accessing its private bytes requires an unlocked
  account. Do not log, serialize, cache, or retain those private bytes longer
  than necessary.
- `MajikKeypair.toJSON()`, `toJSONBase64()`, and `toCBOR()` export
  standalone private-key material in plaintext. These are not encrypted
  backups. Protect them in memory, storage, and transit as you would raw
  private keys.
- `composeAccountKeypair()` returns a disposable MJKC v1 bundle. Its
  `private` encoding and `getComponent()` private-key values contain
  plaintext secrets. Call `destroy()` or `dispose()` promptly, and wipe any
  detached private buffers your application obtains or creates.
- A mnemonic and vault passphrase serve separate purposes when importing a
  standalone keypair: the mnemonic establishes deterministic provenance and
  the passphrase authorizes modifying the encrypted account. Do not send either
  value to a remote service merely to enable an algorithm.
- Locking an account is best-effort exposure reduction. JavaScript runtimes
  cannot guarantee forensic erasure of every historical copy of a byte array,
  typed array, or string.

## Storage adapters and application hooks

Applications supply or configure persistence adapters and subclass hooks.
Those components are part of the effective security boundary:

- Restrict access to persistent adapter storage and encrypt any application
  data the adapter stores outside the encrypted Majik Key account JSON.
- A custom adapter should implement writes and removals with well-defined
  failure behavior. The client attempts compensating rollback when a write,
  removal, or registration hook fails, but it cannot promise atomicity across
  an arbitrary remote store and an application-owned directory.
- Do not make event handlers, logs, analytics, or error-reporting services
  capture mnemonic phrases, passphrases, standalone private-key exports, or
  MJKC private bundles.
- Do not infer authenticated algorithm negotiation, downgrade resistance,
  transcript binding, or a reviewed hybrid combiner from the presence of
  multiple algorithms in an account or generic MJKC bundle. Those properties
  must be defined and enforced by the consuming protocol.

## Security review limitations

This package provides orchestration and storage coordination, not a formal
security certification. A version number, algorithm inventory, successful
build, or passing automated tests is not evidence of an independent security
audit. Review the source, dependency versions, adapter implementation, and
application threat model before relying on it in a high-assurance deployment.

Thank you for helping keep Majik Key Client and the Majikah ecosystem safe.
