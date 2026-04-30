import { SQLiteDatabase } from './Database';

export abstract class BaseDAO {
  protected db: SQLiteDatabase;

  constructor(db: SQLiteDatabase) {
    this.db = db;
  }

  protected parseDate(dateValue: string | number | null | undefined): Date | null {
    if (dateValue === null || dateValue === undefined) {
      return null;
    }
    if (typeof dateValue === 'number') {
      return new Date(dateValue);
    }
    return new Date(dateValue);
  }

  protected formatDate(date: Date | null | undefined): string | null {
    if (date === null || date === undefined) {
      return null;
    }
    return date.toISOString();
  }

  protected parseBoolean(value: number | null | undefined): boolean {
    return value === 1;
  }

  protected formatBoolean(value: boolean): number {
    return value ? 1 : 0;
  }

  protected parseJson<T>(value: string | null | undefined): T | null {
    if (value === null || value === undefined) {
      return null;
    }
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }

  protected formatJson(value: unknown): string {
    return JSON.stringify(value);
  }
}
