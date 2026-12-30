import test from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { randomBytes } from "node:crypto";
import {
  getTransactionDecoder,
  getCompiledTransactionMessageDecoder,
  address,
} from "@solana/kit";
import {
  TOKEN_PROGRAM_ADDRESS,
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
} from "@solana-program/token";
import { prepare, checkIntent } from "../apps/api/devnet";
import { mint } from "../apps/api/rpc";
test("Devnet request binds the signed transfer to one wallet, reference, amount, blockhash and recipient", async () => {
  const key = () => bs58.encode(randomBytes(32));
  const wallet = key(),
    source = key(),
    recipient = key(),
    destination = key(),
    blockhash = key();
  process.env.DEVNET_RECIPIENT_OWNER = recipient;
  process.env.DEVNET_TEST_RECIPIENT = destination;
  const rpc = async (method: string, params: unknown[]) => {
    const owner = params[0];
    if (method === "getLatestBlockhash")
      return { value: { blockhash, lastValidBlockHeight: 100 } };
    assert.equal(method, "getTokenAccountsByOwner");
    return {
      value: [
        {
          pubkey: owner === wallet ? source : destination,
          account: {
            owner: TOKEN_PROGRAM_ADDRESS,
            data: {
              parsed: {
                info: {
                  owner,
                  state: "initialized",
                  mint,
                  tokenAmount: { amount: "2000000", decimals: 6 },
                },
              },
            },
          },
        },
      ],
    };
  };
  await assert.rejects(prepare(wallet, 300, rpc), /enough/);
  await assert.rejects(prepare(recipient, 100, rpc), /separate/);
  const intent = await prepare(wallet, 100, rpc);
  const tx = getTransactionDecoder().decode(Buffer.from(intent.wire, "base64"));
  assert.equal(tx.signatures[wallet as keyof typeof tx.signatures], null);
  const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  assert.equal(msg.version, "legacy");
  assert.equal(msg.staticAccounts[0], wallet);
  assert.equal(msg.instructions.length, 2);
  assert.equal(
    new TextDecoder().decode(msg.instructions[0].data),
    "Feex Devnet " + intent.id,
  );
  assert.equal(
    msg.staticAccounts[msg.instructions[1].programAddressIndex],
    TOKEN_PROGRAM_ADDRESS,
  );
  assert.deepEqual(
    Array.from(msg.instructions[1].data!),
    [12, 64, 66, 15, 0, 0, 0, 0, 0, 6],
  );
  const balances = (src: string, dst: string) =>
    [wallet, recipient].map((owner, i) => ({
      accountIndex: i + 1,
      mint,
      owner,
      uiTokenAmount: { decimals: 6, amount: i ? dst : src },
    }));
  const record = {
    blockTime: Math.floor(Date.now() / 1000),
    meta: {
      err: null,
      preTokenBalances: balances("2000000", "0"),
      postTokenBalances: balances("1000000", "1000000"),
    },
    transaction: {
      message: {
        accountKeys: [
          { pubkey: wallet, signer: true },
          { pubkey: source },
          { pubkey: destination },
        ],
        recentBlockhash: blockhash,
        instructions: [
          {
            programId: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
            parsed: "Feex Devnet " + intent.id,
          },
          {
            programId: TOKEN_PROGRAM_ADDRESS,
            parsed: {
              type: "transferChecked",
              info: {
                source,
                destination,
                mint,
                authority: wallet,
                tokenAmount: { decimals: 6, amount: "1000000" },
              },
            },
          },
        ],
      },
    },
  };
  const pass = "Verified Devnet USDC transfer";
  assert.equal(checkIntent(record, intent), pass);
  const prefix = ["3qi1MbrtkR83", "Fj2Eoy"].map((data) => ({
    programId: "ComputeBudget111111111111111111111111111111",
    accounts: [],
    data,
  }));
  const withBudget = structuredClone(record) as any;
  withBudget.transaction.message.instructions.unshift(...prefix);
  assert.equal(checkIntent(withBudget, intent), pass);
  for (const bad of [
    prefix[0],
    { ...prefix[0], data: "0" },
    { ...prefix[0], accounts: [wallet] },
    { ...prefix[0], programId: key() },
  ]) {
    const invalid = structuredClone(withBudget);
    invalid.transaction.message.instructions.unshift(bad);
    assert.notEqual(checkIntent(invalid, intent), pass);
  }
  const [ata] = await findAssociatedTokenPda({
    owner: address(recipient),
    mint: address(mint),
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  const absent = async (method: string, params: unknown[]) =>
    params[0] === recipient ? { value: [] } : rpc(method, params);
  await assert.rejects(prepare(wallet, 100, absent), /receiving/);
  process.env.DEVNET_TEST_RECIPIENT = ata;
  const first = await prepare(wallet, 100, absent);
  const parsed = getCompiledTransactionMessageDecoder().decode(
    getTransactionDecoder().decode(Buffer.from(first.wire, "base64"))
      .messageBytes,
  );
  assert.equal(parsed.version, "legacy");
  assert.equal(parsed.instructions.length, 3);
  assert.equal(
    parsed.staticAccounts[parsed.instructions[0].programAddressIndex],
    ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  );
  assert.deepEqual(Array.from(parsed.instructions[0].data!), [1]);
  const firstTx = JSON.parse(
    JSON.stringify(record)
      .replaceAll(destination, ata)
      .replaceAll(intent.id, first.id),
  );
  firstTx.meta.preTokenBalances.pop();
  const setup = {
    programId: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    parsed: {
      type: "createIdempotent",
      info: {
        source: wallet,
        account: ata,
        wallet: recipient,
        mint,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
        systemProgram: "11111111111111111111111111111111",
      },
    },
  };
  firstTx.transaction.message.instructions.unshift(setup);
  firstTx.meta.innerInstructions = [
    { index: 0, instructions: [{ programId: TOKEN_PROGRAM_ADDRESS }] },
  ];
  assert.equal(checkIntent(firstTx, first), pass);
  firstTx.meta.innerInstructions[0].index = 2;
  assert.notEqual(checkIntent(firstTx, first), pass);
  const phantom = structuredClone(firstTx);
  phantom.transaction.message.instructions.unshift(...prefix);
  assert.equal(checkIntent(phantom, first), pass);
  phantom.meta.innerInstructions[0].index = 0;
  assert.notEqual(checkIntent(phantom, first), pass);
  firstTx.meta.innerInstructions[0].index = 0;
  setup.parsed.info.wallet = key();
  assert.notEqual(checkIntent(firstTx, first), pass);
  process.env.DEVNET_TEST_RECIPIENT = destination;
  for (const change of [
    { wallet: key() },
    { source: key() },
    { id: key() },
    { destination: key() },
    { blockhash: key() },
    { atomic: "1000001" },
    { expires: 1 },
  ])
    assert.notEqual(checkIntent(record, { ...intent, ...change }), pass);
  record.transaction.message.instructions.reverse();
  assert.notEqual(checkIntent(record, intent), pass);
});
