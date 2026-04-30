import { Transaction } from '../types';
import { BaseDAO } from './BaseDAO';
import { SQLiteDatabase } from './Database';
import { v4 as uuidv4 } from 'uuid';

export class TransactionDAO extends BaseDAO {
  constructor(db: SQLiteDatabase) {
    super(db);
  }

  create(transaction: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>): Transaction {
    const id = uuidv4();
    const now = new Date();
    
    const rawDb = this.db.getRawDb();
    rawDb.prepare(`
      INSERT INTO transactions (
        id, unique_key, transaction_date, amount, currency, description, merchant,
        category_id, category_name, source_type, source_file, import_batch_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      transaction.uniqueKey,
      this.formatDate(transaction.transactionDate),
      transaction.amount,
      transaction.currency,
      transaction.description,
      transaction.merchant,
      transaction.categoryId,
      transaction.categoryName,
      transaction.sourceType,
      transaction.sourceFile,
      transaction.importBatchId,
      this.formatDate(now),
      this.formatDate(now)
    );

    return {
      ...transaction,
      id,
      createdAt: now,
      updatedAt: now,
    } as Transaction;
  }

  findById(id: string): Transaction | null {
    const rawDb = this.db.getRawDb();
    const row = rawDb.prepare(`
      SELECT * FROM transactions WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.mapRowToTransaction(row);
  }

  findByUniqueKey(uniqueKey: string, importBatchId?: string): Transaction[] {
    const rawDb = this.db.getRawDb();
    let query = 'SELECT * FROM transactions WHERE unique_key = ?';
    const params: unknown[] = [uniqueKey];

    if (importBatchId) {
      query += ' AND import_batch_id = ?';
      params.push(importBatchId);
    }

    const rows = rawDb.prepare(query).all(...params) as Record<string, unknown>[];
    return rows.map(row => this.mapRowToTransaction(row));
  }

  existsByUniqueKeyAndBatch(uniqueKey: string, importBatchId: string): boolean {
    const rawDb = this.db.getRawDb();
    const result = rawDb.prepare(`
      SELECT COUNT(*) as count FROM transactions 
      WHERE unique_key = ? AND import_batch_id = ?
    `).get(uniqueKey, importBatchId) as { count: number };
    return result.count > 0;
  }

  findByBatchId(importBatchId: string): Transaction[] {
    const rawDb = this.db.getRawDb();
    const rows = rawDb.prepare(`
      SELECT * FROM transactions WHERE import_batch_id = ?
      ORDER BY transaction_date ASC
    `).all(importBatchId) as Record<string, unknown>[];
    return rows.map(row => this.mapRowToTransaction(row));
  }

  update(transaction: Transaction): Transaction {
    const now = new Date();
    const rawDb = this.db.getRawDb();
    
    rawDb.prepare(`
      UPDATE transactions SET
        unique_key = ?,
        transaction_date = ?,
        amount = ?,
        currency = ?,
        description = ?,
        merchant = ?,
        category_id = ?,
        category_name = ?,
        source_type = ?,
        source_file = ?,
        import_batch_id = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      transaction.uniqueKey,
      this.formatDate(transaction.transactionDate),
      transaction.amount,
      transaction.currency,
      transaction.description,
      transaction.merchant,
      transaction.categoryId,
      transaction.categoryName,
      transaction.sourceType,
      transaction.sourceFile,
      transaction.importBatchId,
      this.formatDate(now),
      transaction.id
    );

    return {
      ...transaction,
      updatedAt: now,
    };
  }

  private mapRowToTransaction(row: Record<string, unknown>): Transaction {
    return {
      id: row.id as string,
      uniqueKey: row.unique_key as string,
      transactionDate: this.parseDate(row.transaction_date as string) as Date,
      amount: row.amount as number,
      currency: row.currency as string,
      description: row.description as string,
      merchant: row.merchant as string | undefined,
      categoryId: row.category_id as string | undefined,
      categoryName: row.category_name as string | undefined,
      sourceType: row.source_type as string,
      sourceFile: row.source_file as string,
      importBatchId: row.import_batch_id as string,
      createdAt: this.parseDate(row.created_at as string) as Date,
      updatedAt: this.parseDate(row.updated_at as string) as Date,
    };
  }
}
