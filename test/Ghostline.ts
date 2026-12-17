import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

// Ghostline v2 gates (local FHEVM cleartext/mock stack, official plugin;
// token = MockConfidentialToken mirroring ERC-7984 cUSDCMock semantics):
//  SL no-fire/fire/no-refire, TP no-fire/fire, cancel refund,
//  cancel-after-fire pays 0, expiry check pays 0 + cancel-after-expiry
//  refunds, bad/stale/replayed signature rejected, non-owner decrypt
//  rejected, owner decrypt ok, escrow pull via operator (fails without),
//  underfunded escrow => effective size 0, uniform check shape.
void describe("Ghostline v2", async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection as any;
  const publicClient = await viem.getPublicClient();
  const [alice, bob, oracle] = await viem.getWalletClients(); // alice=owner, bob=keeper/stranger

  const token = await viem.deployContract("MockConfidentialToken");
  const trigger = await viem.deployContract("Ghostline", [token.address, oracle.account.address]);

  async function send(hashPromise: Promise<`0x${string}`>) {
    const hash = await hashPromise;
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, "success");
    return receipt;
  }
  async function now(): Promise<bigint> {
    return (await publicClient.getBlock()).timestamp;
  }
  let tsCounter = 0n;
  async function freshTs(): Promise<bigint> {
    tsCounter += 1n;
    return (await now()) + tsCounter; // within 60s future skew, monotonic
  }
  async function signPrice(price: bigint, ts: bigint, signer: any = oracle) {
    const digest = await trigger.read.priceDigest([price, ts]);
    return signer.signMessage({ message: { raw: digest } });
  }
  async function check(orderId: bigint, price: bigint, keeper: any = bob) {
    const ts = await freshTs();
    const sig = await signPrice(price, ts);
    return send(trigger.write.check([orderId, price, ts, sig], { account: keeper.account }));
  }
  async function createOrder(owner: any, trig: bigint, size: bigint, isTP: boolean, expiry: bigint) {
    const enc = async (fn: string, value: any) =>
      fhevm.helpers[fn]({ value, contractAddress: trigger.address, userAddress: owner.account.address });
    const t = await enc("encryptUint64", trig);
    const s = await enc("encryptUint64", size);
    const d = await enc("encryptBool", isTP);
    const receipt = await send(
      trigger.write.createOrder(
        [t.externalEuint64, t.inputProof, s.externalEuint64, s.inputProof, d.externalEbool, d.inputProof, expiry],
        { account: owner.account },
      ),
    );
    return receipt;
  }
  async function balance(who: any): Promise<bigint> {
    return fhevm.helpers.decryptUint64({
      euint64: await token.read.confidentialBalanceOf([who.account.address]),
      contractAddress: token.address,
      userAddress: who.account.address,
    });
  }
  async function decBool(fn: string, orderId: bigint, who: any = alice): Promise<boolean> {
    return fhevm.helpers.decryptBool({
      ebool: await trigger.read[fn]([orderId]),
      contractAddress: trigger.address,
      userAddress: who.account.address,
    });
  }

  const FAR = 4_102_444_800n; // 2100-01-01, operator/expiry far future
  let slId = 1n, tpId = 2n, cancelId = 3n, expiryId = 4n;
  const checkReceipts: any[] = [];

  void it("setup: fund alice, setOperator, escrow pull on create (SL 100/500)", async function () {
    await send(token.write.mintPlain([alice.account.address, 10_000n]));
    assert.equal(await balance(alice), 10_000n);
    await send(token.write.setOperator([trigger.address, Number(FAR)], { account: alice.account }));
    assert.equal(await token.read.isOperator([alice.account.address, trigger.address]), true);
    await createOrder(alice, 100n, 500n, false, FAR);
    assert.equal(await balance(alice), 9_500n); // 500 pulled into escrow
    const meta = await trigger.read.orderMeta([slId]);
    assert.equal(meta[0].toLowerCase(), alice.account.address.toLowerCase());
    assert.equal(meta[1], FAR);
    assert.equal(meta[5], true);
    assert.equal((await trigger.read.token()).toLowerCase(), token.address.toLowerCase());
    assert.equal((await trigger.read.oracleSigner()).toLowerCase(), oracle.account.address.toLowerCase());
  });

  void it("createOrder without operator fails (escrow pull reverts)", async function () {
    await send(token.write.mintPlain([bob.account.address, 1_000n]));
    await assert.rejects(createOrder(bob, 100n, 100n, false, FAR));
  });

  void it("owner decrypts trigger/size/direction; non-owner cannot", async function () {
    const t = await fhevm.helpers.decryptUint64({
      euint64: await trigger.read.triggerHandle([slId]),
      contractAddress: trigger.address, userAddress: alice.account.address,
    });
    const s = await fhevm.helpers.decryptUint64({
      euint64: await trigger.read.sizeHandle([slId]),
      contractAddress: trigger.address, userAddress: alice.account.address,
    });
    assert.equal(t, 100n);
    assert.equal(s, 500n);
    assert.equal(await decBool("directionHandle", slId), false); // SL
    for (const fn of ["triggerHandle", "sizeHandle"]) {
      await assert.rejects(fhevm.helpers.decryptUint64({
        euint64: await trigger.read[fn]([slId]),
        contractAddress: trigger.address, userAddress: bob.account.address,
      }));
    }
    await assert.rejects(decBool("directionHandle", slId, bob));
    await assert.rejects(decBool("everFiredHandle", slId, bob));
  });

  void it("SL: signed check @150 no fire, payout 0", async function () {
    checkReceipts.push(await check(slId, 150n));
    assert.equal(await balance(alice), 9_500n);
    assert.equal(await decBool("lastFiredHandle", slId), false);
    assert.equal(await decBool("activeHandle", slId), true);
  });

  void it("SL: signed check @100 fires, payout = size exactly once", async function () {
    checkReceipts.push(await check(slId, 100n));
    assert.equal(await balance(alice), 10_000n);
    assert.equal(await decBool("lastFiredHandle", slId), true);
    assert.equal(await decBool("everFiredHandle", slId), true);
    assert.equal(await decBool("activeHandle", slId), false);
  });

  void it("SL: check @80 cannot re-fire; cancel-after-fire pays 0", async function () {
    checkReceipts.push(await check(slId, 80n));
    assert.equal(await balance(alice), 10_000n);
    await send(trigger.write.cancel([slId], { account: alice.account }));
    assert.equal(await balance(alice), 10_000n);
  });

  void it("uniform check shape: same log count, near-identical gas", async function () {
    const logs = checkReceipts.map((r) => r.logs.length);
    const gas = checkReceipts.map((r) => Number(r.gasUsed));
    console.log("    check logs:", logs.join(","), "gas:", gas.join(","));
    assert.ok(logs.every((l) => l === logs[0]), `log counts differ: ${logs}`);
    // Mock caveat: cleartext FHE reuses the trivial-0 handle, so ACL
    // writes on the payout-0 path are cheaper in the mock (~5.8% spread
    // observed). Log shape is identical; live coprocessor gas (proof
    // slice: fire == no-refire exactly) is the authoritative uniformity
    // measure and is re-measured in scripts/deploy-v2.ts.
    const spread = (Math.max(...gas) - Math.min(...gas)) / Math.min(...gas);
    assert.ok(spread < 0.10, `gas spread ${(spread * 100).toFixed(2)}% >= 10%`);
  });

  void it("TP order: bad signature, stale price rejected", async function () {
    await createOrder(alice, 200n, 300n, true, FAR); // tpId=2, escrow 300
    assert.equal(await balance(alice), 9_700n);
    assert.equal(await decBool("directionHandle", tpId), true);
    // bad signer
    let ts = await freshTs();
    const badSig = await signPrice(250n, ts, bob);
    await assert.rejects(send(trigger.write.check([tpId, 250n, ts, badSig], { account: bob.account })));
    // stale (correct signer, 301s old; first check so no replay-mask)
    ts = (await now()) - 301n;
    const staleSig = await signPrice(250n, ts);
    await assert.rejects(send(trigger.write.check([tpId, 250n, ts, staleSig], { account: bob.account })));
    assert.equal(await balance(alice), 9_700n);
  });

  void it("TP: check @150 no fire, @200 fires, replayed timestamp rejected", async function () {
    await check(tpId, 150n);
    assert.equal(await balance(alice), 9_700n);
    assert.equal(await decBool("activeHandle", tpId), true);
    const ts = await freshTs();
    const sig = await signPrice(200n, ts);
    await send(trigger.write.check([tpId, 200n, ts, sig], { account: bob.account }));
    assert.equal(await balance(alice), 10_000n);
    assert.equal(await decBool("everFiredHandle", tpId), true);
    // exact replay of the firing check
    await assert.rejects(send(trigger.write.check([tpId, 200n, ts, sig], { account: bob.account })));
    assert.equal(await balance(alice), 10_000n);
  });

  void it("cancel refunds escrow; double-cancel pays 0; non-owner cancel rejected", async function () {
    await createOrder(alice, 50n, 200n, false, FAR); // cancelId=3
    assert.equal(await balance(alice), 9_800n);
    await assert.rejects(send(trigger.write.cancel([cancelId], { account: bob.account })));
    await send(trigger.write.cancel([cancelId], { account: alice.account }));
    assert.equal(await balance(alice), 10_000n);
    assert.equal(await decBool("activeHandle", cancelId), false);
    await send(trigger.write.cancel([cancelId], { account: alice.account }));
    assert.equal(await balance(alice), 10_000n);
  });

  void it("expiry: check after expiry pays 0, cancel after expiry refunds", async function () {
    const expiry = (await now()) + 30n;
    await createOrder(alice, 100n, 100n, false, expiry); // expiryId=4
    assert.equal(await balance(alice), 9_900n);
    await publicClient.request({ method: "evm_increaseTime", params: [120] } as any);
    await publicClient.request({ method: "evm_mine", params: [] } as any);
    tsCounter = 0n; // chain time jumped; freshTs re-bases on new now()
    await check(expiryId, 50n); // crossed, but expired
    assert.equal(await balance(alice), 9_900n);
    assert.equal(await decBool("lastFiredHandle", expiryId), false);
    assert.equal(await decBool("everFiredHandle", expiryId), false);
    await send(trigger.write.cancel([expiryId], { account: alice.account }));
    assert.equal(await balance(alice), 10_000n);
  });

  void it("underfunded escrow pull => effective size encrypted 0", async function () {
    await send(token.write.setOperator([trigger.address, Number(FAR)], { account: bob.account }));
    const bobBefore = await balance(bob); // 1000 (failed create pulled nothing)
    await createOrder(bob, 100n, 5_000n, false, FAR); // order 5, size > balance
    assert.equal(await balance(bob), bobBefore);
    const s = await fhevm.helpers.decryptUint64({
      euint64: await trigger.read.sizeHandle([5n]),
      contractAddress: trigger.address, userAddress: bob.account.address,
    });
    assert.equal(s, 0n);
  });

  void it("owner-only reveal of fired bit + checkSignatures callback; replay rejected", async function () {
    await assert.rejects(send(trigger.write.revealFired([slId], { account: bob.account })));
    await send(trigger.write.revealFired([slId], { account: alice.account }));
    const handle = await trigger.read.everFiredHandle([slId]);
    const { clearValue: clear, checkSignaturesArgs } =
      await fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: handle });
    assert.equal(clear, true);
    await send(trigger.write.finalizeReveal([slId, clear, checkSignaturesArgs.decryptionProof], { account: bob.account }));
    const meta = await trigger.read.orderMeta([slId]);
    assert.equal(meta[6], true); // firedRevealed
    await assert.rejects(
      send(trigger.write.finalizeReveal([slId, clear, checkSignaturesArgs.decryptionProof], { account: bob.account })),
    );
  });

  void it("oracle rotation is contract-owner only", async function () {
    await assert.rejects(send(trigger.write.setOracleSigner([bob.account.address], { account: bob.account })));
    await send(trigger.write.setOracleSigner([oracle.account.address], { account: alice.account }));
  });
});
