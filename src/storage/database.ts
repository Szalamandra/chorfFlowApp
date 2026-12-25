export type SqlValue = string | number | null;

/** What the repositories need from SQLite. The app uses expo-sqlite, and the tests use Node's own. */
export interface SqlConnection {
  exec(sql: string): Promise<void>;
  run(sql: string, values?: SqlValue[]): Promise<void>;
  all<Row>(sql: string, values?: SqlValue[]): Promise<Row[]>;
}

/**
 * Runs database work one job at a time. Each job is all or nothing: if it fails, its changes are undone.
 * Don't start another transaction from inside a job, because it would wait for itself.
 */
export class Database {
  private last: Promise<unknown> = Promise.resolve();

  constructor(private readonly connection: SqlConnection) {}

  transaction<Result>(job: (sql: SqlConnection) => Promise<Result>): Promise<Result> {
    const result = this.last.then(async () => {
      await this.connection.exec('BEGIN IMMEDIATE');
      try {
        const value = await job(this.connection);
        await this.connection.exec('COMMIT');
        return value;
      } catch (error) {
        await this.connection.exec('ROLLBACK').catch(() => {});
        throw error;
      }
    });
    // A failed job is reported to its caller and must not block the next one.
    this.last = result.catch(() => {});
    return result;
  }
}
