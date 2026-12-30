// Public data only. This test never signs, broadcasts, or records a receipt.
import assert from "node:assert/strict";
import { address } from "@solana/kit";
import { TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import bs58 from "bs58";
import { prepare } from "../apps/api/devnet";
import { devnetRpc, mint } from "../apps/api/rpc";

const sender = address(process.argv[2]);
const request = await prepare(sender, 1);
const accounts = [sender, request.source, request.destination];
const before = await devnetRpc("getMultipleAccounts", [
  accounts,
  { encoding: "base64", commitment: "confirmed" },
]);
const { value } = await devnetRpc("simulateTransaction", [
  request.wire,
  {
    encoding: "base64",
    sigVerify: false,
    commitment: "confirmed",
    minContextSlot: before.context.slot,
    accounts: { encoding: "base64", addresses: accounts },
  },
]);
assert.equal(value.err, null, "Devnet simulation failed");
function usdc(account: any, owner: string) {
  assert.equal(account.owner, TOKEN_PROGRAM_ADDRESS);
  const data = Buffer.from(account.data[0], "base64");
  assert.equal(bs58.encode(data.subarray(0, 32)), mint);
  assert.equal(bs58.encode(data.subarray(32, 64)), owner);
  return data.readBigUInt64LE(64);
}
const sent = usdc(before.value[1], sender) - usdc(value.accounts[1], sender);
const received =
  usdc(value.accounts[2], request.recipient) -
  (before.value[2] ? usdc(before.value[2], request.recipient) : 0n);
assert.equal(sent, 10000n);
assert.equal(received, sent);
const cost = before.value[0].lamports - value.accounts[0].lamports;
const deposit = value.accounts[2].lamports - (before.value[2]?.lamports ?? 0);
assert.ok(cost >= deposit && deposit >= 0);
console.log("PASS unsigned Devnet simulation. No transaction broadcast.");
console.log({
  testUSDC: Number(sent) / 1e6,
  accountDepositSOL: deposit / 1e9,
  feeSOL: (cost - deposit) / 1e9,
  totalTestSOL: cost / 1e9,
});
