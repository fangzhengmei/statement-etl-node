import { Transaction, ClassificationRule, RuleCondition } from '../types';

export interface ClassificationResult {
  matched: boolean;
  categoryId?: string;
  categoryName?: string;
  ruleId?: string;
  ruleType?: string;
}

export class ClassificationEngine {
  private rules: ClassificationRule[] = [];

  constructor(rules: ClassificationRule[] = []) {
    this.rules = [...rules].sort((a, b) => b.priority - a.priority);
  }

  setRules(rules: ClassificationRule[]): void {
    this.rules = [...rules].sort((a, b) => b.priority - a.priority);
  }

  addRule(rule: ClassificationRule): void {
    this.rules.push(rule);
    this.rules.sort((a, b) => b.priority - a.priority);
  }

  getRules(): ClassificationRule[] {
    return [...this.rules];
  }

  classify(transaction: Transaction): ClassificationResult {
    for (const rule of this.rules) {
      if (!rule.isActive) {
        continue;
      }

      if (this.matchesRule(transaction, rule)) {
        return {
          matched: true,
          categoryId: rule.categoryId,
          categoryName: rule.categoryName,
          ruleId: rule.id,
          ruleType: rule.ruleType,
        };
      }
    }

    return {
      matched: false,
    };
  }

  classifyAll(transactions: Transaction[]): Map<string, ClassificationResult> {
    const results = new Map<string, ClassificationResult>();
    
    for (const transaction of transactions) {
      results.set(transaction.id, this.classify(transaction));
    }

    return results;
  }

  private matchesRule(transaction: Transaction, rule: ClassificationRule): boolean {
    if (rule.conditions.length === 0) {
      return false;
    }

    return rule.conditions.every(condition => 
      this.matchesCondition(transaction, condition)
    );
  }

  private matchesCondition(transaction: Transaction, condition: RuleCondition): boolean {
    const fieldValue = this.getFieldValue(transaction, condition.field);
    
    if (fieldValue === null || fieldValue === undefined) {
      return false;
    }

    switch (condition.operator) {
      case 'equals':
        return String(fieldValue) === String(condition.value);
      
      case 'contains':
        return String(fieldValue).toLowerCase().includes(String(condition.value).toLowerCase());
      
      case 'startsWith':
        return String(fieldValue).toLowerCase().startsWith(String(condition.value).toLowerCase());
      
      case 'endsWith':
        return String(fieldValue).toLowerCase().endsWith(String(condition.value).toLowerCase());
      
      case 'greater_than':
        return Number(fieldValue) > Number(condition.value);
      
      case 'less_than':
        return Number(fieldValue) < Number(condition.value);
      
      case 'between': {
        const [min, max] = condition.value as [number, number];
        const numValue = Number(fieldValue);
        return numValue >= min && numValue <= max;
      }
      
      case 'regex': {
        try {
          const regex = new RegExp(String(condition.value), 'i');
          return regex.test(String(fieldValue));
        } catch {
          return false;
        }
      }
      
      default:
        return false;
    }
  }

  private getFieldValue(transaction: Transaction, field: string): unknown {
    const fieldMap: Record<string, keyof Transaction> = {
      'description': 'description',
      'amount': 'amount',
      'merchant': 'merchant',
      'transactionDate': 'transactionDate',
    };

    const mappedField = fieldMap[field] || field as keyof Transaction;
    return transaction[mappedField];
  }

  static createKeywordRule(
    categoryId: string,
    categoryName: string,
    keywords: string[],
    priority: number = 0
  ): Omit<ClassificationRule, 'id' | 'createdAt' | 'updatedAt'> {
    const conditions: RuleCondition[] = keywords.map(keyword => ({
      field: 'description',
      operator: 'contains',
      value: keyword,
    }));

    return {
      categoryId,
      categoryName,
      ruleType: 'keyword',
      conditions,
      priority,
      isActive: true,
    };
  }

  static createAmountRangeRule(
    categoryId: string,
    categoryName: string,
    minAmount: number,
    maxAmount: number,
    priority: number = 0
  ): Omit<ClassificationRule, 'id' | 'createdAt' | 'updatedAt'> {
    return {
      categoryId,
      categoryName,
      ruleType: 'amount_range',
      conditions: [
        {
          field: 'amount',
          operator: 'between',
          value: [minAmount, maxAmount],
        },
      ],
      priority,
      isActive: true,
    };
  }

  static createMerchantRule(
    categoryId: string,
    categoryName: string,
    merchant: string,
    priority: number = 0
  ): Omit<ClassificationRule, 'id' | 'createdAt' | 'updatedAt'> {
    return {
      categoryId,
      categoryName,
      ruleType: 'merchant',
      conditions: [
        {
          field: 'merchant',
          operator: 'equals',
          value: merchant,
        },
      ],
      priority,
      isActive: true,
    };
  }
}
