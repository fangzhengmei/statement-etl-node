import { Transaction, RawTransaction, ClassificationRule } from '../types';
import { ClassificationEngine, ClassificationResult } from '../classification';
import { v4 as uuidv4 } from 'uuid';

export interface TransformResult {
  transaction: Transaction;
  classification?: ClassificationResult;
}

export class DataTransformer {
  private classificationEngine?: ClassificationEngine;

  constructor(rules?: ClassificationRule[]) {
    if (rules && rules.length > 0) {
      this.classificationEngine = new ClassificationEngine(rules);
    }
  }

  setClassificationRules(rules: ClassificationRule[]): void {
    if (!this.classificationEngine) {
      this.classificationEngine = new ClassificationEngine(rules);
    } else {
      this.classificationEngine.setRules(rules);
    }
  }

  transform(
    rawTransaction: RawTransaction,
    sourceType: string,
    sourceFile: string,
    importBatchId: string
  ): TransformResult {
    const transactionDate = this.parseDate(rawTransaction.transactionDate);
    const amount = this.parseAmount(rawTransaction.amount);
    const uniqueKey = this.generateUniqueKey(rawTransaction, sourceType);

    const transaction: Transaction = {
      id: uuidv4(),
      uniqueKey,
      transactionDate,
      amount,
      currency: rawTransaction.currency || 'CNY',
      description: rawTransaction.description || '',
      merchant: rawTransaction.merchant,
      categoryId: undefined,
      categoryName: undefined,
      sourceType,
      sourceFile,
      importBatchId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    let classification: ClassificationResult | undefined;
    if (this.classificationEngine) {
      classification = this.classificationEngine.classify(transaction);
      if (classification.matched) {
        transaction.categoryId = classification.categoryId;
        transaction.categoryName = classification.categoryName;
      }
    }

    return {
      transaction,
      classification,
    };
  }

  transformAll(
    rawTransactions: RawTransaction[],
    sourceType: string,
    sourceFile: string,
    importBatchId: string
  ): TransformResult[] {
    return rawTransactions.map(rt => 
      this.transform(rt, sourceType, sourceFile, importBatchId)
    );
  }

  private parseDate(dateValue: string | Date): Date {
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

  private parseAmount(amountValue: string | number): number {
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

  private generateUniqueKey(rawTransaction: RawTransaction, sourceType: string): string {
    if (rawTransaction.uniqueKey) {
      return rawTransaction.uniqueKey;
    }

    const parts: string[] = [sourceType];
    
    if (rawTransaction.transactionDate) {
      parts.push(String(rawTransaction.transactionDate));
    }
    if (rawTransaction.amount) {
      parts.push(String(rawTransaction.amount));
    }
    if (rawTransaction.description) {
      parts.push(rawTransaction.description.substring(0, 100));
    }
    if (rawTransaction.merchant) {
      parts.push(rawTransaction.merchant);
    }

    let hash = 0;
    const str = parts.join('|');
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }

    return `${sourceType}_auto_${Math.abs(hash).toString(16)}`;
  }
}
