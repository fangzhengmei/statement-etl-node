import { RawTransaction, ValidationResult } from '../types';
import { BaseAdapter } from './BaseAdapter';

export class WechatAdapter extends BaseAdapter {
  sourceType = 'wechat';

  detect(headers: string[]): boolean {
    return this.headerContains(
      headers, 
      '交易时间', 
      '交易类型', 
      '交易金额', 
      '支付方式',
      '商品'
    ) && !this.headerContains(headers, '收/支');
  }

  parseRow(row: Record<string, string>): RawTransaction {
    const transactionDate = this.getFieldByAlias(row, ['交易时间', '交易日期', '日期', 'date', 'time']);
    const type = this.getFieldByAlias(row, ['交易类型', '类型', 'type']);
    const amountStr = this.getFieldByAlias(row, ['金额(元)', '交易金额', '金额', 'amount', 'money']);
    const description = this.getFieldByAlias(row, ['商品', '交易描述', '描述', '商品名称', 'description', 'remark']);
    const merchant = this.getFieldByAlias(row, ['交易对方', '对方', '商户名称', 'merchant', 'counterparty']);
    const status = this.getFieldByAlias(row, ['交易状态', '状态', 'status']);
    const transactionNo = this.getFieldByAlias(row, ['交易单号', '订单号', '交易号', 'transaction_no', 'order_no']);
    const paymentMethod = this.getFieldByAlias(row, ['支付方式', '方式', 'payment_method']);

    let amount = this.parseAmount(amountStr);
    if (this.isIncomeType(type)) {
      amount = Math.abs(amount);
    } else if (this.isExpenseType(type)) {
      amount = -Math.abs(amount);
    }

    const uniqueKeyParts: string[] = [];
    if (transactionNo) {
      uniqueKeyParts.push(transactionNo.trim());
    }
    if (transactionDate) {
      uniqueKeyParts.push(transactionDate.trim());
    }
    if (amountStr) {
      uniqueKeyParts.push(amountStr.trim());
    }
    if (description) {
      uniqueKeyParts.push(description.trim().substring(0, 50));
    }

    return {
      transactionDate: transactionDate || '',
      amount,
      currency: 'CNY',
      description: description || '',
      merchant: merchant || undefined,
      uniqueKey: uniqueKeyParts.length > 0 ? `wechat_${this.hashParts(uniqueKeyParts)}` : undefined,
      status,
      type,
      paymentMethod,
    };
  }

  override validateRow(row: RawTransaction): ValidationResult {
    const baseResult = super.validateRow(row);
    
    if (baseResult.isValid) {
      const amount = this.parseAmount(row.amount);
      if (amount === 0) {
        return {
          isValid: false,
          errors: ['交易金额为零，可能是查询/失败交易'],
        };
      }
    }

    return baseResult;
  }

  private isExpenseType(type: string): boolean {
    const expenseTypes = ['支出', '消费', '支付', '扫码支付', '转账', '发红包', '提现', 'expense', 'out', 'payment'];
    return expenseTypes.some(t => type.includes(t) || type.toLowerCase().includes(t.toLowerCase()));
  }

  private isIncomeType(type: string): boolean {
    const incomeTypes = ['收入', '收款', '转账收入', '红包收入', '退款', 'income', 'in', 'receive', 'refund'];
    return incomeTypes.some(t => type.includes(t) || type.toLowerCase().includes(t.toLowerCase()));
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
