import { WechatAdapter } from '../../src/adapters';
import { RawTransaction } from '../../src/types';

describe('WechatAdapter', () => {
  let adapter: WechatAdapter;

  beforeEach(() => {
    adapter = new WechatAdapter();
  });

  describe('detect', () => {
    it('应该识别包含微信关键字的表头', () => {
      const headers = ['交易时间', '交易类型', '金额(元)', '支付方式', '商品'];
      expect(adapter.detect(headers)).toBe(true);
    });

    it('不应该识别包含"收/支"的支付宝格式', () => {
      const headers = ['交易时间', '收/支', '交易金额', '商品说明'];
      expect(adapter.detect(headers)).toBe(false);
    });
  });

  describe('parseRow', () => {
    it('应该正确解析扫码支付交易', () => {
      const row: Record<string, string> = {
        '交易时间': '2024-01-15 18:45:30',
        '交易类型': '扫码支付',
        '金额(元)': '¥59.80',
        '支付方式': '零钱',
        '商品': '便利店购物',
        '交易对方': '全家便利店',
        '交易单号': '4200001234567890123456789012',
      };

      const result = adapter.parseRow(row);

      expect(result.transactionDate).toBe('2024-01-15 18:45:30');
      expect(result.amount).toBe(-59.80);
      expect(result.description).toBe('便利店购物');
      expect(result.merchant).toBe('全家便利店');
      expect(result.uniqueKey).toContain('wechat_');
    });

    it('应该正确解析收入交易', () => {
      const row: Record<string, string> = {
        '交易时间': '2024-01-16 09:30:00',
        '交易类型': '转账收入',
        '金额(元)': '2000.00',
        '支付方式': '零钱',
        '商品': '转账',
        '交易对方': '朋友',
      };

      const result = adapter.parseRow(row);

      expect(result.amount).toBe(2000.00);
    });

    it('应该正确解析退款交易', () => {
      const row: Record<string, string> = {
        '交易时间': '2024-01-17 14:00:00',
        '交易类型': '退款',
        '金额(元)': '99.00',
        '支付方式': '零钱',
        '商品': '退款',
        '交易对方': '电商卖家',
      };

      const result = adapter.parseRow(row);

      expect(result.amount).toBe(99.00);
    });
  });

  describe('validateRow', () => {
    it('应该验证有效的交易行', () => {
      const row: RawTransaction = {
        transactionDate: '2024-01-15 18:45:30',
        amount: -59.80,
        description: '便利店购物',
        merchant: '全家便利店',
      };

      const result = adapter.validateRow(row);

      expect(result.isValid).toBe(true);
    });

    it('应该拒绝金额为零的行', () => {
      const row: RawTransaction = {
        transactionDate: '2024-01-15 18:45:30',
        amount: 0,
        description: '查询',
      };

      const result = adapter.validateRow(row);

      expect(result.isValid).toBe(false);
    });
  });

  describe('sourceType', () => {
    it('应该返回正确的 sourceType', () => {
      expect(adapter.sourceType).toBe('wechat');
    });
  });
});
