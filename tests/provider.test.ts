import test from 'node:test'
import assert from 'node:assert/strict'
test('Vibed adapter uses sandbox host, idempotent checkout and rejects live responses',async t=>{
 const original=global.fetch
 process.env.VIBED_API_KEY='vbd_test_local_contract_only'
 const {vibed}=await import('../apps/api/provider')
 t.after(()=>{global.fetch=original;delete process.env.VIBED_API_KEY})
 let live=false
 global.fetch=async(url,init)=>{
  assert.equal(url,'https://vibed.cards/api/v1/payments')
  assert.equal(init?.method,'POST')
  assert.equal(init?.redirect,'error')
  assert.equal(new Headers(init?.headers).get('Idempotency-Key'),'order-1')
  return Response.json({livemode:live,id:'example'})
 }
 assert.equal((await vibed('/payments','order-1',{})).id,'example')
 live=true
 await assert.rejects(vibed('/payments','order-1',{}),/Unexpected mode/)
 await assert.rejects(vibed('https://example.org'))
})
