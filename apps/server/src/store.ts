import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { canonical, GENESIS, sha256 } from '../../../packages/core/canonical';
import type { LedgerRow, RecordPayload } from '../../../packages/core/types';
export class Store {
  db: DatabaseSync;
  constructor(filename: string) {
    if (filename !== ':memory:') mkdirSync(path.dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS ledger(sequence INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,idempotency_key TEXT NOT NULL UNIQUE,payload TEXT NOT NULL,prev_hash TEXT NOT NULL,row_hash TEXT NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS rulesets(hash TEXT PRIMARY KEY,yaml TEXT NOT NULL,config TEXT NOT NULL,engine_version TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT,'Append-only ledger'); END;
 CREATE TRIGGER IF NOT EXISTS ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT,'Append-only ledger'); END;`);
  }
  rows(): LedgerRow[] {
    return (
      this.db.prepare('SELECT * FROM ledger ORDER BY sequence').all() as Record<string, unknown>[]
    ).map((r) => ({
      sequence: Number(r.sequence),
      payload: JSON.parse(String(r.payload)),
      prevHash: String(r.prev_hash),
      rowHash: String(r.row_hash),
    }));
  }
  active() {
    const rows = this.rows();
    const retracted = new Set(
      rows.filter((r) => r.payload.type === 'RETRACT').map((r) => r.payload.targetId),
    );
    return rows
      .filter((r) => r.payload.type === 'DISPENSE')
      .map((r) => ({ ...r, retracted: retracted.has(r.payload.id) }));
  }
  byKey(key: string) {
    return this.rows().find((r) => r.payload.idempotencyKey === key);
  }
  append(payload: RecordPayload): LedgerRow {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const old = this.byKey(payload.idempotencyKey);
      if (old) {
        this.db.exec('COMMIT');
        return old;
      }
      const last = this.db
        .prepare('SELECT row_hash FROM ledger ORDER BY sequence DESC LIMIT 1')
        .get() as { row_hash: string } | undefined;
      const prevHash = last?.row_hash ?? GENESIS;
      const rowHash = sha256(canonical(payload) + prevHash);
      const result = this.db
        .prepare(
          'INSERT INTO ledger(id,idempotency_key,payload,prev_hash,row_hash) VALUES (?,?,?,?,?)',
        )
        .run(payload.id, payload.idempotencyKey, canonical(payload), prevHash, rowHash);
      this.db.exec('COMMIT');
      return { sequence: Number(result.lastInsertRowid), payload, prevHash, rowHash };
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  verify() {
    let prev = GENESIS;
    const rows = this.rows();
    for (const r of rows) {
      if (r.prevHash !== prev || r.rowHash !== sha256(canonical(r.payload) + prev))
        return { valid: false, height: rows.length, firstDivergence: r.sequence, head: prev };
      prev = r.rowHash;
    }
    return { valid: true, height: rows.length, firstDivergence: null, head: prev };
  }
  close() {
    this.db.close();
  }
}
