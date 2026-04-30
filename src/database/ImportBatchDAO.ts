import { ImportBatch } from '../types';
import { BaseDAO } from './BaseDAO';
import { SQLiteDatabase } from './Database';
import { v4 as uuidv4 } from 'uuid';

export class ImportBatchDAO extends BaseDAO {
  constructor(db: SQLiteDatabase) {
    super(db);
  }

  create(batch: Omit<ImportBatch, 'id' | 'startedAt'>): ImportBatch {
    const id = uuidv4();
    const now = new Date();
    
    const rawDb = this.db.getRawDb();
    rawDb.prepare(`
      INSERT INTO import_batches (
        id, source_type, source_file, file_hash, total_rows,
        success_rows, error_rows, status, started_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      batch.sourceType,
      batch.sourceFile,
      batch.fileHash,
      batch.totalRows ?? 0,
      batch.successRows ?? 0,
      batch.errorRows ?? 0,
      batch.status ?? 'pending',
      this.formatDate(now)
    );

    return {
      ...batch,
      id,
      startedAt: now,
    } as ImportBatch;
  }

  findById(id: string): ImportBatch | null {
    const rawDb = this.db.getRawDb();
    const row = rawDb.prepare(`
      SELECT * FROM import_batches WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.mapRowToImportBatch(row);
  }

  findByFileHash(fileHash: string): ImportBatch | null {
    const rawDb = this.db.getRawDb();
    const row = rawDb.prepare(`
      SELECT * FROM import_batches WHERE file_hash = ?
    `).get(fileHash) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.mapRowToImportBatch(row);
  }

  existsByFileHash(fileHash: string): boolean {
    const rawDb = this.db.getRawDb();
    const result = rawDb.prepare(`
      SELECT COUNT(*) as count FROM import_batches WHERE file_hash = ?
    `).get(fileHash) as { count: number };
    return result.count > 0;
  }

  update(batch: ImportBatch): ImportBatch {
    const now = new Date();
    const rawDb = this.db.getRawDb();
    
    rawDb.prepare(`
      UPDATE import_batches SET
        source_type = ?,
        source_file = ?,
        file_hash = ?,
        total_rows = ?,
        success_rows = ?,
        error_rows = ?,
        status = ?,
        completed_at = ?,
        error_message = ?
      WHERE id = ?
    `).run(
      batch.sourceType,
      batch.sourceFile,
      batch.fileHash,
      batch.totalRows,
      batch.successRows,
      batch.errorRows,
      batch.status,
      this.formatDate(batch.completedAt),
      batch.errorMessage,
      batch.id
    );

    return {
      ...batch,
    };
  }

  markCompleted(
    id: string, 
    successRows: number, 
    errorRows: number, 
    status: 'completed' | 'failed' = 'completed',
    errorMessage?: string
  ): void {
    const now = new Date();
    const rawDb = this.db.getRawDb();
    
    rawDb.prepare(`
      UPDATE import_batches SET
        success_rows = ?,
        error_rows = ?,
        status = ?,
        completed_at = ?,
        error_message = ?
      WHERE id = ?
    `).run(
      successRows,
      errorRows,
      status,
      this.formatDate(now),
      errorMessage,
      id
    );
  }

  private mapRowToImportBatch(row: Record<string, unknown>): ImportBatch {
    return {
      id: row.id as string,
      sourceType: row.source_type as string,
      sourceFile: row.source_file as string,
      fileHash: row.file_hash as string,
      totalRows: row.total_rows as number,
      successRows: row.success_rows as number,
      errorRows: row.error_rows as number,
      status: row.status as 'pending' | 'processing' | 'completed' | 'failed',
      startedAt: this.parseDate(row.started_at as string) as Date,
      completedAt: this.parseDate(row.completed_at as string) ?? undefined,
      errorMessage: row.error_message as string ?? undefined,
    };
  }
}
