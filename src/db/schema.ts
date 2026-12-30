import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface ExtractedTableData {
  headers: string[];
  rows: string[][];
}

export interface ExtractedVocabItem {
  spanish: string;
  persian: string;
  note?: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email'),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const documentAnalyses = pgTable(
  'document_analyses',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull(),
    title: text('title').notNull(),
    documentType: text('document_type').notNull().default('عمومی'),
    cefrEstimate: text('cefr_estimate').notNull().default('A2'),
    summaryFa: text('summary_fa').notNull(),
    keyPoints: jsonb('key_points').$type<string[]>().notNull().default([]),
    extractedData: jsonb('extracted_data').$type<ExtractedTableData>(),
    vocabulary: jsonb('vocabulary').$type<ExtractedVocabItem[]>().notNull().default([]),
    extractedTextExcerpt: text('extracted_text_excerpt').notNull().default(''),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('document_analyses_user_created_idx').on(table.userId, table.createdAt)]
);

export const documentQuestions = pgTable(
  'document_questions',
  {
    id: serial('id').primaryKey(),
    analysisId: integer('analysis_id')
      .notNull()
      .references(() => documentAnalyses.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    answer: text('answer').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('document_questions_analysis_idx').on(table.analysisId, table.createdAt)]
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    entityName: text('entity_name').notNull(),
    action: text('action').notNull(),
    details: text('details').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('activity_logs_user_created_idx').on(table.userId, table.createdAt)]
);
