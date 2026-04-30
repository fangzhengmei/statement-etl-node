import { ClassificationRule, RuleCondition } from '../types';
import { BaseDAO } from './BaseDAO';
import { SQLiteDatabase } from './Database';
import { v4 as uuidv4 } from 'uuid';

export class ClassificationRuleDAO extends BaseDAO {
  constructor(db: SQLiteDatabase) {
    super(db);
  }

  create(rule: Omit<ClassificationRule, 'id' | 'createdAt' | 'updatedAt'>): ClassificationRule {
    const id = uuidv4();
    const now = new Date();
    
    const rawDb = this.db.getRawDb();
    rawDb.prepare(`
      INSERT INTO classification_rules (
        id, category_id, category_name, rule_type, conditions, priority, is_active,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      rule.categoryId,
      rule.categoryName,
      rule.ruleType,
      this.formatJson(rule.conditions),
      rule.priority,
      this.formatBoolean(rule.isActive),
      this.formatDate(now),
      this.formatDate(now)
    );

    return {
      ...rule,
      id,
      createdAt: now,
      updatedAt: now,
    } as ClassificationRule;
  }

  findById(id: string): ClassificationRule | null {
    const rawDb = this.db.getRawDb();
    const row = rawDb.prepare(`
      SELECT * FROM classification_rules WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.mapRowToClassificationRule(row);
  }

  findAllActive(): ClassificationRule[] {
    const rawDb = this.db.getRawDb();
    const rows = rawDb.prepare(`
      SELECT * FROM classification_rules 
      WHERE is_active = 1 
      ORDER BY priority DESC
    `).all() as Record<string, unknown>[];
    return rows.map(row => this.mapRowToClassificationRule(row));
  }

  findAll(): ClassificationRule[] {
    const rawDb = this.db.getRawDb();
    const rows = rawDb.prepare(`
      SELECT * FROM classification_rules 
      ORDER BY priority DESC
    `).all() as Record<string, unknown>[];
    return rows.map(row => this.mapRowToClassificationRule(row));
  }

  update(rule: ClassificationRule): ClassificationRule {
    const now = new Date();
    const rawDb = this.db.getRawDb();
    
    rawDb.prepare(`
      UPDATE classification_rules SET
        category_id = ?,
        category_name = ?,
        rule_type = ?,
        conditions = ?,
        priority = ?,
        is_active = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      rule.categoryId,
      rule.categoryName,
      rule.ruleType,
      this.formatJson(rule.conditions),
      rule.priority,
      this.formatBoolean(rule.isActive),
      this.formatDate(now),
      rule.id
    );

    return {
      ...rule,
      updatedAt: now,
    };
  }

  private mapRowToClassificationRule(row: Record<string, unknown>): ClassificationRule {
    return {
      id: row.id as string,
      categoryId: row.category_id as string,
      categoryName: row.category_name as string,
      ruleType: row.rule_type as 'keyword' | 'amount_range' | 'merchant' | 'description_contains',
      conditions: this.parseJson<RuleCondition[]>(row.conditions as string) ?? [],
      priority: row.priority as number,
      isActive: this.parseBoolean(row.is_active as number),
      createdAt: this.parseDate(row.created_at as string) as Date,
      updatedAt: this.parseDate(row.updated_at as string) as Date,
    };
  }
}
