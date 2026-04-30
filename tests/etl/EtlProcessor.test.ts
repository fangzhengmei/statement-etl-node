import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { EtlProcessor } from '../../src/etl';
import { SQLiteDatabase, TransactionDAO, ImportBatchDAO, ErrorLogDAO } from '../../src/database';
import { ClassificationRule } from '../../src/types';

describe('EtlProcessor', () => {
  let tempDbPath: string;
  let tempDir: string;

  beforeEach(() => {
    tempDir = os.tmpdir();
    tempDbPath = path.join(tempDir, `test_etl_${Date.now()}.db`);
  });

  afterEach(() => {
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  describe('基本 ETL 流程', () => {
    it('应该成功导入支付宝 CSV 文件', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克
2024-01-16 09:00:00,收入,500.00,工资收入,公司
2024-01-17 18:00:00,支出,¥159.00,超市购物,沃尔玛`;

      const csvFile = path.join(tempDir, `alipay_${Date.now()}.csv`);
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      try {
        const processor = new EtlProcessor({
          databasePath: tempDbPath,
          enableIdempotency: true,
          enableClassification: false,
        });

        const result = await processor.processFile(csvFile);

        expect(result.success).toBe(true);
        expect(result.totalRows).toBe(3);
        expect(result.successRows).toBe(3);
        expect(result.errorRows).toBe(0);

        const db = processor.getDatabase();
        const transactionDAO = new TransactionDAO(db);
        const transactions = transactionDAO.findByBatchId(result.importBatchId);

        expect(transactions).toHaveLength(3);
        expect(transactions[0]?.amount).toBe(-99.50);
        expect(transactions[1]?.amount).toBe(500.00);
        expect(transactions[2]?.amount).toBe(-159.00);

        processor.close();
      } finally {
        fs.unlinkSync(csvFile);
      }
    });

    it('应该成功导入微信支付 CSV 文件', async () => {
      const csvContent = `交易时间,交易类型,金额(元),支付方式,商品,交易对方
2024-01-15 18:45:30,扫码支付,¥59.80,零钱,便利店购物,全家便利店
2024-01-16 09:30:00,转账收入,2000.00,零钱,转账,朋友
2024-01-17 14:00:00,退款,¥99.00,零钱,退款,电商卖家`;

      const csvFile = path.join(tempDir, `wechat_${Date.now()}.csv`);
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      try {
        const processor = new EtlProcessor({
          databasePath: tempDbPath,
          enableIdempotency: true,
          enableClassification: false,
        });

        const result = await processor.processFile(csvFile);

        expect(result.success).toBe(true);
        expect(result.totalRows).toBe(3);
        expect(result.successRows).toBe(3);

        const db = processor.getDatabase();
        const transactionDAO = new TransactionDAO(db);
        const transactions = transactionDAO.findByBatchId(result.importBatchId);

        expect(transactions).toHaveLength(3);
        expect(transactions[0]?.amount).toBe(-59.80);
        expect(transactions[1]?.amount).toBe(2000.00);
        expect(transactions[2]?.amount).toBe(99.00);

        processor.close();
      } finally {
        fs.unlinkSync(csvFile);
      }
    });
  });

  describe('幂等导入', () => {
    it('不应该重复导入相同的文件', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克`;

      const csvFile = path.join(tempDir, `idempotent_${Date.now()}.csv`);
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      try {
        const processor = new EtlProcessor({
          databasePath: tempDbPath,
          enableIdempotency: true,
          enableClassification: false,
        });

        const result1 = await processor.processFile(csvFile);
        const batchId1 = result1.importBatchId;

        const result2 = await processor.processFile(csvFile);

        expect(result2.importBatchId).toBe(batchId1);

        const db = processor.getDatabase();
        const importBatchDAO = new ImportBatchDAO(db);
        const batch = importBatchDAO.findById(batchId1);

        expect(batch?.totalRows).toBe(1);

        const transactionDAO = new TransactionDAO(db);
        const transactions = transactionDAO.findByBatchId(batchId1);
        expect(transactions).toHaveLength(1);

        processor.close();
      } finally {
        fs.unlinkSync(csvFile);
      }
    });

    it('当禁用幂等性时应该允许重复导入', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克`;

      const csvFile = path.join(tempDir, `non_idempotent_${Date.now()}.csv`);
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      try {
        const processor = new EtlProcessor({
          databasePath: tempDbPath,
          enableIdempotency: false,
          enableClassification: false,
        });

        const result1 = await processor.processFile(csvFile);
        const result2 = await processor.processFile(csvFile);

        expect(result1.importBatchId).not.toBe(result2.importBatchId);
        expect(result1.totalRows).toBe(1);
        expect(result2.totalRows).toBe(1);

        processor.close();
      } finally {
        fs.unlinkSync(csvFile);
      }
    });
  });

  describe('错误行旁路', () => {
    it('应该将无效行记录到错误日志并继续处理有效行', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克
,,,"",
2024-01-16 09:00:00,收入,500.00,工资收入,公司
2024-01-17 18:00:00,支出,invalid_amount,超市购物,沃尔玛`;

      const csvFile = path.join(tempDir, `error_${Date.now()}.csv`);
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      try {
        const processor = new EtlProcessor({
          databasePath: tempDbPath,
          enableIdempotency: true,
          enableClassification: false,
        });

        const result = await processor.processFile(csvFile);

        expect(result.success).toBe(true);
        expect(result.totalRows).toBe(4);
        expect(result.successRows).toBe(2);
        expect(result.errorRows).toBe(2);
        expect(result.errors).toHaveLength(2);

        const db = processor.getDatabase();
        const errorLogDAO = new ErrorLogDAO(db);
        const errors = errorLogDAO.findByBatchId(result.importBatchId);

        expect(errors).toHaveLength(2);
        expect(errors[0]?.errorType).toBeDefined();
        expect(errors[1]?.errorType).toBeDefined();

        const transactionDAO = new TransactionDAO(db);
        const transactions = transactionDAO.findByBatchId(result.importBatchId);
        expect(transactions).toHaveLength(2);

        processor.close();
      } finally {
        fs.unlinkSync(csvFile);
      }
    });
  });

  describe('分类规则', () => {
    it('应该应用分类规则自动分类交易', async () => {
      const csvContent = `交易时间,收/支,交易金额,商品说明,交易对方
2024-01-15 10:30:00,支出,¥99.50,星巴克咖啡,星巴克
2024-01-16 12:00:00,支出,¥88.00,XX餐厅午餐,XX餐厅
2024-01-17 09:00:00,收入,5000.00,工资收入,公司`;

      const rules: ClassificationRule[] = [
        {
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
        },
        {
          id: 'rule_002',
          categoryId: 'cat_002',
          categoryName: '午餐',
          ruleType: 'keyword',
          conditions: [
            { field: 'description', operator: 'contains', value: '餐厅' },
            { field: 'description', operator: 'contains', value: '午餐' },
          ],
          priority: 15,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      const csvFile = path.join(tempDir, `classification_${Date.now()}.csv`);
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      try {
        const processor = new EtlProcessor({
          databasePath: tempDbPath,
          enableIdempotency: true,
          enableClassification: true,
          customRules: rules,
        });

        const result = await processor.processFile(csvFile);

        expect(result.success).toBe(true);
        expect(result.successRows).toBe(3);

        const db = processor.getDatabase();
        const transactionDAO = new TransactionDAO(db);
        const transactions = transactionDAO.findByBatchId(result.importBatchId);

        expect(transactions).toHaveLength(3);

        const starbucks = transactions.find(t => t.description.includes('星巴克'));
        const lunch = transactions.find(t => t.description.includes('午餐'));
        const salary = transactions.find(t => t.description.includes('工资'));

        expect(starbucks?.categoryName).toBe('餐饮');
        expect(lunch?.categoryName).toBe('午餐');
        expect(salary?.categoryName).toBeUndefined();

        processor.close();
      } finally {
        fs.unlinkSync(csvFile);
      }
    });
  });

  describe('批量处理', () => {
    it('应该成功处理大量交易', async () => {
      const rows: string[] = ['交易时间,收/支,交易金额,商品说明,交易对方'];
      
      for (let i = 1; i <= 100; i++) {
        const date = `2024-01-${String(i).padStart(2, '0')} 10:00:00`;
        const type = i % 2 === 0 ? '收入' : '支出';
        const amount = (i * 10.5).toFixed(2);
        const description = `交易${i}`;
        const merchant = `商户${i}`;
        
        rows.push(`${date},${type},¥${amount},${description},${merchant}`);
      }

      const csvContent = rows.join('\n');
      const csvFile = path.join(tempDir, `batch_${Date.now()}.csv`);
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      try {
        const processor = new EtlProcessor({
          databasePath: tempDbPath,
          enableIdempotency: true,
          enableClassification: false,
        });

        const result = await processor.processFile(csvFile);

        expect(result.success).toBe(true);
        expect(result.totalRows).toBe(100);
        expect(result.successRows).toBe(100);
        expect(result.errorRows).toBe(0);

        const db = processor.getDatabase();
        const transactionDAO = new TransactionDAO(db);
        const transactions = transactionDAO.findByBatchId(result.importBatchId);

        expect(transactions).toHaveLength(100);

        processor.close();
      } finally {
        fs.unlinkSync(csvFile);
      }
    });
  });
});
