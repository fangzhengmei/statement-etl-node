import { AlipayAdapter } from '../../src/adapters';
import { RawTransaction, ValidationResult } from '../../src/types';

describe('AlipayAdapter', () => {
  let adapter: AlipayAdapter;

  beforeEach(() => {
    adapter = new AlipayAdapter();
  });

  describe('detect', () => {
    it('应该识别包含支付宝关键字的表头', () => {
      const headers = ['交易时间', '收/支', '交易金额', '商品说明', '交易对方'];
      expect(adapter.detect(headers)).toBe(true);
    });

    it('应该识别不区分大小写的表头', () => {
      const headers = ['交易时间', '收支类型', '金额', '商品描述'];
      expect(adapter.detect(headers)).toBe(true);
    });

    it('不应该识别不包含支付宝关键字的表头', () => {
      const headers = ['date', 'type', 'amount', 'description'];
      expect(adapter.detect(headers)).toBe(false);
    });
  });

  describe('parseRow', () => {
    it('应该正确解析支出交易', () => {
      const row: Record<string, string> = {
        '交易时间': '2024-01-15 10:30:00',
        '收/支': '支出',
        '交易金额': '¥99.50',
        '商品说明': '星巴克咖啡',
        '交易对方': '星巴克',
        '交易订单号': '202401151234567890',
      };

      const result = adapter.parseRow(row);

      expect(result.transactionDate).toBe('2024-01-15 10:30:00');
      expect(result.amount).toBe(-99.50);
      expect(result.description).toBe('星巴克咖啡');
      expect(result.merchant).toBe('星巴克');
      expect(result.uniqueKey).toContain('alipay_');
    });

    it('应该正确解析收入交易', () => {
      const row: Record<string, string> = {
        '交易时间': '2024-01-16 14:00:00',
        '收/支': '收入',
        '交易金额': '500.00',
        '商品说明': '工资',
        '交易对方': '公司',
        '交易订单号': '202401160000000001',
      };

      const result = adapter.parseRow(row);

      expect(result.amount).toBe(500.00);
      expect(result.description).toBe('工资');
    });

    it('应该正确处理没有订单号的情况', () => {
      const row: Record<string, string> = {
        '交易时间': '2024-01-17 09:00:00',
        '收/支': '支出',
        '交易金额': '29.90',
        '商品说明': '超市购物',
        '交易对方': '沃尔玛',
      };

      const result = adapter.parseRow(row);

      expect(result.uniqueKey).toBeDefined();
      expect(result.uniqueKey).toContain('alipay_');
    });

    it('应该正确处理不同的金额格式', () => {
      const row: Record<string, string> = {
        '交易时间': '2024-01-18 12:00:00',
        '收/支': '支出',
        '交易金额': '1,234.56',
        '商品说明': '电子产品',
        '交易对方': '京东',
      };

      const result = adapter.parseRow(row);

      expect(result.amount).toBe(-1234.56);
    });
  });

  describe('validateRow', () => {
    it('应该验证有效的交易行', () => {
      const row: RawTransaction = {
        transactionDate: '2024-01-15 10:30:00',
        amount: -99.50,
        description: '星巴克咖啡',
        merchant: '星巴克',
      };

      const result = adapter.validateRow(row);

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('应该拒绝交易日期为空的行', () => {
      const row: RawTransaction = {
        transactionDate: '',
        amount: -99.50,
        description: '星巴克咖啡',
      };

      const result = adapter.validateRow(row);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('交易日期不能为空');
    });

    it('应该拒绝金额为零的行', () => {
      const row: RawTransaction = {
        transactionDate: '2024-01-15 10:30:00',
        amount: 0,
        description: '查询记录',
      };

      const result = adapter.validateRow(row);

      expect(result.isValid).toBe(false);
      expect(result.errors.join(';')).toContain('金额为零');
    });

    it('应该拒绝无效的日期格式', () => {
      const row: RawTransaction = {
        transactionDate: 'invalid-date',
        amount: -99.50,
        description: '测试',
      };

      const result = adapter.validateRow(row);

      expect(result.isValid).toBe(false);
      expect(result.errors.join(';')).toContain('无效的交易日期');
    });

    it('应该拒绝描述和商户都为空的行', () => {
      const row: RawTransaction = {
        transactionDate: '2024-01-15 10:30:00',
        amount: -99.50,
        description: '',
      };

      const result = adapter.validateRow(row);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('交易描述或商户名称不能为空');
    });
  });

  describe('sourceType', () => {
    it('应该返回正确的 sourceType', () => {
      expect(adapter.sourceType).toBe('alipay');
    });
  });
});
