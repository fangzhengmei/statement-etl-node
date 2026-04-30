export interface Transaction {
  id: string;
  uniqueKey: string;
  transactionDate: Date;
  amount: number;
  currency: string;
  description: string;
  merchant?: string;
  categoryId?: string;
  categoryName?: string;
  sourceType: string;
  sourceFile: string;
  importBatchId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Category {
  id: string;
  name: string;
  parentId?: string;
  color?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClassificationRule {
  id: string;
  categoryId: string;
  categoryName: string;
  ruleType: 'keyword' | 'amount_range' | 'merchant' | 'description_contains';
  conditions: RuleCondition[];
  priority: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RuleCondition {
  field: 'description' | 'amount' | 'merchant' | 'transactionDate';
  operator: 'equals' | 'contains' | 'startsWith' | 'endsWith' | 'greater_than' | 'less_than' | 'between' | 'regex';
  value: string | number | [number, number];
}

export interface ImportBatch {
  id: string;
  sourceType: string;
  sourceFile: string;
  fileHash: string;
  totalRows: number;
  successRows: number;
  errorRows: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  startedAt: Date;
  completedAt?: Date;
  errorMessage?: string;
}

export interface ErrorLog {
  id: string;
  importBatchId: string;
  rowNumber: number;
  rowContent: string;
  errorType: 'parse_error' | 'validation_error' | 'database_error' | 'unknown';
  errorMessage: string;
  createdAt: Date;
}

export interface RawTransaction {
  transactionDate: string | Date;
  amount: string | number;
  currency?: string;
  description: string;
  merchant?: string;
  uniqueKey?: string;
  [key: string]: unknown;
}

export interface ICsvAdapter {
  sourceType: string;
  detect: (headers: string[]) => boolean;
  parseRow: (row: Record<string, string>) => RawTransaction;
  validateRow: (row: RawTransaction) => ValidationResult;
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
}

export interface EtlResult {
  success: boolean;
  importBatchId: string;
  totalRows: number;
  successRows: number;
  errorRows: number;
  errors: ErrorLog[];
  startedAt: Date;
  completedAt: Date;
}

export interface DatabaseConfig {
  path: string;
  readonly?: boolean;
  fileMustExist?: boolean;
}
