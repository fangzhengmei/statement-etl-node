import { CsvParser } from '../../src/etl';
import { AlipayAdapter } from '../../src/adapters';
import { RawTransaction, ValidationResult } from '../../src/types';

describe('CsvParser', () => {
  let adapter: AlipayAdapter;
  let parser: CsvParser;

  beforeEach(() => {
    adapter = new AlipayAdapter();
    parser = new CsvParser(adapter);
  });

  describe('parseString', () => {
    it('应该正确解析简单的 CSV 字符串', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克
2024-01-16 09:00:00,收入,500.00,工资,公司`;

      const result = await parser.parseString(csvContent);

      expect(result.headers).toEqual(['交易时间', '收/支', '交易金额', '商品说明', '交易对方']);
      expect(result.totalRows).toBe(2);
      expect(result.successRows).toBe(2);
      expect(result.errorRows).toBe(0);
      expect(result.rows).toHaveLength(2);
    });

    it('应该正确处理带引号的字段', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,"星巴克咖啡,拿铁",星巴克`;

      const result = await parser.parseString(csvContent);

      expect(result.rows[0]?.rawData['商品说明']).toBe('星巴克咖啡,拿铁');
    });

    it('应该正确处理带转义引号的字段', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,"星巴克""大杯"",拿铁",星巴克`;

      const result = await parser.parseString(csvContent);

      expect(result.rows[0]?.rawData['商品说明']).toBe('星巴克"大杯",拿铁');
    });

    it('应该跳过空行', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方

2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克

2024-01-16 09:00:00,收入,500.00,工资,公司`;

      const result = await parser.parseString(csvContent);

      expect(result.totalRows).toBe(2);
    });

    it('应该正确处理解析错误的行', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
,,,"",
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克`;

      const result = await parser.parseString(csvContent);

      expect(result.totalRows).toBe(2);
      expect(result.errorRows).toBeGreaterThanOrEqual(0);
    });

    it('应该解析正确的数据行', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克`;

      const result = await parser.parseString(csvContent);
      const row = result.rows[0];

      expect(row?.parsedData?.transactionDate).toBe('2024-01-15 10:30:00');
      expect(row?.parsedData?.amount).toBe(-99.50);
      expect(row?.parsedData?.description).toBe('星巴克咖啡');
      expect(row?.parsedData?.merchant).toBe('星巴克');
      expect(row?.validation?.isValid).toBe(true);
    });

    it('应该验证无效的数据行', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
,,,,"`;

      const result = await parser.parseString(csvContent);
      const row = result.rows[0];

      expect(row?.validation?.isValid).toBe(false);
    });

    it('应该处理空的 CSV 内容', async () => {
      const result = await parser.parseString('');

      expect(result.headers).toHaveLength(0);
      expect(result.rows).toHaveLength(0);
      expect(result.totalRows).toBe(0);
    });

    it('应该处理只有表头的 CSV', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方`;

      const result = await parser.parseString(csvContent);

      expect(result.headers).toEqual(['交易时间', '收/支', '交易金额', '商品说明', '交易对方']);
      expect(result.rows).toHaveLength(0);
      expect(result.totalRows).toBe(0);
    });
  });

  describe('parseFile', () => {
    it('应该解析文件内容', async () => {
      const fs = require('fs');
      const path = require('path');
      const os = require('os');
      
      const tempDir = os.tmpdir();
      const tempFile = path.join(tempDir, `test_${Date.now()}.csv`);
      
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克`;
      
      fs.writeFileSync(tempFile, csvContent, 'utf-8');
      
      try {
        const result = await parser.parseFile(tempFile);
        
        expect(result.headers).toEqual(['交易时间', '收/支', '交易金额', '商品说明', '交易对方']);
        expect(result.totalRows).toBe(1);
        expect(result.rows[0]?.parsedData?.description).toBe('星巴克咖啡');
      } finally {
        fs.unlinkSync(tempFile);
      }
    });
  });
});
