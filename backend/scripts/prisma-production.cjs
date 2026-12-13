// Prisma 5: run migration commands on a direct or session connection, independently
// of the pooled runtime DATABASE_URL. Never invokes migrate dev/reset or db push.
const path = require('path');
const {spawnSync} = require('child_process');
require('dotenv').config({path:path.resolve(__dirname,'../.env')});
const action=process.argv[2];
if (!['deploy','status'].includes(action)) throw Error('Only deploy and status are supported');
const target=process.env.DIRECT_URL || process.env.DATABASE_URL;
let url;
try {url=new URL(target);} catch {throw Error('Configure DIRECT_URL or DATABASE_URL for PostgreSQL migrations');}
if (!['postgres:','postgresql:'].includes(url.protocol) || url.port==='6543' || url.searchParams.get('pgbouncer')==='true') {
  throw Error('Migrations require a direct or session PostgreSQL connection, not a transaction pooler');
}
const result=spawnSync(process.execPath,[require.resolve('prisma/build/index.js'),'migrate',action],{
  cwd:path.resolve(__dirname,'..'),env:{...process.env,DATABASE_URL:target},stdio:'inherit',windowsHide:true,
});
if (result.error) throw Error('Unable to launch Prisma CLI');
process.exitCode=result.status ?? 1;
