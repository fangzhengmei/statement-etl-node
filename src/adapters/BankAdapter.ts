import { RawTransaction, ValidationResult } from '../types';
import { BaseAdapter } from './BaseAdapter';

export class BankAdapter extends BaseAdapter {
  sourceType = 'bank';

  detect(headers: string[]): boolean {
    return this.headerContains(
      headers,
      '交易日期',
      '交易时间',
      '支出金额',
      '收入金额',
      '余额',
      '摘要',
      '交易金额'
    ) && !this.headerContains(headers, '商品说明', '交易对方');
  }

  parseRow(row: Record<string, string>): RawTransaction {
    const transactionDate = this.getFieldByAlias(row, ['交易日期', '交易时间', '日期', 'date', 'time', '记账日期']);
    const expenseStr = this.getFieldByAlias(row, ['支出金额', '支出', 'expense', 'out', '付款金额', '贷方']);
    const incomeStr = this.getFieldByAlias(row, ['收入金额', '收入', 'income', 'in', '收款金额', '借方']);
    const amountStr = this.getFieldByAlias(row, ['交易金额', '金额', 'amount', 'money']);
    const description = this.getFieldByAlias(row, ['摘要', '交易摘要', '描述', 'description', 'remark', '备注']);
    const merchant = this.getFieldByAlias(row, ['交易对手', '对方户名', '对方账户', '商户名称', 'merchant', 'counterparty', '收款人', '付款人']);
    const balanceStr = this.getFieldByAlias(row, ['余额', '账户余额', 'balance']);
    const transactionNo = this.getFieldByAlias(row, ['交易流水号', '流水号', '交易号', '订单号', 'transaction_no', 'order_no', '流水编号']);

    let amount = 0;
    if (expenseStr && expenseStr.trim()) {
      const expense = this.parseAmount(expenseStr);
      if (!isNaN(expense) && expense !== 0) {
        amount = -Math.abs(expense);
      }
    }
    if (incomeStr && incomeStr.trim()) {
      const income = this.parseAmount(incomeStr);
      if (!isNaN(income) && income !== 0) {
        amount = Math.abs(income);
      }
    }
    if (amount === 0 && amountStr && amountStr.trim()) {
      amount = this.parseAmount(amountStr);
    }

    const uniqueKeyParts: string[] = [];
    if (transactionNo) {
      uniqueKeyParts.push(transactionNo.trim());
    }
    if (transactionDate) {
      uniqueKeyParts.push(transactionDate.trim());
    }
    if (expenseStr) {
      uniqueKeyParts.push(expenseStr.trim());
    }
    if (incomeStr) {
      uniqueKeyParts.push(incomeStr.trim());
    }
    if (description) {
      uniqueKeyParts.push(description.trim().substring(0, 50));
    }
    if (balanceStr) {
      uniqueKeyParts.push(balanceStr.trim());
    }

    return {
      transactionDate: transactionDate || '',
      amount,
      currency: 'CNY',
      description: description || '',
      merchant: merchant || undefined,
      uniqueKey: uniqueKeyParts.length > 0 ? `bank_${this.hashParts(uniqueKeyParts)}` : undefined,
      balance: balanceStr ? this.parseAmount(balanceStr) : undefined,
      transactionNo: transactionNo || undefined,
    };
  }

  override validateRow(row: RawTransaction): ValidationResult {
    const baseResult = super.validateRow(row);
    
    if (baseResult.isValid) {
      const amount = this.parseAmount(row.amount);
      if (amount === 0) {
        return {
          isValid: false,
          errors: ['交易金额为零，可能是查询/转账记录'],
        };
      }
    }

    return baseResult;
  }

  private getFieldByAlias(row: Record<string, string>, aliases: string[]): string {
    for (const alias of aliases) {
      if (row[alias] !== undefined && row[alias] !== null) {
        return row[alias] as string;
      }
      const lowerAlias = alias.toLowerCase();
      for (const key of Object.keys(row)) {
        if (key.toLowerCase() === lowerAlias || key.toLowerCase().includes(lowerAlias)) {
          return row[key] as string;
        }
      }
    }
    return '';
  }

  private hashParts(parts: string[]): string {
    let hash = 0;
    const str = parts.join('|');
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16);
  }
}
