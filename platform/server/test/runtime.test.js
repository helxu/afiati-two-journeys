import test from 'node:test';
import assert from 'node:assert/strict';
import { stagingRuntimeOptions, assertRuntimePrivileges, bootstrapFirstAdmin } from '../src/runtime.js';

const safeEnv = {
  APP_ENV:'staging',NODE_ENV:'production',AFIATI_ENABLE_POSTGRES_STAGING:'true',
  DEMO_MODE:'false',SEED_DEMO:'false',AUTO_SLOTS_DAYS:'0',RATE_LIMIT_ENABLED:'true',
  DATABASE_URL:'postgresql://runtime:synthetic@example.invalid:5432/postgres',
};

test('staging startup requires explicit secure settings; production stays blocked', () => {
  assert.equal(stagingRuntimeOptions(safeEnv).max,5);
  for(const [key,value] of Object.entries({
    APP_ENV:'production',NODE_ENV:'development',AFIATI_ENABLE_POSTGRES_STAGING:'false',
    DEMO_MODE:'true',SEED_DEMO:'true',AUTO_SLOTS_DAYS:'3',RATE_LIMIT_ENABLED:'false',
    DATABASE_URL:'',AFIATI_TEST_DATABASE_URL:'postgresql://localhost/afiati_test',
  })) assert.throws(()=>stagingRuntimeOptions({...safeEnv,[key]:value}));
  assert.throws(()=>stagingRuntimeOptions({}));
});

test('runtime privilege check rejects owner, elevated role and modified audit or ledger grants', async () => {
  const baseline={login:'runtime',session_login:'runtime',member:true,elevated:false,
    schema_create:false,owns_objects:false,audit_change:false,ledger_change:false};
  const mock=patch=>({ready:async()=>true,query:async()=>({rows:[{...baseline,...patch}]})});
  await assertRuntimePrivileges(mock({}));
  for(const patch of [{member:false},{elevated:true},{schema_create:true},{owns_objects:true},
    {audit_change:true},{ledger_change:true},{login:'afiati_app'},{session_login:'owner'}]) {
    await assert.rejects(assertRuntimePrivileges(mock(patch)),/restricted login/);
  }
  await assert.rejects(assertRuntimePrivileges({ready:async()=>false}),/ledger/);
});

test('first admin refuses weak or missing credentials before touching the database', async () => {
  await assert.rejects(bootstrapFirstAdmin({}, {phone:'777000001',name:'Test admin',password:'weak1'}),/Invalid first-admin/);
});
