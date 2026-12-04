// supabase/migrations/*.sql 을 이름순으로 한 번씩 적용해요.
// 실행: npm run db:migrate   (.env.local 의 SUPABASE_DB_URL 사용)
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL 이 비어 있어요. .env.local 을 확인해 주세요.");
  process.exit(1);
}

const dir = path.resolve("supabase/migrations");
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

try {
  await client.connect();
  // API로 노출되지 않는 별도 스키마에 적용 기록을 남겨요.
  await client.query(`
    create schema if not exists private;
    create table if not exists private.schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const { rows } = await client.query("select name from private.schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    process.stdout.write(`적용 중: ${file} ... `);
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into private.schema_migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log("완료");
      count++;
    } catch (err) {
      await client.query("rollback");
      console.log("실패");
      throw err;
    }
  }
  console.log(count ? `${count}개 마이그레이션을 적용했어요.` : "새로 적용할 마이그레이션이 없어요.");
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
