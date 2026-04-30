import { Category } from '../types';
import { BaseDAO } from './BaseDAO';
import { SQLiteDatabase } from './Database';
import { v4 as uuidv4 } from 'uuid';

export class CategoryDAO extends BaseDAO {
  constructor(db: SQLiteDatabase) {
    super(db);
  }

  create(category: Omit<Category, 'id' | 'createdAt' | 'updatedAt'>): Category {
    const id = uuidv4();
    const now = new Date();
    
    const rawDb = this.db.getRawDb();
    rawDb.prepare(`
      INSERT INTO categories (
        id, name, parent_id, color, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      id,
      category.name,
      category.parentId,
      category.color,
      this.formatDate(now),
      this.formatDate(now)
    );

    return {
      ...category,
      id,
      createdAt: now,
      updatedAt: now,
    } as Category;
  }

  findById(id: string): Category | null {
    const rawDb = this.db.getRawDb();
    const row = rawDb.prepare(`
      SELECT * FROM categories WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.mapRowToCategory(row);
  }

  findByName(name: string): Category | null {
    const rawDb = this.db.getRawDb();
    const row = rawDb.prepare(`
      SELECT * FROM categories WHERE name = ?
    `).get(name) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.mapRowToCategory(row);
  }

  findAll(): Category[] {
    const rawDb = this.db.getRawDb();
    const rows = rawDb.prepare(`
      SELECT * FROM categories ORDER BY name ASC
    `).all() as Record<string, unknown>[];
    return rows.map(row => this.mapRowToCategory(row));
  }

  private mapRowToCategory(row: Record<string, unknown>): Category {
    return {
      id: row.id as string,
      name: row.name as string,
      parentId: row.parent_id as string | undefined,
      color: row.color as string | undefined,
      createdAt: this.parseDate(row.created_at as string) as Date,
      updatedAt: this.parseDate(row.updated_at as string) as Date,
    };
  }
}
