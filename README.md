# COP Agona Ahanta CMS

A tenant-aware React, TypeScript, PostgreSQL, and Vercel application.

## Requirements

- Node.js 22+
- PostgreSQL 15+
- Cloudflare R2
- Vercel account for deployment

## Local setup

1. Copy `.env.example` to `.env`.
2. Configure the single PostgreSQL/Neon database URL.
3. Generate keys:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Set `SESSION_SECRET` to the second generated value.

4. Create the database schema. Run the single [`database.sql`](./database.sql) file in the PostgreSQL/Neon SQL editor, or apply it with:

```powershell
npm install
npm run db:migrate
```

5. Bootstrap a church and its initial administrator. Set `CHURCH_NAME`, `CHURCH_SLUG`, `ADMIN_USERNAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`, then run:

```powershell
npm run db:bootstrap
```

For each additional church, set its own church name and slug plus an admin username and email, then run `npm run db:bootstrap` again. Accounts are unique within each church, so the same username or email may be used by members of different churches. Each church gets a separate tenant schema and appears in the sign-in/sign-up/password-reset church selector. Existing active churches receive schema updates when `npm run db:migrate` is run.

6. Start the application:

```powershell
npm run dev
```

## Commands

- `npm run dev` - start the Vite server
- `npm run build` - typecheck and build for production
- `npm run test` - run TypeScript tests
- `npm run db:migrate` - apply the single `database.sql` schema file
- `npm run db:bootstrap` - create the initial church and administrator

## External integrations

Configure SMTP variables for password-reset email, Moolre variables for giving payments, Firebase credentials for FCM delivery, and R2 variables for media uploads.

The initial `database.sql` creates the central tables in `public` and the default tenant tables in `tenant_cop-agona-ahanta`. `npm run db:bootstrap` uses the tenant template in that same SQL file to provision additional church schemas. API pools set `search_path` after connecting so central queries use `public` and tenant queries use the signed-in user's church schema.

Never commit `.env`, database credentials, API secrets, webhook secrets, or service-account credentials.
