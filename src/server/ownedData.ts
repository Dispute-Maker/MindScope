import { ObjectId, type Db } from 'mongodb';
import type { AssessmentAnswers, ReflectionReportSummary } from '../lib/assessmentData.ts';

const WELLNESS_RECORDS_COLLECTION = 'mindscopeWellnessRecords';

export interface WellnessRecord {
  _id: ObjectId;
  userId: ObjectId;
  answers: AssessmentAnswers;
  reflection: ReflectionReportSummary;
  createdAt: Date;
}

let indexesPromise: Promise<string> | null = null;

async function ensureIndexes(db: Db): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = db
      .collection<WellnessRecord>(WELLNESS_RECORDS_COLLECTION)
      .createIndex({ userId: 1, createdAt: -1 }, { name: 'wellness_owner_created_desc' });
  }

  try {
    await indexesPromise;
  } catch (error) {
    indexesPromise = null;
    throw error;
  }
}

function collection(db: Db) {
  return db.collection<WellnessRecord>(WELLNESS_RECORDS_COLLECTION);
}

export async function saveWellnessRecord(
  db: Db,
  userId: ObjectId,
  answers: AssessmentAnswers,
  reflection: ReflectionReportSummary
): Promise<WellnessRecord> {
  await ensureIndexes(db);
  const record: WellnessRecord = {
    _id: new ObjectId(),
    userId,
    answers,
    reflection,
    createdAt: new Date(),
  };
  await collection(db).insertOne(record);
  return record;
}

export async function listWellnessRecords(db: Db, userId: ObjectId): Promise<WellnessRecord[]> {
  await ensureIndexes(db);
  return collection(db).find({ userId }).sort({ createdAt: -1, _id: -1 }).limit(100).toArray();
}

export async function findWellnessRecord(
  db: Db,
  userId: ObjectId,
  id: string
): Promise<WellnessRecord | null> {
  if (!/^[a-f\d]{24}$/i.test(id)) return null;
  await ensureIndexes(db);
  return collection(db).findOne({ _id: new ObjectId(id), userId });
}

export function wellnessRecordSummary(record: WellnessRecord) {
  return {
    id: record._id.toHexString(),
    createdAt: record.createdAt.toISOString(),
    reflection: record.reflection,
  };
}

export function wellnessAssessmentSummary(record: WellnessRecord) {
  return {
    id: record._id.toHexString(),
    createdAt: record.createdAt.toISOString(),
    answers: record.answers,
  };
}
