import { Pool } from "pg";

type ChurchDatabase = {
  id: string;
  slug: string;
  name: string;
};

const tenantPoolCache = new Map<string, Pool>();
let central: Pool | undefined;

export function getCentralPool(): Pool {
  if (central) return central;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  central = new Pool({
    connectionString,
    onConnect: async (client) => {
      await client.query("SET search_path TO public");
    },
    max: 3,
    idleTimeoutMillis: 10_000,
  });
  return central;
}

async function findChurch(slug: string): Promise<ChurchDatabase> {
  const result = await getCentralPool().query<ChurchDatabase>(
    `SELECT id, slug, name
       FROM churches
      WHERE slug = $1 AND is_active = TRUE`,
    [slug],
  );
  const church = result.rows[0];
  if (!church) throw new NotFoundError("Church not found.");
  return church;
}

export async function getTenantContext(slug: string): Promise<{ church: ChurchDatabase; pool: Pool }> {
  const church = await findChurch(slug);
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) throw new Error("Invalid church slug.");

  let pool = tenantPoolCache.get(slug);
  if (!pool) {
    if (tenantPoolCache.size >= 8) {
      const oldest = tenantPoolCache.keys().next().value as string | undefined;
      if (oldest) {
        const oldPool = tenantPoolCache.get(oldest);
        tenantPoolCache.delete(oldest);
        await oldPool?.end();
      }
    }
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      onConnect: async (client) => {
        await client.query(`SET search_path TO "tenant_${slug}", public`);
      },
      max: 2,
      idleTimeoutMillis: 10_000,
    });
    tenantPoolCache.set(slug, pool);
  }

  return { church, pool };
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}
