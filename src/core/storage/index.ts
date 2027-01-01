export * from "./sql-schema.js";

export * from "./sql-db-manager.js";
export {
  type SQLiteTransport,
  WorkerSQLiteTransport,
} from "./sqlite-transport.js";
export * from "./storage-adapter.js";
export * from "./idb-adapter.js";

export * from "./keystore/adapter-idb.js";
export * from "./keystore/adapter-sql.js";
export * from "./keystore/adapter-memory.js";
export type * from "./keystore/_types.js";

export * from "./client-state/adapter-idb.js";
export * from "./client-state/adapter-sql.js";
export * from "./client-state/adapter-memory.js";
export type * from "./client-state/_types.js";

export type {
  MnemonicJSON,
  MajikKeyAddress,
  MajikKeyJSON,
  MajikKeyMetadata,
  MajikKeyIdentity,
  MajikKeyFingerprint,
  MajikKeyConstructorOptions,
  MajikKeyDangerousJSON,
  MajikKeySolanaNamespace,
  MajikKeyBitcoinNamespace,
  MajikKeyWeb3Namespace,
  BitcoinDerivationOptions,
  BitcoinKeypairMaterial,
  SerializedIdentity,
  SolanaKeypairMaterial,
} from "@majikah/majik-key";
