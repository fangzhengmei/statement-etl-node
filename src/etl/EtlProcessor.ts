import * as fs from 'fs';
import { 
  EtlResult, 
  ErrorLog, 
  Transaction, 
  ClassificationRule,
  ICsvAdapter 
} from '../types';
import { SQLiteDatabase, ClassificationRuleDAO, ErrorLogDAO } from '../database';
import { AdapterManager } from '../adapters';
import { CsvParser, CsvParseResult, ParsedRow } from './CsvParser';
import { DataTransformer, TransformResult } from './DataTransformer';
import { DataLoader, LoadResult } from './DataLoader';

export interface EtlConfig {
  databasePath: string;
  enableIdempotency?: boolean;
  enableClassification?: boolean;
  customRules?: ClassificationRule[];
  customAdapters?: ICsvAdapter[];
}

export class EtlProcessor {
  private db: SQLiteDatabase;
  private adapterManager: AdapterManager;
  private dataLoader: DataLoader;
  private dataTransformer: DataTransformer;
  private config: Required<EtlConfig>;

  constructor(config: EtlConfig) {
    this.config = {
      enableIdempotency: true,
      enableClassification: true,
      customRules: [],
      customAdapters: [],
      ...config,
    };

    this.db = new SQLiteDatabase({ path: this.config.databasePath });
    this.db.initialize();

    this.adapterManager = new AdapterManager();
    if (this.config.customAdapters.length > 0) {
      this.adapterManager.registerAdapters(this.config.customAdapters);
    }

    this.dataLoader = new DataLoader(this.db);
    this.dataTransformer = new DataTransformer();

    this.initializeClassificationRules();
  }

  private initializeClassificationRules(): void {
    if (!this.config.enableClassification) {
      return;
    }

    const rules: ClassificationRule[] = [];

    if (this.config.customRules.length > 0) {
      rules.push(...this.config.customRules);
    } else {
      const ruleDAO = new ClassificationRuleDAO(this.db);
      const activeRules = ruleDAO.findAllActive();
      rules.push(...activeRules);
    }

    if (rules.length > 0) {
      this.dataTransformer.setClassificationRules(rules);
    }
  }

  async processFile(
    filePath: string,
    sourceType?: string,
    sourceFileName?: string
  ): Promise<EtlResult> {
    const startTime = new Date();
    const fileName = sourceFileName || this.getFileName(filePath);
    const fileContent = fs.readFileSync(filePath, 'utf-8');
    const fileHash = this.dataLoader.generateFileHash(fileContent);

    if (this.config.enableIdempotency && this.dataLoader.isFileAlreadyImported(fileHash)) {
      const existingBatch = this.dataLoader.getExistingBatch(fileHash);
      const errorLogDAO = new ErrorLogDAO(this.db);
      const errors = errorLogDAO.findByBatchId(existingBatch?.id || '');

      return {
        success: true,
        importBatchId: existingBatch?.id || '',
        totalRows: existingBatch?.totalRows || 0,
        successRows: existingBatch?.successRows || 0,
        errorRows: existingBatch?.errorRows || 0,
        errors,
        startedAt: existingBatch?.startedAt || startTime,
        completedAt: existingBatch?.completedAt || new Date(),
      };
    }

    const adapter = this.detectAdapter(fileContent, sourceType);
    if (!adapter) {
      throw new Error(`无法识别的 CSV 格式，无法自动检测适配器。请指定 sourceType。`);
    }

    const actualSourceType = sourceType || adapter.sourceType;

    const parser = new CsvParser(adapter);
    const parseResult = await parser.parseString(fileContent);

    const { transactions, errors } = this.transformData(
      parseResult,
      actualSourceType,
      fileName,
      fileHash
    );

    const loadResult = this.dataLoader.load(
      transactions,
      errors.map(e => ({
        rowNumber: e.rowNumber,
        rowContent: e.rowContent,
        errorType: e.errorType,
        errorMessage: e.errorMessage,
      })),
      actualSourceType,
      fileName,
      fileHash,
      this.config.enableIdempotency
    );

    const completedAt = new Date();

    return {
      success: loadResult.success,
      importBatchId: loadResult.importBatchId,
      totalRows: loadResult.totalRows,
      successRows: loadResult.successRows,
      errorRows: loadResult.errorRows,
      errors: loadResult.errorLogs,
      startedAt: startTime,
      completedAt,
    };
  }

  private detectAdapter(fileContent: string, sourceType?: string): ICsvAdapter | null {
    if (sourceType) {
      return this.adapterManager.getAdapterByType(sourceType);
    }

    const firstLine = fileContent.split('\n')[0];
    if (!firstLine) {
      return null;
    }

    const headers = this.parseCsvLine(firstLine);
    return this.adapterManager.detectAdapter(headers);
  }

  private parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1];

      if (inQuotes) {
        if (char === '"' && nextChar === '"') {
          current += '"';
          i++;
        } else if (char === '"') {
          inQuotes = false;
        } else {
          current += char;
        }
      } else {
        if (char === '"') {
          inQuotes = true;
        } else if (char === ',') {
          result.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
    }

    result.push(current.trim());
    return result;
  }

  private transformData(
    parseResult: CsvParseResult,
    sourceType: string,
    fileName: string,
    fileHash: string
  ): {
    transactions: Transaction[];
    errors: Array<{
      rowNumber: number;
      rowContent: string;
      errorType: 'parse_error' | 'validation_error' | 'database_error' | 'unknown';
      errorMessage: string;
    }>;
  } {
    const transactions: Transaction[] = [];
    const errors: Array<{
      rowNumber: number;
      rowContent: string;
      errorType: 'parse_error' | 'validation_error' | 'database_error' | 'unknown';
      errorMessage: string;
    }> = [];

    const tempBatchId = `temp_${fileHash.substring(0, 16)}`;

    for (const row of parseResult.rows) {
      if (row.error) {
        errors.push({
          rowNumber: row.rowNumber,
          rowContent: JSON.stringify(row.rawData),
          errorType: 'parse_error',
          errorMessage: row.error.message,
        });
        continue;
      }

      if (!row.parsedData) {
        errors.push({
          rowNumber: row.rowNumber,
          rowContent: JSON.stringify(row.rawData),
          errorType: 'parse_error',
          errorMessage: '无法解析行数据',
        });
        continue;
      }

      if (!row.validation?.isValid) {
        errors.push({
          rowNumber: row.rowNumber,
          rowContent: JSON.stringify(row.rawData),
          errorType: 'validation_error',
          errorMessage: row.validation?.errors?.join('; ') || '验证失败',
        });
        continue;
      }

      try {
        const transformResult = this.dataTransformer.transform(
          row.parsedData,
          sourceType,
          fileName,
          tempBatchId
        );
        transactions.push(transformResult.transaction);
      } catch (error) {
        errors.push({
          rowNumber: row.rowNumber,
          rowContent: JSON.stringify(row.rawData),
          errorType: 'parse_error',
          errorMessage: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return { transactions, errors };
  }

  private getFileName(filePath: string): string {
    const parts = filePath.replace(/\\/g, '/').split('/');
    return parts[parts.length - 1] || 'unknown.csv';
  }

  getDatabase(): SQLiteDatabase {
    return this.db;
  }

  close(): void {
    this.db.close();
  }
}
