import type { Sql } from "./db";
import type { VaultStore, WriteResult } from "./ilcheck-vault-api.ts";
import type { LogEntry, Envelope } from "./ilcheck-vault-wire.ts";

export function makeVaultStore(sql: Pick<Sql, "query">): VaultStore {
  const write = async (action: "create" | "append", key: string, op: Envelope): Promise<WriteResult> => {
    const statement = action === "create"
      ? "SELECT ilcheck_vault_create($1,$2,$3,$4) AS result"
      : "SELECT ilcheck_vault_append($1,$2,$3,$4) AS result";
    const rows = await sql.query<{result: WriteResult}>(statement, [key, op.opId, op.nonce, op.cipher]);
    if (!rows[0]) throw Error("Vault write returned no result");
    return rows[0].result;
  };
  return {
    async get(key) {
      // Parent creation and seq1 are atomic, and seq is capped at SQL level.
      const rows = await sql.query<LogEntry>(`
        SELECT seq, op_id AS "opId", nonce, cipher
          FROM ilcheck_vault_ops WHERE list_id=$1 ORDER BY seq`, [key]);
      return rows.length ? rows : null;
    },
    create: (key, op) => write("create", key, op),
    append: (key, op) => write("append", key, op),
  };
}
