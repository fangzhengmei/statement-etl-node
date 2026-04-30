import { Transaction, ErrorLog, ImportBatch } from '../types';
import { SQLiteDatabase, TransactionDAO, ErrorLogDAO, ImportBatchDAO } from '../database';
import { createHash } from 'crypto';

export interface LoadResult {
  success: boolean;
  importBatchId: string;
  totalRows: number;
  successRows: number;
  errorRows: number;
  skippedDuplicateRows: number;
  transactionIds: string[];
  errorLogs: ErrorLog[];
}

export class DataLoader {
  private db: SQLiteDatabase;
  private transactionDAO: TransactionDAO;
  private errorLogDAO: ErrorLogDAO;
  private importBatchDAO: ImportBatchDAO;

  constructor(db: SQLiteDatabase) {
    this.db = db;
    this.transactionDAO = new TransactionDAO(db);
    this.errorLogDAO = new ErrorLogDAO(db);
    this.importBatchDAO = new ImportBatchDAO(db);
  }

  generateFileHash(content: string): string {
    return createHash('sha256')
      .update(content, 'utf-8')
      .digest('hex');
  }

  isFileAlreadyImported(fileHash: string): boolean {
    return this.importBatchDAO.existsByFileHash(fileHash);
  }

  getExistingBatch(fileHash: string): ImportBatch | null {
    return this.importBatchDAO.findByFileHash(fileHash);
  }

  createImportBatch(
    sourceType: string,
    sourceFile: string,
    fileHash: string,
    totalRows: number
  ): ImportBatch {
    return this.importBatchDAO.create({
      sourceType,
      sourceFile,
      fileHash,
      totalRows,
      successRows: 0,
      errorRows: 0,
      status: 'processing',
    });
  }

  loadTransactions(
    transactions: Transaction[],
    importBatchId: string,
    enableIdempotency: boolean = true
  ): { loaded: Transaction[]; duplicates: Transaction[] } {
    const loaded: Transaction[] = [];
    const duplicates: Transaction[] = [];

    this.db.transaction(() => {
      for (const transaction of transactions) {
        if (enableIdempotency) {
          if (this.transactionDAO.existsByUniqueKeyAndBatch(
            transaction.uniqueKey,
            importBatchId
          )) {
            duplicates.push(transaction);
            continue;
          }
        }

        const saved = this.transactionDAO.create({
          uniqueKey: transaction.uniqueKey,
          transactionDate: transaction.transactionDate,
          amount: transaction.amount,
          currency: transaction.currency,
          description: transaction.description,
          merchant: transaction.merchant,
          categoryId: transaction.categoryId,
          categoryName: transaction.categoryName,
          sourceType: transaction.sourceType,
          sourceFile: transaction.sourceFile,
          importBatchId: transaction.importBatchId,
        });
        loaded.push(saved);
      }
    });

    return { loaded, duplicates };
  }

  logError(
    importBatchId: string,
    rowNumber: number,
    rowContent: string,
    errorType: 'parse_error' | 'validation_error' | 'database_error' | 'unknown',
    errorMessage: string
  ): ErrorLog {
    return this.errorLogDAO.create({
      importBatchId,
      rowNumber,
      rowContent,
      errorType,
      errorMessage,
    });
  }

  completeBatch(
    importBatchId: string,
    successRows: number,
    errorRows: number,
    status: 'completed' | 'failed' = 'completed',
    errorMessage?: string
  ): void {
    this.importBatchDAO.markCompleted(
      importBatchId,
      successRows,
      errorRows,
      status,
      errorMessage
    );
  }

  load(
    transactions: Transaction[],
    errors: Array<{
      rowNumber: number;
      rowContent: string;
      errorType: 'parse_error' | 'validation_error' | 'database_error' | 'unknown';
      errorMessage: string;
    }>,
    sourceType: string,
    sourceFile: string,
    fileHash: string,
    enableIdempotency: boolean = true
  ): LoadResult {
    if (enableIdempotency && this.isFileAlreadyImported(fileHash)) {
      const existingBatch = this.getExistingBatch(fileHash);
      return {
        success: true,
        importBatchId: existingBatch?.id || '',
        totalRows: existingBatch?.totalRows || 0,
        successRows: existingBatch?.successRows || 0,
        errorRows: existingBatch?.errorRows || 0,
        skippedDuplicateRows: transactions.length,
        transactionIds: [],
        errorLogs: [],
      };
    }

    const totalRows = transactions.length + errors.length;
    const batch = this.createImportBatch(sourceType, sourceFile, fileHash, totalRows);

    const { loaded, duplicates } = this.loadTransactions(
      transactions,
      batch.id,
      enableIdempotency
    );

    const errorLogs: ErrorLog[] = [];
    for (const error of errors) {
      const errorLog = this.logError(
        batch.id,
        error.rowNumber,
        error.rowContent,
        error.errorType,
        error.errorMessage
      );
      errorLogs.push(errorLog);
    }

    const successRows = loaded.length;
    const errorRows = errorLogs.length;

    this.completeBatch(batch.id, successRows, errorRows);

    return {
      success: true,
      importBatchId: batch.id,
      totalRows,
      successRows,
      errorRows,
      skippedDuplicateRows: duplicates.length,
      transactionIds: loaded.map(t => t.id),
      errorLogs,
    };
  }
}
