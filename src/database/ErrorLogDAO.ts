import { ErrorLog } from '../types';
import { BaseDAO } from './BaseDAO';
import { SQLiteDatabase } from './Database';
import { v4 as uuidv4 } from 'uuid';

export class ErrorLogDAO extends BaseDAO {
  constructor(db: SQLiteDatabase) {
    super(db);
  }

  create(errorLog: Omit<ErrorLog, 'id' | 'createdAt'>): ErrorLog {
    const id = uuidv4();
    const now = new Date();
    
    const rawDb = this.db.getRawDb();
    rawDb.prepare(`
      INSERT INTO error_logs (
        id, import_batch_id, row_number, row_content, error_type, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      errorLog.importBatchId,
      errorLog.rowNumber,
      errorLog.rowContent,
      errorLog.errorType,
      errorLog.errorMessage,
      this.formatDate(now)
    );

    return {
      ...errorLog,
      id,
      createdAt: now,
    } as ErrorLog;
  }

  findById(id: string): ErrorLog | null {
    const rawDb = this.db.getRawDb();
    const row = rawDb.prepare(`
      SELECT * FROM error_logs WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.mapRowToErrorLog(row);
  }

  findByBatchId(importBatchId: string): ErrorLog[] {
    const rawDb = this.db.getRawDb();
    const rows = rawDb.prepare(`
      SELECT * FROM error_logs WHERE import_batch_id = ?
      ORDER BY row_number ASC
    `).all(importBatchId) as Record<string, unknown>[];
    return rows.map(row => this.mapRowToErrorLog(row));
  }

  countByBatchId(importBatchId: string): number {
    const rawDb = this.db.getRawDb();
    const result = rawDb.prepare(`
      SELECT COUNT(*) as count FROM error_logs WHERE import_batch_id = ?
    `).get(importBatchId) as { count: number };
    return result.count;
  }

  private mapRowToErrorLog(row: Record<string, unknown>): ErrorLog {
    return {
      id: row.id as string,
      importBatchId: row.import_batch_id as string,
      rowNumber: row.row_number as number,
      rowContent: row.row_content as string,
      errorType: row.error_type as 'parse_error' | 'validation_error' | 'database_error' | 'unknown',
      errorMessage: row.error_message as string,
      createdAt: this.parseDate(row.created_at as string) as Date,
    };
  }
}
