import type { Sql } from "./db";
import type { ApplyResult, Store } from "./ilcheck-api";
export function makeStore(sql: Sql): Store {
  return {
    async get(key) {
      // One snapshot statement; priority of a canonical id over a legacy slug.
      const rows = await sql.query<{ list: unknown }>(`
        SELECT jsonb_build_object('id',l.id,'title',l.title,'kind',l.kind,'slug',l.slug,
          'groupByAisle',l.group_by_aisle,'items',coalesce((
            SELECT jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'aisle',i.aisle,
              'qty',i.qty,'unit',i.unit,'checked',i.checked,'position',i.position)
              ORDER BY i.position,i.id) FROM items i WHERE i.list_id=l.id
          ),'[]'::jsonb)) AS list
        FROM lists l WHERE l.id=$1 OR l.slug=$1 ORDER BY (l.id=$1) DESC LIMIT 1`,[key]);
      return rows[0]?.list ?? null;
    },
    async create(key,opId,title,kind) {
      const rows=await sql.query<{ ok: boolean }>("SELECT ilcheck_create($1,$2,$3,$4) AS ok",[key,opId,title,kind]);
      return rows[0]?.ok === true;
    },
    async apply(key,opId,operation) {
      const rows=await sql.query<{ result: ApplyResult }>("SELECT ilcheck_apply($1,$2,$3::jsonb) AS result",[key,opId,JSON.stringify(operation)]);
      return rows[0]?.result ?? "missing";
    }
  };
}
