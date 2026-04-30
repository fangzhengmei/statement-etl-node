import { ClassificationEngine } from '../../src/classification';
import { Transaction, ClassificationRule, RuleCondition } from '../../src/types';
import { v4 as uuidv4 } from 'uuid';

describe('ClassificationEngine', () => {
  let engine: ClassificationEngine;

  beforeEach(() => {
    engine = new ClassificationEngine();
  });

  const createTestTransaction = (overrides: Partial<Transaction> = {}): Transaction => ({
    id: uuidv4(),
    uniqueKey: `test_${Date.now()}`,
    transactionDate: new Date('2024-01-15'),
    amount: -99.50,
    currency: 'CNY',
    description: '',
    merchant: '',
    categoryId: undefined,
    categoryName: undefined,
    sourceType: 'test',
    sourceFile: 'test.csv',
    importBatchId: 'batch_001',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  describe('classify', () => {
    it('应该匹配关键字规则', () => {
      const rule: ClassificationRule = {
        id: 'rule_001',
        categoryId: 'cat_001',
        categoryName: '餐饮',
        ruleType: 'keyword',
        conditions: [
          { field: 'description', operator: 'contains', value: '星巴克' },
        ],
        priority: 10,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      engine.setRules([rule]);

      const transaction = createTestTransaction({
        description: '星巴克咖啡 拿铁',
        merchant: '星巴克',
      });

      const result = engine.classify(transaction);

      expect(result.matched).toBe(true);
      expect(result.categoryId).toBe('cat_001');
      expect(result.categoryName).toBe('餐饮');
      expect(result.ruleId).toBe('rule_001');
    });

    it('应该匹配金额范围规则', () => {
      const rule: ClassificationRule = {
        id: 'rule_002',
        categoryId: 'cat_002',
        categoryName: '大额支出',
        ruleType: 'amount_range',
        conditions: [
          { field: 'amount', operator: 'less_than', value: -1000 },
        ],
        priority: 20,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      engine.setRules([rule]);

      const transaction = createTestTransaction({
        amount: -2500,
        description: '购买电子产品',
      });

      const result = engine.classify(transaction);

      expect(result.matched).toBe(true);
      expect(result.categoryName).toBe('大额支出');
    });

    it('应该按照优先级匹配规则', () => {
      const lowPriorityRule: ClassificationRule = {
        id: 'rule_low',
        categoryId: 'cat_low',
        categoryName: '默认分类',
        ruleType: 'keyword',
        conditions: [
          { field: 'description', operator: 'contains', value: '咖啡' },
        ],
        priority: 5,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const highPriorityRule: ClassificationRule = {
        id: 'rule_high',
        categoryId: 'cat_high',
        categoryName: '星巴克',
        ruleType: 'keyword',
        conditions: [
          { field: 'description', operator: 'contains', value: '星巴克' },
        ],
        priority: 15,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      engine.setRules([lowPriorityRule, highPriorityRule]);

      const transaction = createTestTransaction({
        description: '星巴克咖啡',
      });

      const result = engine.classify(transaction);

      expect(result.matched).toBe(true);
      expect(result.ruleId).toBe('rule_high');
      expect(result.categoryName).toBe('星巴克');
    });

    it('不应该匹配非活跃的规则', () => {
      const rule: ClassificationRule = {
        id: 'rule_inactive',
        categoryId: 'cat_001',
        categoryName: '餐饮',
        ruleType: 'keyword',
        conditions: [
          { field: 'description', operator: 'contains', value: '星巴克' },
        ],
        priority: 10,
        isActive: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      engine.setRules([rule]);

      const transaction = createTestTransaction({
        description: '星巴克咖啡',
      });

      const result = engine.classify(transaction);

      expect(result.matched).toBe(false);
    });

    it('应该匹配多条件规则', () => {
      const rule: ClassificationRule = {
        id: 'rule_multi',
        categoryId: 'cat_003',
        categoryName: '午餐支出',
        ruleType: 'keyword',
        conditions: [
          { field: 'description', operator: 'contains', value: '餐厅' },
          { field: 'amount', operator: 'between', value: [-200, -20] },
        ],
        priority: 10,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      engine.setRules([rule]);

      const matchingTransaction = createTestTransaction({
        description: 'XX餐厅午餐',
        amount: -88,
      });

      const nonMatchingTransaction = createTestTransaction({
        description: 'XX餐厅午餐',
        amount: -500,
      });

      expect(engine.classify(matchingTransaction).matched).toBe(true);
      expect(engine.classify(nonMatchingTransaction).matched).toBe(false);
    });

    it('应该匹配正则表达式规则', () => {
      const rule: ClassificationRule = {
        id: 'rule_regex',
        categoryId: 'cat_004',
        categoryName: '滴滴出行',
        ruleType: 'keyword',
        conditions: [
          { field: 'description', operator: 'regex', value: '滴滴.*出行|滴滴快车|滴滴专车' },
        ],
        priority: 10,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      engine.setRules([rule]);

      const transaction1 = createTestTransaction({ description: '滴滴快车-行程' });
      const transaction2 = createTestTransaction({ description: '滴滴出行订单' });

      expect(engine.classify(transaction1).matched).toBe(true);
      expect(engine.classify(transaction2).matched).toBe(true);
    });

    it('当没有匹配规则时返回未匹配', () => {
      const transaction = createTestTransaction({
        description: '未知交易',
      });

      const result = engine.classify(transaction);

      expect(result.matched).toBe(false);
      expect(result.categoryId).toBeUndefined();
    });
  });

  describe('classifyAll', () => {
    it('应该批量分类多个交易', () => {
      const rule: ClassificationRule = {
        id: 'rule_001',
        categoryId: 'cat_001',
        categoryName: '餐饮',
        ruleType: 'keyword',
        conditions: [
          { field: 'description', operator: 'contains', value: '星巴克' },
        ],
        priority: 10,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      engine.setRules([rule]);

      const transactions: Transaction[] = [
        createTestTransaction({ id: 't1', description: '星巴克咖啡' }),
        createTestTransaction({ id: 't2', description: '超市购物' }),
        createTestTransaction({ id: 't3', description: '星巴克拿铁' }),
      ];

      const results = engine.classifyAll(transactions);

      expect(results.get('t1')?.matched).toBe(true);
      expect(results.get('t2')?.matched).toBe(false);
      expect(results.get('t3')?.matched).toBe(true);
    });
  });

  describe('静态方法 - 创建规则', () => {
    it('应该创建关键字规则', () => {
      const rule = ClassificationEngine.createKeywordRule(
        'cat_001',
        '餐饮',
        ['星巴克', '咖啡', '餐厅'],
        10
      );

      expect(rule.categoryId).toBe('cat_001');
      expect(rule.categoryName).toBe('餐饮');
      expect(rule.ruleType).toBe('keyword');
      expect(rule.conditions).toHaveLength(3);
      expect(rule.priority).toBe(10);
      expect(rule.isActive).toBe(true);
    });

    it('应该创建金额范围规则', () => {
      const rule = ClassificationEngine.createAmountRangeRule(
        'cat_002',
        '大额支出',
        -10000,
        -1000,
        20
      );

      expect(rule.categoryId).toBe('cat_002');
      expect(rule.ruleType).toBe('amount_range');
      expect(rule.conditions).toHaveLength(1);
      expect(rule.conditions[0]?.value).toEqual([-10000, -1000]);
    });

    it('应该创建商户规则', () => {
      const rule = ClassificationEngine.createMerchantRule(
        'cat_003',
        '滴滴出行',
        '滴滴出行科技有限公司',
        15
      );

      expect(rule.categoryId).toBe('cat_003');
      expect(rule.ruleType).toBe('merchant');
      expect(rule.conditions).toHaveLength(1);
      expect(rule.conditions[0]?.value).toBe('滴滴出行科技有限公司');
    });
  });
});
