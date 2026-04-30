import { ICsvAdapter, RawTransaction, ValidationResult } from '../types';

export abstract class BaseAdapter implements ICsvAdapter {
  abstract sourceType: string;
  
  abstract detect(headers: string[]): boolean;
  abstract parseRow(row: Record<string, string>): RawTransaction;

  validateRow(row: RawTransaction): ValidationResult {
    const errors: string[] = [];

    if (!row.transactionDate) {
      errors.push('交易日期不能为空');
    } else {
      const date = this.parseDate(row.transactionDate);
      if (isNaN(date.getTime())) {
        errors.push(`无效的交易日期格式: ${row.transactionDate}`);
      }
    }

    if (row.amount === undefined || row.amount === null || row.amount === '') {
      errors.push('交易金额不能为空');
    } else {
      const amount = this.parseAmount(row.amount);
      if (isNaN(amount)) {
        errors.push(`无效的交易金额格式: ${row.amount}`);
      }
    }

    if (!row.description && !row.merchant) {
      errors.push('交易描述或商户名称不能为空');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  protected parseDate(dateValue: string | Date): Date {
    if (dateValue instanceof Date) {
      return dateValue;
    }

    if (typeof dateValue === 'string') {
      let cleanDate = dateValue.trim();
      
      if (/^\d{4}-\d{2}-\d{2}/.test(cleanDate)) {
        return new Date(cleanDate);
      }
      
      if (/^\d{4}\/\d{2}\/\d{2}/.test(cleanDate)) {
        cleanDate = cleanDate.replace(/\//g, '-');
        return new Date(cleanDate);
      }
      
      if (/^\d{2}\/\d{2}\/\d{4}/.test(cleanDate)) {
        const parts = cleanDate.split('/');
        return new Date(`${parts[2]}-${parts[0]}-${parts[1]}`);
      }
      
      if (/^\d{4}年\d{1,2}月\d{1,2}日/.test(cleanDate)) {
        const match = cleanDate.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
        if (match) {
          return new Date(`${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`);
        }
      }

      const timestamp = Date.parse(cleanDate);
      if (!isNaN(timestamp)) {
        return new Date(timestamp);
      }
    }

    return new Date(NaN);
  }

  protected parseAmount(amountValue: string | number): number {
    if (typeof amountValue === 'number') {
      return amountValue;
    }

    if (typeof amountValue === 'string') {
      let cleanAmount = amountValue.trim();
      
      cleanAmount = cleanAmount.replace(/[￥¥$,]/g, '');
      
      cleanAmount = cleanAmount.replace(/\s+/g, '');
      
      const result = parseFloat(cleanAmount);
      if (!isNaN(result)) {
        return result;
      }
    }

    return NaN;
  }

  protected normalizeHeaders(headers: string[]): string[] {
    return headers.map(h => h.trim().toLowerCase());
  }

  protected headerContains(headers: string[], ...searchTerms: string[]): boolean {
    const normalizedHeaders = this.normalizeHeaders(headers);
    return searchTerms.some(term => 
      normalizedHeaders.some(h => h.includes(term.toLowerCase()))
    );
  }
}
