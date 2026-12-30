import {transaction,inspectTransfer} from '../apps/api/rpc'
import assert from 'node:assert/strict'
// Historical third-party public transaction. Only a parser check, never used as a customer payment.
const signature='2mjdn5XgpfMEVJJwCGtoADg8enWfRgUpgxL9QCfKh9Ce1JD5XEuZyq5xfaBaTDTXJmG4NDV5TJwZxf3xYkoTmRd4'
const result=await transaction(signature,tx=>{
 const ix=tx.transaction.message.instructions.at(-1).parsed.info
 const idx=tx.transaction.message.accountKeys.findIndex((k:any)=>k.pubkey===ix.destination)
 process.env.DEVNET_RECIPIENT_OWNER=tx.meta.postTokenBalances.find((b:any)=>b.accountIndex===idx).owner
 assert.equal(inspectTransfer(tx,ix.authority,ix.destination,'999999'),'Transfer mismatch')
 return inspectTransfer(tx,ix.authority,ix.destination,'1000000')
})
assert.equal(result,'Verified Devnet USDC transfer')
console.log('PASS historical Devnet transfer, wrong amount rejected')
