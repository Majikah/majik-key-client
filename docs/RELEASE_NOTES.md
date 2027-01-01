# Release Notes

## 1.6.1

### Fixed

- Emit explicit `.js` relative specifiers throughout the published ESM module graph, including directory-barrel imports, so strict native Node ESM resolution can load the package root.
- Add a native Node ESM smoke test for the built package entry point and run it in the Node.js 22/24 CI matrix.

### Verification

CI results for type-check, tests, build, and native Node ESM import are the authoritative release checks. Do not treat this release note as a claim that those checks have passed.

## 1.6.0

### Added

- Added `MajikKeyClient.addAccountKeypair()` and
  `MajikKeyManager.addKeypair()` for standalone keypair imports using the
  account's original mnemonic and current vault passphrase.
- Added `composeAccountKeypair()` and manager-level composition, returning a
  disposable MJKC v1 bundle.
- Documented the distinction between generic MJKC keypair bundles and native
  RFC 10073 composite algorithms.
- Added Node.js 22 and 24 CI coverage.

### Changed

- Upgraded `@majikah/majik-key` to `^1.6.0`.
- Aligned the dependency lock graph with the core package's 1.6.0 Noble
  dependencies.
- Made account creation and imports reject duplicate IDs before replacing
  existing keystore records.
- Made account registration and removal use compensating rollback when
  subclass hooks or storage operations fail.
- Added durable snapshot restoration for key-registry and passphrase writes
  that fail after a partial adapter write.
- Replaced browser-only account-order timers with portable global timers.
- Reset now cancels pending order persistence and waits for a running save.

### Security and compatibility

- Preserved the existing `hasSigningCapability()` contract
  (Ed25519 + ML-DSA-87). Use `hasAccountKeys()` for custom algorithm sets.
- Kept the existing positional account API signatures and trailing key-options
  argument.
- Added regression coverage for duplicate import/create behavior, standalone
  keypair import lock-state preservation, native composite profile discovery,
  and MJKC bundle disposal.

### Verification

CI results for type-check, tests, and build are the authoritative release
checks. Do not treat this release note as a claim that those checks have
passed.
