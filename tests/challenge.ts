import {generateKeyPairSync,sign} from 'node:crypto'
import bs58 from 'bs58'
const {publicKey,privateKey}=generateKeyPairSync('ed25519')
console.log(JSON.stringify({address:bs58.encode(publicKey.export({type:'spki',format:'der'}).subarray(-32)),signature:bs58.encode(sign(null,Buffer.from(process.argv[2]),privateKey))}))
