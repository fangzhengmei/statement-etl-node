import Database from 'better-sqlite3';
import { DatabaseConfig } from '../types';

export class SQLiteDatabase {
  private db: Database.Database;

  constructor(config: DatabaseConfig) {
    this.db = new Database(config.path, {
      readonly: config.readonly ?? false,
      fileMustExist: config.fileMustExist ?? false,
    });
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('synchronous = NORMAL');
  }

  initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        parent_id TEXT,
        color TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (parent_id) REFERENCES categories (id)
      );

      CREATE TABLE IF NOT EXISTS classification_rules (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL,
        category_name TEXT NOT NULL,
        rule_type TEXT NOT NULL,
        conditions TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (category_id) REFERENCES categories (id)
      );

      CREATE TABLE IF NOT EXISTS import_batches (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL,
        source_file TEXT NOT NULL,
        file_hash TEXT NOT NULL UNIQUE,
        total_rows INTEGER NOT NULL DEFAULT 0,
        success_rows INTEGER NOT NULL DEFAULT 0,
        error_rows INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        started_at DATETIME NOT NULL,
        completed_at DATETIME,
        error_message TEXT,
        UNIQUE (file_hash)
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        unique_key TEXT NOT NULL,
        transaction_date DATETIME NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'CNY',
        description TEXT NOT NULL,
        merchant TEXT,
        category_id TEXT,
        category_name TEXT,
        source_type TEXT NOT NULL,
        source_file TEXT NOT NULL,
        import_batch_id TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (category_id) REFERENCES categories (id),
        FOREIGN KEY (import_batch_id) REFERENCES import_batches (id),
        UNIQUE (unique_key, import_batch_id)
      );

      CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions (transaction_date);
      CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions (category_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_batch ON transactions (import_batch_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_unique_key ON transactions (unique_key);
      CREATE INDEX IF NOT EXISTS idx_import_batches_hash ON import_batches (file_hash);
      CREATE INDEX IF NOT EXISTS idx_classification_rules_active ON classification_rules (is_active);
      CREATE INDEX IF NOT EXISTS idx_classification_rules_priority ON classification_rules (priority DESC);

      CREATE TABLE IF NOT EXISTS error_logs (
        id TEXT PRIMARY KEY,
        import_batch_id TEXT NOT NULL,
        row_number INTEGER NOT NULL,
        row_content TEXT NOT NULL,
        error_type TEXT NOT NULL,
        error_message TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (import_batch_id) REFERENCES import_batches (id)
      );

      CREATE INDEX IF NOT EXISTS idx_error_logs_batch ON error_logs (import_batch_id);
    `);
  }

  getRawDb(): Database.Database {
    return this.db;
  }

  close(): void {
    this.db.close();
  }

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }
}
