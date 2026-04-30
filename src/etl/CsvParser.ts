import * as fs from 'fs';
import * as readline from 'readline';
import { ICsvAdapter, RawTransaction, ValidationResult } from '../types';

export interface ParsedRow {
  rowNumber: number;
  rawData: Record<string, string>;
  parsedData?: RawTransaction;
  validation?: ValidationResult;
  error?: Error;
}

export interface CsvParseResult {
  headers: string[];
  rows: ParsedRow[];
  totalRows: number;
  successRows: number;
  errorRows: number;
}

export class CsvParser {
  private adapter: ICsvAdapter;
  private skipEmptyLines: boolean = true;
  private trimValues: boolean = true;

  constructor(adapter: ICsvAdapter) {
    this.adapter = adapter;
  }

  async parseFile(filePath: string): Promise<CsvParseResult> {
    const fileContent = fs.readFileSync(filePath, 'utf-8');
    return this.parseString(fileContent);
  }

  async parseString(content: string): Promise<CsvParseResult> {
    const lines = this.splitLines(content);
    
    if (lines.length === 0 || (lines.length === 1 && lines[0] === '')) {
      return {
        headers: [],
        rows: [],
        totalRows: 0,
        successRows: 0,
        errorRows: 0,
      };
    }

    const headers = this.parseHeaderLine(lines[0] as string);
    const rows: ParsedRow[] = [];
    let successRows = 0;
    let errorRows = 0;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i] as string;
      const rowNumber = i;

      if (this.skipEmptyLines && line.trim() === '') {
        continue;
      }

      try {
        const rawData = this.parseDataLine(line, headers);
        const parsedData = this.adapter.parseRow(rawData);
        const validation = this.adapter.validateRow(parsedData);

        if (validation.isValid) {
          successRows++;
        } else {
          errorRows++;
        }

        rows.push({
          rowNumber,
          rawData,
          parsedData,
          validation,
        });
      } catch (error) {
        errorRows++;
        rows.push({
          rowNumber,
          rawData: {},
          error: error instanceof Error ? error : new Error(String(error)),
        });
      }
    }

    return {
      headers,
      rows,
      totalRows: rows.length,
      successRows,
      errorRows,
    };
  }

  private splitLines(content: string): string[] {
    const normalizedContent = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    return normalizedContent.split('\n');
  }

  private parseHeaderLine(line: string): string[] {
    const values = this.parseCsvLine(line);
    return this.trimValues ? values.map(v => v.trim()) : values;
  }

  private parseDataLine(line: string, headers: string[]): Record<string, string> {
    const values = this.parseCsvLine(line);
    const result: Record<string, string> = {};

    for (let i = 0; i < headers.length; i++) {
      const header = headers[i] as string;
      const value = values[i] || '';
      result[header] = this.trimValues ? value.trim() : value;
    }

    return result;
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
          result.push(current);
          current = '';
        } else {
          current += char;
        }
      }
    }

    result.push(current);
    return result;
  }
}
