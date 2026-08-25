// Flipperz contract layer. No library, no CDN: the four byte selectors are
// precomputed and arguments are plain 32 byte words, which is all our calls need.
(function () {
  // launched 2026-08-12 and permanent; the floor whenever discovery fails
  var STACK_LIVE = '0x1d5aAD3c0D6066078eA60F384a2492a550dB30b0';
  var CFG = {
    chainHex: '0x1237',      // Robinhood Chain 4663
    chainName: 'Robinhood Chain',
    // Our own origin, which forwards to a paid endpoint server side. The
    // chain's public RPC throttles under load and then answers browsers with a
    // malformed CORS header, so reads fail outright and the dashboard could not
    // show a holder their own earnings. Going through the site also keeps the
    // provider key on the server rather than publishing it here.
    rpc: '/api/rpc',
    // Used when the page is opened from a file or another origin, where a
    // relative path has nothing to resolve against.
    rpcDirect: 'https://rpc.mainnet.chain.robinhood.com',
    // A second public endpoint would go here. The old one (arrowrpc) is gone:
    // it answers 530 and sends no CORS header, so every fall-through to it
    // cost a failed round trip and a red line in the console for nothing.
    rpcSpare: '',
    // True only during the ERC-721C move (set by the migration tool, deployed
    // before the airdrop, cleared by the switch): activating, upgrading, fusing
    // and reforging are paused so nothing is burned on a contract that is
    // being retired. Reads, claims and selling keep working.
    migrating: false,
    nft: '0x8C646c7D3f9Af3afd6cDccd3dc00A01Bf2d1298d',  // live on Robinhood Chain
    stack: null,             // read from the NFT contract on first use
    // the live engine and vault. The NFT still points at the retired first
    // engine, so these are set here on purpose.
    // the third engine, switched in 2026-08-17 08:35 BST
    engine: '0x23098b7307b5b6c4b14DbA655813d245DbE4064b',
    vaultAddr: '0x8c9D1F0fbd54d7e80a6A8A896F4FEc0f2D04A4A2',
    // Engines that came before the one above and paid holders. Every total
    // on the site ("paid to all holders", a wallet's "total earned") is summed
    // across all of them: an engine change is never a reset. The first engine
    // (0xcc39...) never delivered, so it is not listed.
    enginesPast: ['0xca32351c41D6CbBD84353FEC7d0438BBb869364A', '0xB0CC447d9aCE8aFB9AC4dae763afcf911c7E5CdA'],
    // The previous engine's vault, while anything is still held in it. Holdings
    // shown are this vault plus that one; a claim empties whichever holds
    // something.
    vaultLegacy: '0xBa5DB450613420AA3D8Dfbf963523f9C87A2aA48',
    // Every previous vault that may still hold something, newest first. After
    // the ERC-721C move there are two (the third engine's and the second's);
    // holdings are summed across all of them and a claim empties each. When
    // this list is empty vaultLegacy alone is used.
    vaultLegacyList: ['0xBa5DB450613420AA3D8Dfbf963523f9C87A2aA48', '0x7908Ec7D5fD5927CB7f667b095b671285CE6919F'],
    // The NFT contract the previous vault(s) check ownership against. Set at
    // the ERC-721C move (the old collection); empty means the live one.
    nftLegacy: '0x968C5F0b6fE2F77b221F5e015C955f32f9A50507',
    // The claim-all contract that was bound to that vault. Holders who
    // approved it once can still empty every old-vault Flipper in one
    // transaction; nobody is asked for a new approval for old holdings.
    claimAllLegacy: '0x501F7f0c6fFB9f41c7968bbA5dce38Be8fCC9223',
    // SwapRouter02, the same router the engine buys through. Selling a holding
    // back to USDG walks the engine's own route backwards, so it trades against
    // the pools the position was opened in rather than some other venue.
    router: '0xCaf681a66D020601342297493863E78C959E5cb2',
    // Turns a holder's USDG earnings into $FLIP. It can take USDG they have
    // approved, send it through one fixed router, and hand back their share of
    // the $FLIP. It cannot do anything else with it, and it has no owner.
    converter: '0xb3A4209Cc4477CD87970f1eFE8F00EC7c6C1946d',
    usdg: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168',
    // The gacha: sell-backs pay the holder USDG from here, and those payouts
    // count in total earned. Updated by hand if scripts/deploy_gacha.py ever
    // deploys a new one.
    gacha: '0xA0646F521C6123B581bbA83fFa5024188E5B8dA4',
    // Empties many Flipperz in one transaction. It calls the vault's own
    // claimFor, which pays the token's owner rather than the sender, so this
    // contract never holds a Flipper, an approval or a token.
    // (bound to the third engine's vault; the one for the previous vault was
    // 0x64Cbc6f54d70556544810A91fd6cc7751058E7B9)
    claimBatch: '0x5956cD287504e4F67046B8d6FbB122FE3840251d',
    // Claims many with no signatures at all, after a one time approval. It
    // holds a Flipper only for the length of one call and hands it straight
    // back. Every entry point requires the caller to already own the token, so
    // the approval cannot be used by anyone else against you. Bound to the
    // third engine's vault; claimAllLegacy above is the one for the previous.
    claimAll: '',
    // Third staking deploy (21 Aug 2026): the previous one's focus check was
    // bound to the retired collection, so holders of post-migration Flipperz
    // could never focus. Stakes and focusing happen here now.
    staking: '0xc5E12fC4D1bf4A74f3f30084FF26aA527a6C8c12',
    // Earlier staking contracts. Money still inside can only come out through
    // the contract it sits in, so the dashboard checks each and offers the
    // unstake there. Bonuses still count these stakes: the keeper reads the
    // previous contract alongside the live one, so moving is unhurried.
    stakingLegacyList: ['0xC9686F2A1B34b3550D24e14967FB86046287ccd7',
                        '0x98011f207aAFFa26a9ED9bb601735312fA6150E8'],
    stakingLegacy: '0xC9686F2A1B34b3550D24e14967FB86046287ccd7',
    // Reforge: burn $FLIP to raise a fused Flipper's absorbed parts. Live
    // from the third engine, which reads it natively.
    reforge: '0xFf83f73283Bc597f319326de19AE163C225CE5D6',
    // The block of this collection's first Transfer, less a small margin.
    // Nothing about it exists before that, so log scans start here rather than
    // asking the node to walk 35 million blocks that cannot contain a match.
    //
    // Taken from the first Transfer log, not from when the contract first has
    // code: this node is pruned, so a historical code check finds the pruning
    // horizon instead of the deployment and lands 236,000 blocks too late,
    // which silently hides every token minted before it.
    // Where every log scan on this site starts, and it has to be the OLDEST
    // thing any of them reads, not the newest.
    //
    // It was briefly moved forward to this collection's own deployment block
    // (40,659,245) to cut the scanning down. That is right for one query and
    // wrong for the rest: `tokensOf` also reads the LEGACY collection, and
    // `lifetimeEarned` and `totalPaidUsd` read the ENGINES, all of which were
    // running long before the ERC-721C cut-over. Moving it forward silently
    // truncated every holder's earnings history to the two days since the
    // migration - one wallet's lifetime total fell from over $300 to $48.
    //
    // Narrowing the NFT scan is still worth doing, but it has to be done per
    // contract, with each address given its own start block, not with one
    // number shared by queries that read five different contracts.
    fromBlock: 34730000
  };

  // Preview another engine on a LOCAL copy of the site only. Open
  //   http://localhost:8000/dashboard.html?engine=0x<engine>
  /// The previous vaults to read and claim from, newest first.
  function legacyVaults() {
    if (CFG.vaultLegacyList && CFG.vaultLegacyList.length) return CFG.vaultLegacyList.filter(Boolean);
    return CFG.vaultLegacy ? [CFG.vaultLegacy] : [];
  }

  // and every read, split, claim and sell on that page goes to that engine
  // and its own vault (derived from the engine, so it flips with it). Kept
  // for the rest of the tab's session, so the other pages follow. Ignored on
  // the live domain: nothing a visitor types can point the site elsewhere.
  (function () {
    try {
      var local = location.protocol === 'file:' ||
        /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
      if (!local) return;
      var q = new URLSearchParams(location.search).get('engine');
      if (q && /^0x[0-9a-fA-F]{40}$/.test(q)) sessionStorage.setItem('stackers.engine', q);
      else if (q === '' || q === 'live') sessionStorage.removeItem('stackers.engine');
      var e = sessionStorage.getItem('stackers.engine');
      if (e && e.toLowerCase() !== CFG.engine.toLowerCase()) {
        // the live engine becomes the previous one: its deliveries still count
        // and its vault is still shown and claimable, exactly as after a switch
        CFG.enginesPast = [CFG.engine].concat(CFG.enginesPast);
        CFG.vaultLegacyList = [CFG.vaultAddr].concat(legacyVaults());
        CFG.vaultLegacy = CFG.vaultAddr;
        CFG.claimAllLegacy = CFG.claimAll;
        // the claim-all helpers are bound to the live vault and have not been
        // redeployed for the previewed one: the page falls back to plain claims
        CFG.claimAll = ''; CFG.claimBatch = '';
        CFG.engine = e; CFG.vaultAddr = null; CFG.previewEngine = true;
      }
    } catch (e) { /* no storage: no preview */ }
  })();

  var SEL = {
    totalMinted: '0xa2309ff8',
    totalSupply: '0x18160ddd',
    mintOpen: '0x24bbd049',
    reserveMinted: '0x4c81433f',
    reserveMint: '0x21c8d676',
    deployer: '0xd5f39488',
    stack: '0x138ef151',
    mintPriceWei: '0xcb2c9722',
    mint: '0xa0712d68',
    balanceOf: '0x70a08231',
    ownerOf: '0x6352211e',
    tokenURI: '0xc87b56dd',
    MAX_SUPPLY: '0x32cb6b0c',
    QUALIFY_BALANCE: '0xaf93243f',
    RESERVE_MAX: '0x414fb760',
    MAX_PER_TX: '0xf43a22dc',
    activate: '0xb260c42a',
    isActive: '0x82afd23b',
    weightOf: '0x0767d178',
    tierBurned: '0x78e6b4e1',
    artworkOf: '0x8cfd9b5b',
    rounds: '0xa2e800ad',
    revealed: '0x51830227',
    allowance: '0xdd62ed3e',
    approve: '0x095ea7b3',
    ACTIVATE_BURN: '0x84a3609a',
    pendingEth: '0xccc73973',
    parts: '0xc9eb4662',
    // the vault and the engine settings that drive it
    vault: '0xfbfa77cf',
    // v2 names this collectToWallet; the old engine called it collectMode
    collectMode: '0x81236d16',
    setCollectMode: '0xed26f2e8',
    balancesOf: '0x06693e89',
    fuse: '0x5dbee749',
    // The trait workshop (FlipperzCV5). Absent until that upgrade: every read
    // below reverts and is reported as "not live" rather than as an error.
    applySwap: '0xe46c0865',            // applySwap(uint256,uint256)
    swapConfig: '0x0108e67b',           // swapConfig(uint256)
    swapCount: '0x6172af42',            // swapCount(uint256)
    freeWindowAvailable: '0xf5a223f1',  // freeWindowAvailable(uint256)
    // Move (FlipperzCV6). Absent until that upgrade.
    move: '0x6d9148d7',                 // move(address,uint256[])
    heldSince: '0xb2eff52b',            // heldSince(uint256)
    swapBurn: '0x1abe335d',             // SWAP_BURN()
    setSplit: '0xaca4894c',
    splitOf: '0xeb6e17b5',
    upgradeTier: '0x36f005aa',
    tierBurnAt: '0xf05a62d3',
    fuseBurnTwo: '0xcf9df158',
    fuseBurnThree: '0x8a1dafe1',
    claim: '0x379607f5',
    claimOne: '0x71c96fc0',
    assetCount: '0xeafe7a74',
    assets: '0xcf35bdd0',
    claimNonce: '0xe9024967',
    // keccak('claimMany(uint256[],uint256[],bytes[])'), computed rather than
    // guessed: the first value here was invented and would have called a
    // function that does not exist on the batcher.
    claimMany: '0x38c710fc',
    claimAllMany: '0x28c77820',
    isApprovedForAll: '0xe985e9c5',
    setApprovalForAll: '0xa22cb465',
    claimOwed: '0x17adc211',
    owedToken: '0x95d8e529',
    owedTotal: '0x705bc3c4',
    claimHash: '0x80ad810b',
    symbol: '0x95d89b41',
    decimals: '0x313ce567',
    twapQuote: '0x6e3e495e',
    weth: '0x3fc8cef3',
    // SwapRouter02's exactInput. Its params carry no deadline field; the
    // original SwapRouter's do, and that one selector does not exist on the
    // router deployed to this chain.
    exactInput: '0xb858183f',
    tokenState: '0x9745cc3d',
    potBuffer: '0x1e134423',
    totalWeight: '0x96c82e57'
  };
  // keccak('Transfer(address,address,uint256)') — standard ERC-721 event
  var TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  // Moved(address,address,uint256): a holder's own transfer (FlipperzCV6).
  // Emitted alongside Transfer; the Flipper stays awake and its history
  // stays with it, so the site must not treat that Transfer as an arrival.
  var MOVED_TOPIC = '0x000e6e1d52477156459d942cdb0bc0970a404c1ea857ab5b75b5ad32f334dfc1';

  function word(v) {
    // A uint or an address as a 32 byte hex word, no 0x.
    //
    // A plain Number has to go through BigInt to become hex. Reading its
    // decimal digits as if they were already hex silently addresses a
    // different token: 25 would encode as 0x25, which is 37. Everything below
    // 10 happens to be identical in both, which is exactly why a bug like that
    // survives testing on token 1.
    var h;
    if (typeof v === 'bigint') h = v.toString(16);
    else if (typeof v === 'number') h = BigInt(v).toString(16);
    else h = String(v).replace(/^0x/, '');   // an address or an already-hex string
    return h.padStart(64, '0');
  }
  function toBig(hex) {
    if (!hex || hex === '0x') return 0n;
    return BigInt(hex);
  }
  function toAddr(hex) {
    if (!hex || hex.length < 42) return null;
    return '0x' + hex.slice(-40);
  }
  function provider() {
    // Ask the wallet layer first: it knows what is actually connected,
    // including WalletConnect sessions that have no window.ethereum at all.
    // Falling straight through to window.ethereum is how a Robinhood Wallet
    // user came to see their NFT, press activate, and get 'null is not an
    // object (evaluating p.request)': reads worked without a provider, and
    // the first write went looking for an extension that was never there.
    if (window.stackersWallet && window.stackersWallet.provider) {
      var p = window.stackersWallet.provider();
      if (p) return p;
    }
    var eth = window.ethereum;
    if (!eth) return null;
    return (eth.providers && eth.providers.length) ? eth.providers[0] : eth;
  }

  /// One place every JSON-RPC request goes out through.
  ///
  /// The proxy on our own origin is preferred, but it only exists when the
  /// site is served by the site: opened from a file, or from a plain static
  /// server, there is nothing at /api/rpc. So the first failure switches to
  /// the chain's public endpoint for the rest of the session rather than
  /// failing every read from then on.
  var _rpcBase = null;
  async function rpcPost(body) {
    // Every endpoint, always, with the one that last worked tried first.
    //
    // This used to pin itself to the first endpoint that answered and then use
    // only that one. It is a sensible instinct and it failed badly: the proxy
    // answers small reads happily, so it got pinned, and when it could not
    // serve log queries there was no longer any route to the public node that
    // could. Preferring what worked is worth keeping. Refusing to look
    // elsewhere when it stops working is not.
    // The direct endpoints are only reachable when the page is NOT served from
    // the site: from flipperz.cards the browser blocks them on CORS, so trying
    // them just burns a round trip per failure. Same origin keeps to the proxy.
    var sameOrigin = typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
    var all = [CFG.rpc].concat(sameOrigin ? [] : [CFG.rpcDirect, CFG.rpcSpare])
      .filter(function (u, i, a) { return u && a.indexOf(u) === i; });
    if (!all.length) all = [CFG.rpcDirect].filter(Boolean);
    var order = _rpcBase
      ? [_rpcBase].concat(all.filter(function (u) { return u !== _rpcBase; }))
      : all;
    var last;
    for (var i = 0; i < order.length; i++) {
      try {
        var r = await fetch(order[i], {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        if (!r.ok) throw new Error('http ' + r.status);
        var j = await r.json();
        _rpcBase = order[i];       // prefer this one next time, but never only it
        return j;
      } catch (e) { last = e; }
    }
    throw last || new Error('no rpc endpoint');
  }

  /// Reads work with no wallet installed: fall back to the chain's public RPC so
  /// price, supply and sold-out state are correct for every visitor.
  async function rpcCall(to, data) {
    var j = await rpcPost({ jsonrpc: '2.0', id: 1, method: 'eth_call',
                            params: [{ to: to, data: data }, 'latest'] });
    if (j.error) throw new Error(j.error.message);
    return j.result;
  }

  /// Is the connected wallet actually on Robinhood Chain?
  ///
  /// A wallet sitting on another chain answers eth_call from THAT chain, where
  /// none of our contracts exist, so every read comes back '0x'. Nothing
  /// throws: the page simply decides the wallet owns no Flipperz, holds no
  /// vault and has no tier, and shows an empty account to somebody looking
  /// straight at their own. Reads do not need a wallet at all, so one that is
  /// not on our chain is skipped and the RPC answers instead.
  function walletOnOurChain() {
    try {
      var st = window.stackersWallet && window.stackersWallet.get();
      return !!(st && st.chain && String(st.chain).toLowerCase() === CFG.chainHex.toLowerCase());
    } catch (e) { return false; }
  }

  /// The wallet, but only as a route to OUR chain. Everything that reads uses
  /// this rather than provider(); sending a transaction still uses provider(),
  /// because that is the wallet's own business and it prompts to switch.
  function readProvider() {
    var p = provider();
    return (p && walletOnOurChain()) ? p : null;
  }

  async function call(to, data) {
    if (!to) return null;
    var p = readProvider();
    if (p) {
      try {
        var r = await p.request({ method: 'eth_call', params: [{ to: to, data: data }, 'latest'] });
        // '0x' from a wallet means 'no code there': treat it as a failed read
        // and ask the RPC, rather than publishing it as an answer
        if (r && r !== '0x') return r;
      } catch (e) { /* fall through to the RPC */ }
    }
    try {
      return await rpcCall(to, data);
    } catch (e) {
      return null;
    }
  }

  // ---- reads
  async function readNft(name, argHex) {
    var data = SEL[name] + (argHex === undefined ? '' : word(argHex));
    return await call(CFG.nft, data);
  }
  async function nftNumber(name) { return toBig(await readNft(name)); }
  async function nftBool(name) { return toBig(await readNft(name)) === 1n; }

  async function stackBalance(addr) {
    if (!CFG.stack) return null;
    var hex = await call(CFG.stack, SEL.balanceOf + word(addr));
    return hex === null ? null : toBig(hex);
  }

  /// Everything the mint page needs, in ONE round trip.
  ///
  /// This used to be ten awaits in a row, each its own HTTP request through
  /// the proxy. It runs on every page, not only the mint one, and repeats on
  /// a twenty second timer, so an open tab was making thirty requests a minute
  /// to read ten numbers that arrive together perfectly well. Measured 21 Aug,
  /// it was the largest single source of requests on the site.
  ///
  /// One reverting call must not take the rest down: QUALIFY_BALANCE was
  /// removed from the contract and a batch returns null for it, which reads
  /// the same as the old try/catch did.
  async function mintState(addr) {
    if (!CFG.nft) return { deployed: false };
    var names = ['totalMinted', 'MAX_SUPPLY', 'mintPriceWei', 'QUALIFY_BALANCE',
                 'mintOpen', 'reserveMinted', 'RESERVE_MAX', 'MAX_PER_TX',
                 'stack', 'deployer'];
    var items = names.map(function (nm) { return { to: CFG.nft, data: SEL[nm] }; });
    if (addr) items.push({ to: CFG.stack, data: SEL.balanceOf + word(addr) });
    var r = await callBatch(items);
    var at = {};
    names.forEach(function (nm, i) { at[nm] = r[i]; });

    // no contract at that address on this chain
    if (at.totalMinted === null || at.totalMinted === undefined) return { deployed: false };

    var num = function (h) { return h === null || h === undefined ? 0n : toBig(h); };
    var out = { deployed: true };
    out.minted = Number(num(at.totalMinted));
    out.maxSupply = Number(num(at.MAX_SUPPLY));
    out.priceWei = num(at.mintPriceWei);
    // the qualify hold was removed from the contract: no answer means no
    // requirement, which is what the old per-call catch meant too
    out.qualifyWei = num(at.QUALIFY_BALANCE);
    out.mintOpen = num(at.mintOpen) === 1n;
    out.reserveMinted = Number(num(at.reserveMinted));
    out.reserveMax = Number(num(at.RESERVE_MAX));
    out.maxPerTx = Number(num(at.MAX_PER_TX));

    // read the token address off the contract rather than hardcoding it, so the
    // qualify check works the moment the token is wired in
    var tokenAddr = at.stack ? toAddr(at.stack) : null;
    out.tokenSet = !!tokenAddr && tokenAddr !== '0x0000000000000000000000000000000000000000';
    // a failed read here used to write null over a good address and lock the
    // activate button; the known token address is the floor, not null
    if (out.tokenSet) CFG.stack = tokenAddr;
    else if (!CFG.stack) CFG.stack = STACK_LIVE;

    var dep = at.deployer ? toAddr(at.deployer) : null;
    out.deployer = dep;
    out.isDeployer = !!(addr && dep && addr.toLowerCase() === dep.toLowerCase());
    if (addr) {
      // the balance was asked for against CFG.stack as it stood a moment ago;
      // if the contract just told us a different token, ask that one instead
      var balHex = r[names.length];
      var bal = (balHex === null || balHex === undefined) ? null : toBig(balHex);
      if (out.tokenSet && tokenAddr.toLowerCase() !== (CFG.stack || '').toLowerCase()) {
        bal = await stackBalance(addr);
      }
      out.stackBalance = bal;
      out.qualified = out.qualifyWei === 0n ? true : (bal === null ? null : bal >= out.qualifyWei);
    }
    return out;
  }

  /// Many eth_calls in one HTTP request.
  ///
  /// The chain answers a batch of a hundred in the same time it answers one,
  /// about 110ms, because the cost is the round trip and not the work. The
  /// dashboard used to read each token with five to seventeen separate calls,
  /// a few at a time, which is why it sat on 'connect wallet' for seconds with
  /// a wallet plainly connected. Reads go through here instead.
  ///
  /// Takes [{to, data}] and returns hex strings in the same order, with null
  /// where a call failed, so one bad token cannot take down the page.
  // This node serves a batch of 50 eth_calls and refuses one of 75 outright,
  // with a connection failure rather than a JSON error. Batching by 100 meant
  // every batch failed and silently fell back to one request per call, which
  // was slower than not batching at all.
  var BATCH_MAX = 40;

  // Multicall3, the same address on every EVM chain including this one.
  // One eth_call carries a whole chunk of reads, and the RPC provider bills
  // one call instead of forty. This is what took a wallet with thirty
  // Flipperz from several hundred billed calls per load to about a dozen.
  var MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11';
  var SEL_TRY_AGGREGATE = '0xbce38bd7';   // tryAggregate(bool,(address,bytes)[])
  var _multicallOk = true;                // flipped off if it ever misbehaves

  function encodeTryAggregate(slice) {
    // head: requireSuccess=false, offset of the array (0x40)
    var head = word(0) + word(64);
    var n = slice.length;
    var tails = [];
    for (var i = 0; i < n; i++) {
      var data = String(slice[i].data).replace(/^0x/, '');
      var padded = data + '0'.repeat((64 - (data.length % 64)) % 64);
      // Call tuple: target, offset to bytes (0x40), bytes length, bytes
      tails.push(word(slice[i].to) + word(64) + word(data.length / 2) + padded);
    }
    var offsets = '', pos = n * 32;
    for (var k = 0; k < n; k++) { offsets += word(pos); pos += tails[k].length / 2; }
    return SEL_TRY_AGGREGATE + head + word(n) + offsets + tails.join('');
  }

  function decodeTryAggregate(hex, n) {
    var h = String(hex).replace(/^0x/, '');
    var rd = function (off) { return h.substr(off * 2, 64); };
    var arrOff = parseInt(rd(0), 16);
    var len = parseInt(rd(arrOff), 16);
    if (len !== n) throw new Error('multicall length mismatch');
    var base = arrOff + 32;
    var out = new Array(n);
    for (var i = 0; i < n; i++) {
      var tOff = base + parseInt(rd(base + i * 32), 16);
      var ok = parseInt(rd(tOff), 16) === 1;
      var bOff = tOff + parseInt(rd(tOff + 32), 16);
      var bLen = parseInt(rd(bOff), 16);
      var bytes = h.substr((bOff + 32) * 2, bLen * 2);
      // a failed inner call is a revert, which the page already treats as
      // 'an answer of nothing' (a burned token's ownerOf, a pre-upgrade read)
      out[i] = ok ? '0x' + bytes : '0x';
    }
    return out;
  }

  async function batchOnce(slice) {
    // reads pinned to a past block keep the plain batch: Multicall is 'latest'
    var allLatest = slice.every(function (it) { return !it.block; });
    if (_multicallOk && allLatest && slice.length > 1) {
      var throttled = function (m) {
        m = String(m || '').toLowerCase();
        return m.indexOf('rate') !== -1 || m.indexOf('429') !== -1 || m.indexOf('capacity') !== -1
          || m.indexOf('too many') !== -1 || m.indexOf('http ') !== -1 || m.indexOf('no rpc') !== -1;
      };
      var j1 = null;
      try {
        j1 = await rpcPost({ jsonrpc: '2.0', id: 1, method: 'eth_call',
                             params: [{ to: MULTICALL, data: encodeTryAggregate(slice) }, 'latest'] });
      } catch (e) {
        // a throttle or a dead endpoint is the caller's retry ladder's
        // business, exactly as for the plain batch
        if (throttled(e && e.message)) throw e;
        j1 = null;
      }
      if (j1 && j1.result && j1.result.length > 130) {
        try { return decodeTryAggregate(j1.result, slice.length); }
        catch (e) { _multicallOk = false; }
      } else if (j1 && j1.error && throttled(j1.error.message)) {
        throw new Error(j1.error.message);
      } else {
        // anything else odd: stop using multicall for this page load and
        // fall through to the plain batch, which is what ran before
        _multicallOk = false;
      }
    }
    var body = slice.map(function (it, i) {
      return { jsonrpc: '2.0', id: i, method: 'eth_call',
               params: [{ to: it.to, data: it.data }, it.block ? '0x' + Number(it.block).toString(16) : 'latest'] };
    });
    var j = await rpcPost(body);
    if (!Array.isArray(j)) throw new Error('not a batch response');
    var out = new Array(slice.length);
    // ids may come back in any order, so place by id rather than by position
    j.forEach(function (res) {
      if (!res) return;
      if (res.result !== undefined && res.result !== null) { out[Number(res.id)] = res.result; return; }
      // A revert is an answer; anything else is a failure.
      //
      // `ownerOf` reverts for a token fusion has burned, and every wallet that
      // has ever fused carries such ids in its Transfer history, so treating
      // that as unread stopped the page loading at all. But treating *every*
      // error as a revert is worse: a rate limited node also answers with an
      // error, and that silently became 'not yours' and 'nothing in the
      // vault'. A wallet holding eight Flipperz was shown six, with no sign
      // anything had gone wrong. Only an explicit revert counts as an answer.
      var msg = String((res.error && res.error.message) || '').toLowerCase();
      var reverted = msg.indexOf('revert') !== -1
        || msg.indexOf('invalid opcode') !== -1
        || msg.indexOf('out of gas') !== -1;
      out[Number(res.id)] = reverted ? '0x' : null;
    });
    return out;
  }

  /// Resolve a slice, halving on failure rather than dropping straight to one
  /// request per call. A node that has quietly lowered its batch limit costs a
  /// couple of retries instead of a hundred round trips.
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /// Resolve a slice, waiting before retrying rather than splitting straight
  /// away.
  ///
  /// This node rate limits: after a burst it refuses whole batches, and the
  /// first version answered that by halving and retrying at once, which put
  /// even more requests on a node that was already saying stop. One reload
  /// turned into 175 requests. A failure now means wait, then try the same
  /// slice again; splitting is the last resort, not the first.
  async function batchResolve(slice, depth, deadline) {
    if (!slice.length) return [];
    depth = depth || 0;
    // Past the deadline, give up and hand back nulls. Without this the retry
    // ladder kept grinding against a node that was refusing everything, and
    // the page sat on 'Reading your Flipperz from the chain' indefinitely:
    // never finishing, so never reporting a failure either.
    // The deadline exists to stop an endless retry loop against a refusing
    // endpoint. It must not cut off the wallet route, which is slower per call
    // but is the one that actually answers.
    if (deadline && Date.now() > deadline && !readProvider()) {
      return new Array(slice.length).fill(null);
    }
    for (var attempt = 0; attempt < 3; attempt++) {
      try {
        return await batchOnce(slice);
      } catch (e) {
        // with a wallet to fall back on there is no point retrying the
        // endpoint that is refusing: take the other route now
        if (readProvider()) break;
        if (deadline && Date.now() > deadline) return new Array(slice.length).fill(null);
        if (attempt < 2) await sleep(250 * (attempt + 1));
      }
    }
    // A wallet is a whole second route to the chain. Splitting the batch in
    // half only asks the same refusing endpoint twice, so when a wallet is
    // present the calls go through it instead, one at a time. Slower than a
    // batch and far better than an error where a holder's earnings should be.
    if (readProvider()) {
      var viaWallet = [];
      for (var w = 0; w < slice.length; w++) {
        viaWallet.push(await call(slice[w].to, slice[w].data));
      }
      return viaWallet;
    }
    if (slice.length === 1 || depth > 3) {
      var out = [];
      for (var i = 0; i < slice.length; i++) {
        out.push(await call(slice[i].to, slice[i].data));
      }
      return out;
    }
    var mid = Math.ceil(slice.length / 2);
    var a = await batchResolve(slice.slice(0, mid), depth + 1, deadline);
    var b = await batchResolve(slice.slice(mid), depth + 1, deadline);
    return a.concat(b);
  }

  async function callBatch(items) {
    if (!items.length) return [];
    var chunks = [];
    for (var start = 0; start < items.length; start += BATCH_MAX) {
      chunks.push(items.slice(start, start + BATCH_MAX));
    }
    // Two chunks in flight, no more.
    //
    // Forty calls already ride in one request, so the win is the batching. But
    // strictly one at a time meant a wallet's read was the SUM of every round
    // trip, and each is over a second through the proxy: ten chunks sat there
    // for twelve seconds. Firing them all at once is what trips the rate
    // limit; two overlapping does not, and roughly halves the wait.
    // a whole read has forty-five seconds; after that the page says so
    // instead of hanging
    var deadline = Date.now() + 45000;
    var done = new Array(chunks.length);
    var next = 0;
    async function worker() {
      while (true) {
        var i = next++;
        if (i >= chunks.length) return;
        done[i] = await batchResolve(chunks[i], 0, deadline);
      }
    }
    var lanes = [];
    for (var w = 0; w < Math.min(2, chunks.length); w++) lanes.push(worker());
    await Promise.all(lanes);
    return [].concat.apply([], done);
  }

  async function rpcLogs(params) {
    // The wallet has its own connection to this chain and it is not the
    // endpoint that throttles us. Everything routed through `call` kept
    // working while everything routed straight at the public RPC failed,
    // which is why the header chips loaded and the holder's own Flipperz did
    // not. Ask the wallet first when there is one -- but only when it is on
    // our chain: another chain answers eth_getLogs with an empty list and no
    // error at all, which reads as 'this wallet owns no Flipperz'.
    var p = readProvider();
    if (p && p.request) {
      try {
        return await p.request({ method: 'eth_getLogs', params: [params] });
      } catch (e) { /* fall through to the public RPC */ }
    }
    // A throttled node fails this outright, and it had no retry, so one bad
    // moment emptied a holder's whole page.
    var last;
    for (var attempt = 0; attempt < 3; attempt++) {
      try {
        var j = await rpcPost({ jsonrpc: '2.0', id: 1, method: 'eth_getLogs',
                                params: [params] });
        if (j.error) throw new Error(j.error.message);
        return j.result;
      } catch (e) {
        last = e;
        if (attempt < 2) await sleep(400 * (attempt + 1));
      }
    }
    throw last;
  }

  /// Fetch logs across a block range, splitting it when the node refuses.
  ///
  /// Nodes cap how many logs one query may match, and this collection passed
  /// that cap once deliveries went over ten thousand. A single query then fails
  /// outright, which took out the paid-to-holders figure and lifetime earnings
  /// at the same moment. Halving the range until each piece fits keeps working
  /// however large the history grows.
  async function rpcLogsRange(base, from, to, depth) {
    depth = depth || 0;
    var params = Object.assign({}, base, {
      fromBlock: '0x' + from.toString(16),
      toBlock: to === 'latest' ? 'latest' : '0x' + to.toString(16),
    });
    try {
      return await rpcLogs(params);
    } catch (e) {
      // Split on any failure, not only on a recognisable message. Providers
      // report an oversized query in several ways, including a bare 502 from
      // whatever sits in front of them, and matching on wording meant the
      // splitter never engaged for the one query that most needed it.
      if (depth > 12) throw e;
      if (to === 'latest') to = await blockNumber();
      if (to - from < 2) throw e;
      var mid = Math.floor((from + to) / 2);
      var a = await rpcLogsRange(base, from, mid, depth + 1);
      var b = await rpcLogsRange(base, mid + 1, to, depth + 1);
      return a.concat(b);
    }
  }

  async function blockNumber() {
    var j = await rpcPost({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] });
    return Number(BigInt(j.result));
  }

  /// Every token id a wallet owns, from the contract's own Transfer events.
  /// Two log queries instead of 3,000 ownerOf calls; verified with ownerOf
  /// afterwards so a stale log can never show a token you no longer hold.
  /// Map over ids a few at a time, retrying what fails.
  ///
  /// Firing one request per token at once looks faster and is why a wallet
  /// holding thirty Flipperz only ever saw eight: the node rate limits, the
  /// failures were swallowed, and the missing ones simply vanished from the
  /// page. Bounded concurrency plus a retry, and anything still unreadable is
  /// reported rather than hidden.
  async function mapLimited(items, fn, limit, tries) {
    limit = limit || 5;
    tries = tries || 3;
    var out = new Array(items.length);
    var next = 0;
    async function worker() {
      while (true) {
        var i = next++;
        if (i >= items.length) return;
        var lastErr;
        for (var t = 0; t < tries; t++) {
          try { out[i] = await fn(items[i]); lastErr = null; break; }
          catch (e) {
            lastErr = e;
            await new Promise(function (r) { setTimeout(r, 250 * (t + 1)); });
          }
        }
        if (lastErr) out[i] = null;
      }
    }
    var workers = [];
    for (var w = 0; w < Math.min(limit, items.length); w++) workers.push(worker());
    await Promise.all(workers);
    return out;
  }

  /// When each token last arrived in a wallet: wallet -> tokenId -> block.
  /// Filled by tokensOf from the same Transfer logs it already reads, so
  /// "earned since you have held it" costs no extra query.
  var _receivedAt = {};

  // The blocks in which restoreAirdrop() ran, listed from the chain once.
  var RESTORE_BLOCKS = [40905261, 40905267, 40905273, 40905277, 40924225,
                        40928109, 40928114, 40928119, 40928123];

  /// A Flipper that reached this wallet by `move` (FlipperzCV6) did not
  /// change hands: the holder's run of ownership, and so their earnings
  /// history, began wherever it began BEFORE the move. Two sources say when:
  ///
  ///   - heldSince(id), stamped by every sale since V6: authoritative when set
  ///   - otherwise the Moved log: if the earliest Transfer into this wallet
  ///     was a move, follow it back to the wallet it came from and date the
  ///     arrival there, with the same mint and restore rules, up to five hops
  ///
  /// Neither exists before V6 is live; every read failing leaves `recv` as
  /// the plain transfer-log answer, which is what the site shows today.
  async function dateMovedArrivals(addr, ids, recv) {
    if (!ids.length) return;
    // One cached read decides whether V6 is live. Without this, a batch of
    // reverting heldSince calls on V5 is bisected and retried one by one:
    // dozens of wasted round trips on every dashboard load.
    // The gate protects only the heldSince batch (a reverting batch is
    // bisected, a storm on V5). The Moved walk below is one cheap query that
    // simply returns nothing before V6, so it runs regardless: a throttled
    // liveness read must not be the reason a founder's history is cut.
    var held = null;
    if (await moveLive()) {
      try {
        held = await callBatch(ids.map(function (id) { return { to: CFG.nft, data: SEL.heldSince + word(id) }; }));
      } catch (e) { held = null; }
    }
    // An unreadable heldSince is not a reason to stop: it only ever moves
    // a cut LATER (a sale since V6), and for those the transfer log already
    // gives the same block. Under a busy load this batch is the first thing
    // to 429, and bailing out here left a founder's history cut at the move.
    var stamped = {};
    (held || []).forEach(function (r, i) {
      if (r === null || String(r).length < 66) return;
      var v = Number(BigInt(r));
      if (v > 0) { recv[ids[i]] = v; stamped[ids[i]] = true; }
    });
    var unstamped = ids.filter(function (id) { return !stamped[id] && recv[id]; });
    if (!unstamped.length) return;
    // moves INTO this wallet. A failed read here must not stand: giving up
    // leaves the move block as the arrival and the holder's history is
    // wrongly cut at the move. Try a few times, with a pause, before
    // accepting that.
    var moved = null;
    for (var attempt = 0; attempt < 4 && moved === null; attempt++) {
      if (attempt) await new Promise(function (r) { setTimeout(r, 800 * attempt); });
      try {
        moved = await rpcLogsRange({ address: CFG.nft, topics: [MOVED_TOPIC, null, '0x' + word(addr)] }, CFG.fromBlock, 'latest');
      } catch (e) { moved = null; }
    }
    if (moved === null) {
      // Still unreadable: rather than show a wrong 'since', show the whole
      // history for the ids this wallet only just received. Over-counting
      // briefly beats telling a founder they have earned $0.03.
      unstamped.forEach(function (id) { delete recv[id]; });
      return;
    }
    if (!moved.length) return;
    var ZERO_TOPIC = '0x' + '0'.repeat(64);
    for (var k = 0; k < unstamped.length; k++) {
      var id = unstamped[k];
      var hop = 0, from = null, at = recv[id];
      var movesInto = moved;     // this wallet's, then each earlier wallet's as we walk back
      // is this wallet's earliest arrival of `id` a move? then walk back
      while (hop < 5) {
        var mv = null;
        for (var m = 0; m < movesInto.length; m++) {
          var g = movesInto[m];
          if (Number(BigInt(g.topics[3])) === id && Number(BigInt(g.blockNumber)) === at) { mv = g; break; }
        }
        if (!mv) break;
        from = toAddr(mv.topics[1]);
        // that wallet's earliest arrival of `id`, by the same rules as above
        var prior = null;
        for (var pa = 0; pa < 4 && prior === null; pa++) {
          if (pa) await new Promise(function (r) { setTimeout(r, 800 * pa); });
          try {
            prior = await rpcLogsRange({ address: CFG.nftLegacy ? [CFG.nft, CFG.nftLegacy] : CFG.nft,
                                         topics: [TRANSFER_TOPIC, null, '0x' + word(from), '0x' + word(id)] },
                                       CFG.fromBlock, at - 1);
          } catch (e) { prior = null; }
        }
        if (prior === null) { delete recv[id]; break; }   // unreadable: whole history, not a wrong cut
        var best = null;
        prior.forEach(function (g) {
          var isMintOnNew = CFG.nftLegacy && String(g.address).toLowerCase() === CFG.nft.toLowerCase()
            && String(g.topics[1]).toLowerCase() === ZERO_TOPIC;
          if (isMintOnNew) return;
          var bn = Number(BigInt(g.blockNumber));
          if (RESTORE_BLOCKS.indexOf(bn) !== -1) return;
          if (best === null || bn < best) best = bn;
        });
        // No arrival into that wallet inside the scan window: it held the
        // Flipper since before the window opened (a founder mint, say).
        // That is 'no cutoff, whole history' - exactly what the previous
        // wallet's own page shows for it - so the move must not become one.
        if (best === null) { delete recv[id]; break; }
        at = best;
        recv[id] = at;
        // was THAT arrival itself a move into `from`? fetch its moves and loop.
        // A fresh variable: the outer list is this wallet's and the next id
        // still needs it.
        try {
          movesInto = await rpcLogsRange({ address: CFG.nft, topics: [MOVED_TOPIC, null, '0x' + word(from)] }, CFG.fromBlock, 'latest');
        } catch (e) { break; }
        hop++;
      }
    }
  }

  async function tokensOf(addr) {
    var padded = '0x' + word(addr);
    // Both collections when there is a previous one: the arrival block of a
    // Flipper that came across in the ERC-721C airdrop is when it reached
    // this wallet on the old contract, not the airdrop mint (from zero).
    var addrs = CFG.nftLegacy ? [CFG.nft, CFG.nftLegacy] : CFG.nft;
    var got = await rpcLogsRange({ address: addrs, topics: [TRANSFER_TOPIC, null, padded] },
                                 CFG.fromBlock, 'latest');
    var ids = [];
    var seen = {};
    var recv = {};
    var ZERO_TOPIC = '0x' + '0'.repeat(64);
    got.forEach(function (g) {
      var id = Number(BigInt(g.topics[3]));
      if (!seen[id]) { seen[id] = true; ids.push(id); }
      var isMintOnNew = CFG.nftLegacy && String(g.address).toLowerCase() === CFG.nft.toLowerCase()
        && String(g.topics[1]).toLowerCase() === ZERO_TOPIC;
      if (isMintOnNew) return;
      // The airdrop restore of 19-20 Aug 2026 moved tokens back to the wallets
      // that were meant to have them. That is not the token 'arriving': for
      // its rightful holder it never left, and counting the restore as an
      // arrival reset days of 'earned since it came to you' to zero. Those
      // nine blocks are skipped the same way the airdrop mint is.
      if (RESTORE_BLOCKS.indexOf(Number(BigInt(g.blockNumber))) !== -1) return;
      var bn = Number(BigInt(g.blockNumber));
      // The EARLIEST time it reached this wallet, not the latest.
      //
      // 'Latest' was right for a Flipper bought, sold and bought back: the
      // middle owner's earnings are theirs. But a Flipper that crossed the
      // ERC-721C migration arrived in its holder's wallet TWICE -- once on
      // the old contract, once on the new -- without ever changing hands,
      // and 'latest' dated everyone's history from the second arrival. A
      // holder since the first hour of payouts was shown 'since 19 Aug' and
      // lost 30 payouts off their total.
      //
      // Earliest is only wrong if the wallet sold it in between and bought it
      // back, and a wallet that holds a Flipper now and also held it before is
      // far more often the migration than a round trip through a market.
      if (!recv[id] || bn < recv[id]) recv[id] = bn;
    });
    await dateMovedArrivals(addr, ids, recv);
    _receivedAt[addr.toLowerCase()] = recv;
    // confirm ownership for every candidate in one batched request rather
    // than a round trip per token
    var raws = await callBatch(ids.map(function (id) {
      return { to: CFG.nft, data: SEL.ownerOf + word(id) };
    }));
    // A token whose owner could not be read is unknown, not 'not yours'.
    // Dropping it silently is how a wallet holding thirty Flipperz was shown
    // eight, and how this page just claimed one when there were eight.
    if (raws.some(function (r) { return r === null; })) {
      throw new Error('ownership reads incomplete');
    }
    var owners = raws.map(toAddr);
    var mine = ids.filter(function (id, i) {
      return owners[i] && owners[i].toLowerCase() === addr.toLowerCase();
    });
    mine.sort(function (a, b) { return a - b; });
    return mine;
  }

  /// Ids this wallet holds on the PREVIOUS collection but not on the live
  /// one: the retired token stayed when the live one was sold. The previous
  /// vaults still answer to the retired token, so what they hold for these ids
  /// is this wallet's to claim. [] when there is no previous collection.
  async function tokensOfLegacyOnly(addr) {
    if (!CFG.nftLegacy) return [];
    var padded = '0x' + word(addr);
    var got = await rpcLogsRange({ address: CFG.nftLegacy, topics: [TRANSFER_TOPIC, null, padded] },
                                 CFG.fromBlock, 'latest');
    var ids = [], seen = {};
    got.forEach(function (g) {
      var id = Number(BigInt(g.topics[3]));
      if (!seen[id]) { seen[id] = true; ids.push(id); }
    });
    if (!ids.length) return [];
    var reqs = [];
    ids.forEach(function (id) {
      reqs.push({ to: CFG.nftLegacy, data: SEL.ownerOf + word(id) });
      reqs.push({ to: CFG.nft, data: SEL.ownerOf + word(id) });
    });
    var raws = await callBatch(reqs);
    if (raws.some(function (r) { return r === null; })) throw new Error('ownership reads incomplete');
    var out = [];
    ids.forEach(function (id, i) {
      var oldOwner = toAddr(raws[i * 2]);
      var newOwner = toAddr(raws[i * 2 + 1]);
      if (oldOwner && oldOwner.toLowerCase() === addr.toLowerCase()
          && !(newOwner && newOwner.toLowerCase() === addr.toLowerCase())) out.push(id);
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /// Everything the activate page and dashboard need about one token.
  /// Every asset's symbol and decimals in two round trips instead of 36.
  /// These never change, so they also survive a reload in localStorage.
  var _metaAll;
  async function assetMetaAll() {
    if (_metaAll) return _metaAll;
    var eng = await roundsAddress();
    if (!eng) return {};
    var n = Number(toBig(await call(eng, SEL.assetCount)));

    // The cache is only good while the engine holds the same number of assets.
    //
    // It used to be keyed on the engine address alone, and the engine does not
    // change when an asset is added. So every browser that had loaded the site
    // before PONS was registered kept a map of twelve assets and had no name
    // for the thirteenth: holders who picked it saw their split labelled '#12'.
    // One cheap read of the count is worth not showing people a number where a
    // ticker should be.
    try {
      var cached = JSON.parse(localStorage.getItem('stackers.assetMeta.v1') || 'null');
      if (cached && cached.eng === eng && cached.meta
          && (!n || Object.keys(cached.meta).length === n)) {
        Object.keys(cached.meta).forEach(function (k) { _assetMeta[k] = cached.meta[k]; });
        _metaAll = cached.meta;
        return _metaAll;
      }
    } catch (e) { /* a corrupt cache is just a cache miss */ }

    // A rate limited node answers null here, which reads as zero assets.
    // Caching that would pin an empty asset map in memory and in localStorage,
    // and every later load would show empty vaults and no owed slots with
    // nothing on screen to say the read had failed. A failure must not be
    // remembered as an answer.
    if (!n) return {};
    var addrs = await callBatch(Array.from({ length: n }, function (_, i) {
      return { to: eng, data: SEL.assets + word(i) };
    }));
    // A short answer is not an address. '0x' now means 'asked and reverted',
    // which passed a plain truthiness check and produced null token addresses,
    // whose decimals then fell back to 18. USDG has six, so a real balance of
    // 26.33 rendered as 0.00000 and its dollar value as $0.00. Anything that
    // is not a full word is a failed read, and a failed read is not cached.
    if (addrs.some(function (a) { return !a || a.length < 66; })) return {};
    var tokens = addrs.map(function (raw) {
      return raw ? toAddr('0x' + raw.slice(2, 66)) : null;
    });
    var probes = [];
    tokens.forEach(function (t) {
      probes.push({ to: t, data: SEL.symbol });
      probes.push({ to: t, data: SEL.decimals });
    });
    var res = await callBatch(probes);
    var meta = {};
    for (var i = 0; i < n; i++) {
      var dRaw = res[i * 2 + 1];
      // Decimals decide where the point goes. Guessing them shows the holder
      // the wrong number, so an unreadable one fails the whole read rather
      // than quietly assuming 18.
      if (!dRaw || dRaw.length < 66) return {};
      var m = { token: tokens[i], symbol: '?', decimals: Number(toBig(dRaw)) };
      if (!(m.decimals >= 0 && m.decimals <= 36)) return {};
      try { m.symbol = safeSymbol(decodeString(res[i * 2])) || '?'; } catch (e) {}
      meta[i] = m;
      _assetMeta[i] = m;
    }
    _metaAll = meta;
    try {
      localStorage.setItem('stackers.assetMeta.v1',
        JSON.stringify({ eng: eng, meta: meta }));
    } catch (e) { /* private mode, fine */ }
    return meta;
  }

  /// The whole dashboard's per token reads in one request set: five NFT calls,
  /// the vault ledger, the collect mode and every owed slot, for every token.
  async function stackerBundle(ids, opts) {
    var withOwed = !!(opts && opts.owed);
    // The explorer lists other people's Flipperz: it needs the art, the tier
    // and what they hold, not their collect mode or pending credit. Skipping
    // those drops three calls per token, which is what pushed a page of ninety
    // past the provider's rate limit.
    var mine = !(opts && opts.publicOnly);
    // the connected wallet, for the previous-collection ownership check below
    var wallet = (opts && opts.wallet) || null;
    try {
      if (!wallet && window.stackersWallet && window.stackersWallet.get) wallet = (window.stackersWallet.get() || {}).addr || null;
    } catch (e) { wallet = null; }
    var splitOwners = !!(CFG.nftLegacy && mine && wallet);
    // public pages (no wallet): the previous vaults' balance is shown on the live
    // token only while the retired token is in the same wallet
    var splitPublic = !!(CFG.nftLegacy && !splitOwners);
    if (!ids.length) return [];
    var eng = await roundsAddress();
    var v = await vaultAddress();
    var meta = await assetMetaAll();
    var assetN = Object.keys(meta).length;
    // No asset names means the throttled node never answered assetMetaAll.
    // Parsing a vault ledger against an empty map drops every holding, and
    // the page would then cache and show 'nothing yet' over a real balance.
    // A read that cannot name the assets is a failed read.
    if (!assetN) throw new Error('asset list unavailable, retrying');

    var reqs = [];
    var plan = [];
    ids.forEach(function (id) {
      ['isActive', 'weightOf', 'tierBurned', 'artworkOf', 'parts', 'swapCount'].forEach(function (fn) {
        reqs.push({ to: CFG.nft, data: SEL[fn] + word(id) }); plan.push([id, fn, 0]);
      });
      // reforged weight rides on top of weightOf: read it here so every
      // multiplier the site shows is the true one
      if (CFG.reforge) { reqs.push({ to: CFG.reforge, data: RF_SEL.extra + word(id) }); plan.push([id, 'reforge', 0]); }
      if (v) { reqs.push({ to: v, data: SEL.balancesOf + word(id) }); plan.push([id, 'vault', 0]); }
      // what the previous engine's vault still holds for this Flipper: shown
      // with the rest and claimable from here, until it is empty
      legacyVaults().forEach(function (lv, k) { reqs.push({ to: lv, data: SEL.balancesOf + word(id) }); plan.push([id, 'vaultOld', k]); });
      // After the ERC-721C move the previous vaults answer to the RETIRED token
      // and the live vault to the live one; the two can be in different wallets
      // once a Flipper is sold. Read both owners so each balance is shown to,
      // and claimed by, the wallet that can actually claim it.
      if (splitOwners || splitPublic) {
        reqs.push({ to: CFG.nftLegacy, data: SEL.ownerOf + word(id) }); plan.push([id, 'ownerOld', 0]);
        reqs.push({ to: CFG.nft, data: SEL.ownerOf + word(id) }); plan.push([id, 'ownerNew', 0]);
      }
      if (eng && mine) {
        reqs.push({ to: eng, data: SEL.collectMode + word(id) }); plan.push([id, 'collect', 0]);
        reqs.push({ to: eng, data: SEL.pendingEth + word(id) }); plan.push([id, 'pending', 0]);
        // the engine's own record: whether this Flipper is earning yet, and at
        // what weight. Being active on the NFT is not the same thing, since a
        // new activation waits out the round it arrived in.
        reqs.push({ to: eng, data: SEL.tokenState + word(id) }); plan.push([id, 'state', 0]);
        // whether the holder has ever chosen what to buy, or is still on the
        // USDG default without knowing it
        reqs.push({ to: eng, data: SEL.splitOf + word(id) }); plan.push([id, 'split', 0]);
        if (withOwed) {
          for (var a = 0; a < assetN; a++) {
            reqs.push({ to: eng, data: SEL.owedToken + word(id) + word(a) });
            plan.push([id, 'owed', a]);
          }
        }
      }
    });

    // the hour in progress: what has arrived since the last settle, and the
    // weight it will be split across
    if (eng && mine) {
      reqs.push({ to: eng, data: SEL.potBuffer }); plan.push([null, 'pot', 0]);
      reqs.push({ to: eng, data: SEL.totalWeight }); plan.push([null, 'tw', 0]);
    }

    var res = await callBatch(reqs);
    // A null here is a call that never got an answer. Letting it through made
    // an unread `isActive` render as 'not activated' and an unread vault
    // ledger as 'nothing yet', which is a lie about someone's money. Fail the
    // read instead: the caller retries, and the cached figures stay on screen
    // meanwhile.
    for (var q = 0; q < res.length; q++) {
      if (res[q] === null && plan[q][1] !== 'owed') {
        throw new Error('stacker reads incomplete');
      }
    }
    var pot = 0n, totalW = 0n;
    var by = {};
    ids.forEach(function (id) {
      by[id] = { id: id, active: false, weight: 0, tierBurned: 0n, artwork: 0,
                 parts: 1, holdings: [], liveHoldings: [], legacyHoldings: [],
                 collect: false, pending: 0n, owed: [], splitCount: 0, split: [] };
    });
    // a vault ledger, (address[] tokens, uint256[] amounts), as holdings by index
    var parseLedger = function (hex) {
      var out = [];
      var body = hex.slice(2);
      var off = Number(BigInt('0x' + body.slice(64, 128))) * 2;
      var len = Number(BigInt('0x' + body.slice(off, off + 64)));
      for (var k = 0; k < len; k++) {
        var a2 = BigInt('0x' + body.slice(off + 64 + k * 64, off + 128 + k * 64));
        if (a2 === 0n || !meta[k]) continue;
        out.push({ idx: k, symbol: meta[k].symbol, decimals: meta[k].decimals,
                   amount: a2, display: fmtUnits(a2, meta[k].decimals) });
      }
      return out;
    };
    res.forEach(function (hex, i) {
      var id = plan[i][0], kind = plan[i][1], arg = plan[i][2];
      if (id === null) {
        if (kind === 'pot') pot = toBig(hex);
        else if (kind === 'tw') totalW = toBig(hex);
        return;
      }
      var t = by[id];
      if (kind === 'isActive') t.active = toBig(hex) === 1n;
      else if (kind === 'weightOf') t.weight = Number(toBig(hex));
      else if (kind === 'tierBurned') t.tierBurned = toBig(hex);
      else if (kind === 'artworkOf') t.artwork = Number(toBig(hex));
      else if (kind === 'parts') t.parts = Number(toBig(hex)) || 1;
      // how many trait swaps this Flipper has applied: the picture's cache key.
      // Reverts (pre-V5) and failed reads both land as 0, which is unswapped.
      else if (kind === 'swapCount') t.swapCount = Number(toBig(hex) || 0n);
      else if (kind === 'reforge') t.reforgeExtra = Number(toBig(hex) || 0n);
      else if (kind === 'collect') t.collect = toBig(hex) === 1n;
      else if (kind === 'pending') t.pending = toBig(hex);
      else if (kind === 'split' && hex && hex.length >= 2 + 64 * 7) {
        var sb = hex.slice(2);
        t.splitCount = Number(BigInt('0x' + sb.slice(6 * 64, 7 * 64)));
        t.split = [];
        for (var si = 0; si < t.splitCount; si++) {
          t.split.push({ idx: Number(BigInt('0x' + sb.slice(si * 64, (si + 1) * 64))),
                         bps: Number(BigInt('0x' + sb.slice((3 + si) * 64, (4 + si) * 64))) });
        }
      }
      else if (kind === 'state' && hex && hex.length >= 2 + 64 * 5) {
        var w = hex.slice(2);
        t.liveWeight = Number(BigInt('0x' + w.slice(0, 64)));
        t.liveNow = BigInt('0x' + w.slice(192, 256)) === 1n;
      }
      else if (kind === 'owed') {
        var amt = toBig(hex);
        if (amt > 0n && meta[arg]) {
          t.owed.push({ idx: arg, symbol: meta[arg].symbol, amount: amt,
                        decimals: meta[arg].decimals,
                        display: fmtUnits(amt, meta[arg].decimals) });
        }
      } else if (kind === 'vault' && hex && hex !== '0x') {
        try { t.holdings = t.holdings.concat(parseLedger(hex)); }
        catch (e) { /* an unreadable ledger shows as empty, not as a crash */ }
        // the live vault's part on its own, for a claim to know where to go
        t.liveHoldings = t.holdings.slice();
      } else if (kind === 'ownerOld') {
        t.ownerOld = hex && hex !== '0x' ? toAddr(hex) : null;
      } else if (kind === 'ownerNew') {
        t.ownerNew = hex && hex !== '0x' ? toAddr(hex) : null;
      } else if (kind === 'vaultOld' && hex && hex !== '0x') {
        // one previous vault's ledger: kept per vault (a claim goes to the vault
        // that holds) and summed into legacyHoldings (what the page shows)
        try {
          var led = parseLedger(hex);
          t.legacyByVault = t.legacyByVault || {};
          t.legacyByVault[legacyVaults()[arg]] = led;
          led.forEach(function (h) {
            var cur = t.legacyHoldings.filter(function (x) { return x.idx === h.idx; })[0];
            if (cur) { cur.amount += h.amount; cur.display = fmtUnits(cur.amount, cur.decimals); }
            else t.legacyHoldings.push({ idx: h.idx, symbol: h.symbol, decimals: h.decimals, amount: h.amount, display: h.display });
          });
        }
        catch (e) { /* as above */ }
      }
    });
    // Holdings are one list per Flipper whichever vault they sit in: the
    // previous vault's balance is added to the same asset line, so a holder
    // sees everything they own in one place. legacyHoldings keeps the part
    // that lives in the old vault, which is what a claim needs to know.
    ids.forEach(function (id) {
      var t = by[id];
      if (splitPublic) {
        var same = t.ownerOld && t.ownerNew && t.ownerOld.toLowerCase() === t.ownerNew.toLowerCase();
        if (!same) { t.legacyHoldings = []; t.legacyByVault = {}; t.legacyForeign = true; }
      }
      if (splitOwners) {
        var w = wallet.toLowerCase();
        // a Flipper this wallet moved to its cold wallet (Transfer) is still
        // this holder's: the live token is theirs to look at, held elsewhere
        var coldW = (opts && opts.cold && opts.cold[id]) ? String(opts.cold[id]).toLowerCase() : null;
        var ownsOld = !!(t.ownerOld && t.ownerOld.toLowerCase() === w);
        var ownsNew = !!(t.ownerNew && (t.ownerNew.toLowerCase() === w || (coldW && t.ownerNew.toLowerCase() === coldW)));
        if (!ownsOld) {
          // the previous vaults' balance belongs to whoever holds the retired token
          t.legacyHoldings = []; t.legacyByVault = {}; t.legacyForeign = true;
        }
        if (!ownsNew) {
          // this wallet holds only the retired token: the live vault is not its
          // to claim, and nothing about the live Flipper is its business
          t.holdings = []; t.liveHoldings = []; t.legacyOnly = true;
          t.pending = 0n; t.liveNow = false; t.liveWeight = 0; t.accruing = false;
          t.active = false; t.weight = 0; t.split = []; t.collect = false; t.owed = [];
        }
      }
      if (!t.legacyHoldings.length) return;
      t.legacyHoldings.forEach(function (h) {
        var cur = t.holdings.filter(function (x) { return x.idx === h.idx; })[0];
        if (cur) {
          cur.amount += h.amount;
          cur.display = fmtUnits(cur.amount, cur.decimals);
        } else {
          t.holdings.push({ idx: h.idx, symbol: h.symbol, decimals: h.decimals,
                            amount: h.amount, display: h.display });
        }
      });
      t.holdings.sort(function (a, b) { return a.idx - b.idx; });
    });
    // What this Flipper is earning right now.
    //
    // pendingEth only counts credit the engine has already settled, and the
    // keeper settles and delivers seconds apart, so for almost the whole hour
    // it reads zero and the tile said 0.00000 ETH to everyone. The part that
    // is actually accruing is this Flipper's share of the pot collected since
    // the last settle, which is what holders mean by pending.
    ids.forEach(function (id) {
      var t = by[id];
      t.accruing = 0n;
      if (t.liveNow && totalW > 0n && pot > 0n) {
        t.accruing = (pot * BigInt(t.liveWeight)) / totalW;
      }
      t.pendingTotal = t.pending + t.accruing;
    });
    // fold reforged weight into the multiplier, scaled by the fuse bonus like
    // the NFT scales the rest of the weight
    ids.forEach(function (id) {
      var t = by[id];
      if (t && t.reforgeExtra) {
        var bonus = t.parts >= 3 ? 13000 : (t.parts === 2 ? 12000 : 10000);
        t.weight += Math.floor(t.reforgeExtra * bonus / 10000);
      }
    });
    return ids.map(function (id) { return by[id]; });
  }

  /// The owed slots on their own: twelve reads per token, worth doing only
  /// after the page is drawn, since they are empty unless a push once failed.
  async function owedMany(ids) {
    var eng = await roundsAddress();
    var meta = await assetMetaAll();
    var n = Object.keys(meta).length;
    if (!eng || !ids.length || !n) return {};
    // Every engine, not only the live one: an earlier engine that could not
    // push a wallet-mode payment still holds it, and it is still the
    // holder's. Asset indexes are shared across engines by construction.
    var engines = engineAddresses();

    // Ask what is owed IN TOTAL before asking per Flipper.
    //
    // owedToken is only ever non-zero when a push once failed, which is rare,
    // but the page used to read it for every token against every asset on
    // every engine anyway: a wallet with fourteen Flipperz made 672 calls and
    // sat there six seconds, and thirty made it twice that. The engine already
    // tracks owedTotal per asset, so one cheap read per asset says whether
    // ANY token could be owed it. Almost always the answer is no and the whole
    // per-token sweep is skipped.
    var totalReqs = [];
    var totalPlan = [];
    engines.forEach(function (e) {
      for (var a = 0; a < n; a++) {
        if (!meta[a] || !meta[a].token) continue;
        totalReqs.push({ to: e, data: SEL.owedTotal + word(meta[a].token) });
        totalPlan.push([e, a]);
      }
    });
    var totals = await callBatch(totalReqs);

    // Ask again for the ones that came back unreadable, before assuming the
    // worst about them.
    //
    // An unreadable total is treated as "might be owed", so a throttled node
    // can never hide money. That is right, but it made being throttled cost
    // MORE: every total unreadable meant every asset on every engine went into
    // the per token sweep, twenty six calls per Flipper, aimed at the node that
    // was already refusing us. Load failure made the load heavier. A retry of
    // just the unreadable ones is a handful of calls and almost always ends
    // with a real answer, and anything still unreadable after it is treated as
    // "might be owed" exactly as before.
    var retryIdx = [];
    totals.forEach(function (hex, i) { if (hex === null) retryIdx.push(i); });
    if (retryIdx.length && retryIdx.length < totalReqs.length) {
      var again = await callBatch(retryIdx.map(function (i) { return totalReqs[i]; }));
      again.forEach(function (hex, k) { if (hex !== null) totals[retryIdx[k]] = hex; });
    }

    var live = [];
    totals.forEach(function (hex, i) {
      if (hex === null || toBig(hex) > 0n) live.push(totalPlan[i]);
    });
    var out = {};
    ids.forEach(function (id) { out[id] = []; });
    if (!live.length) return out;

    var reqs = [], plan = [];
    live.forEach(function (pair) {
      var e = pair[0], a = pair[1];
      ids.forEach(function (id) {
        reqs.push({ to: e, data: SEL.owedToken + word(id) + word(a) });
        plan.push([id, a, e]);
      });
    });
    var res = await callBatch(reqs);
    res.forEach(function (hex, i) {
      var amt = toBig(hex);
      if (amt === 0n) return;
      var id = plan[i][0], a = plan[i][1];
      out[id].push({ idx: a, symbol: meta[a].symbol, amount: amt,
                     decimals: meta[a].decimals, engine: plan[i][2],
                     display: fmtUnits(amt, meta[a].decimals) });
    });
    return out;
  }

  async function tokenInfo(id) {
    var out = { id: id };
    out.active = toBig(await readNft('isActive', id)) === 1n;
    out.weight = Number(toBig(await readNft('weightOf', id)));
    out.tierBurned = toBig(await readNft('tierBurned', id));
    out.artwork = Number(toBig(await readNft('artworkOf', id)));
    // 1 normally, 2 or 3 once fused. A contract without it (the first
    // deployment) simply reads as unfused rather than breaking the page.
    try {
      out.parts = Number(toBig(await readNft('parts', id))) || 1;
    } catch (e) {
      out.parts = 1;
    }
    try {
      out.reforgeExtra = await reforgeExtraWeight(id, out.parts);
      out.weight += out.reforgeExtra;
    } catch (e) { /* unreforged */ }
    return out;
  }

  /// The engine's address once it exists, zero until then. Cached per page view.
  var roundsAddr;
  /// The live earnings engine.
  ///
  /// The NFT's own `rounds` pointer is one-shot and still names the first
  /// engine, which can never swap and is retired. So the address is configured
  /// here rather than discovered from the chain. If the engine is ever replaced
  /// again, this is the single line that moves.
  async function roundsAddress() {
    return CFG.engine;
  }

  /// Every engine that has ever paid holders, the live one first. History
  /// reads (what was delivered, all time) go to all of them, so a holder's
  /// total and the collection's total carry across an engine change.
  function engineAddresses() {
    return [CFG.engine].concat(CFG.enginesPast || []).filter(Boolean);
  }

  /// Undelivered earnings for a token, or null while the engine is not live.
  async function pendingEth(id) {
    var r = await roundsAddress();
    if (!r) return null;
    var hex = await call(r, SEL.pendingEth + word(id));
    return hex === null ? null : toBig(hex);
  }

  /// How much $FLIP the NFT contract may burn for this wallet.
  async function stackAllowance(owner) {
    if (!CFG.stack) return null;
    var hex = await call(CFG.stack, SEL.allowance + word(owner) + word(CFG.nft));
    return hex === null ? null : toBig(hex);
  }

  async function activateBurn() { return await nftNumber('ACTIVATE_BURN'); }

  // ------------------------------------------------------- one confirmation
  //
  // EIP-5792. The wallet is asked to send several calls behind a single
  // approval, so claiming thirty Flipperz is one prompt rather than thirty.
  //
  // Two things this does NOT promise, and the difference matters when telling
  // holders what to expect. It guarantees one confirmation, not one
  // transaction: on an ordinary account most wallets still broadcast each call
  // separately behind that single approval. And it is not universally
  // supported, so every caller must be able to fall back to sending one at a
  // time. Nothing here changes what the calls are: the same transactions land,
  // asked for differently.

  /// Does this wallet support batching on our chain? Null when it does not, so
  /// the caller can take the old path without treating it as an error.
  async function batchSupported(from) {
    var p = provider();
    if (!p || !p.request) return null;
    try {
      var caps = await p.request({ method: 'wallet_getCapabilities', params: [from] });
      var mine = caps && (caps[CFG.chainHex] || caps[parseInt(CFG.chainHex, 16)]);
      if (!mine) return null;
      var a = mine.atomic || mine.atomicBatch;
      if (!a) return null;
      // 'supported' means it lands as one transaction; 'ready' means one
      // approval but possibly several transactions. Both are worth using.
      if (a.status === 'supported' || a.status === 'ready' || a.supported === true) {
        return a.status === 'supported' ? 'atomic' : 'grouped';
      }
      return null;
    } catch (e) {
      return null;      // an older wallet simply does not know the method
    }
  }

  /// Send many calls behind one approval. Returns the batch id, or throws if
  /// the wallet refuses, which the caller should treat as 'use the old path'.
  async function sendCalls(calls, from) {
    var p = provider();
    var payload = {
      version: '2.0.0',
      chainId: CFG.chainHex,
      from: from,
      atomicRequired: false,
      calls: calls.map(function (c) {
        return { to: c.to, data: c.data, value: c.value || '0x0' };
      })
    };
    var res;
    try {
      res = await p.request({ method: 'wallet_sendCalls', params: [payload] });
    } catch (e) {
      // wallets still on the first draft take a slightly different shape
      payload.version = '1.0';
      delete payload.atomicRequired;
      res = await p.request({ method: 'wallet_sendCalls', params: [payload] });
    }
    return (res && res.id) ? res.id : res;
  }

  /// Wait for a batch to stop being pending. The wallet's own answer is taken
  /// as a hint only: the caller checks the chain for what actually changed,
  /// because 'accepted' has already been mistaken for 'done' once on this site.
  async function waitForCalls(id, tries) {
    var p = provider();
    for (var i = 0; i < (tries || 40); i++) {
      await new Promise(function (r) { setTimeout(r, 1500); });
      try {
        var st = await p.request({ method: 'wallet_getCallsStatus', params: [id] });
        var s = st && (st.status !== undefined ? st.status : st.statusCode);
        if (s === 'CONFIRMED' || s === 200 || s === '200') return st;
        if (s === 'FAILED' || (typeof s === 'number' && s >= 400)) {
          var e = new Error('the wallet reported the batch failed');
          e.status = st;
          throw e;
        }
      } catch (e) {
        if (e && e.status) throw e;
        // an unknown id or an unsupported status call is not a failure of the
        // batch itself; fall through and let the caller check the chain
        return null;
      }
    }
    return null;
  }

  /// The claim call for one Flipper, for use inside a batch.
  async function claimCall(tokenId) {
    var v = await vaultAddress();
    if (!v) throw new Error('no vault');
    return { to: v, data: SEL.claim + word(tokenId) };
  }

  /// The setSplit call for one Flipper, for use inside a batch.
  async function splitCall(tokenId, idxs, bpsList) {
    await noWritesWhileMigrating();
    var eng = await roundsAddress();
    if (!eng) throw new Error('no engine');
    var offIdx = 3 * 32;
    var offBps = offIdx + 32 + 32 * idxs.length;
    return {
      to: eng,
      data: SEL.setSplit + word(tokenId) + word(offIdx) + word(offBps)
        + word(idxs.length) + idxs.map(function (v2) { return word(v2); }).join('')
        + word(bpsList.length) + bpsList.map(function (v2) { return word(v2); }).join('')
    };
  }

  /// Has this wallet allowed the no-signature batcher to move its Flipperz?
  async function claimAllApproved(from) {
    if (!CFG.claimAll) return false;
    var raw = await call(CFG.nft, SEL.isApprovedForAll + word(from) + word(CFG.claimAll));
    return toBig(raw) === 1n;
  }

  /// The one time approval. Costs a transaction, then never again.
  async function approveClaimAll(from) {
    return await send(CFG.nft, SEL.setApprovalForAll + word(CFG.claimAll) + word(1), null, from);
  }

  /// Withdraw that approval. Offered because anyone granting one should be able
  /// to take it back without hunting for a block explorer.
  async function revokeClaimAll(from) {
    return await send(CFG.nft, SEL.setApprovalForAll + word(CFG.claimAll) + word(0), null, from);
  }

  /// Claim many Flipperz in one transaction with no signatures.

  // ------------------------------------------------------- $FLIP converter
  //
  // A holder opts in once and approves USDG. From then on their USDG earnings
  // are swapped for $FLIP and land in their wallet. The $FLIP does not go
  // into the Flipper's vault, because only the engine can credit that, so this
  // is deliberately shown as a conversion rather than as extra earnings.

  // Selectors computed once, written out rather than derived at runtime so
  // there is no keccak dependency in the browser.
  var C_SEL = {
    optedIn: '0x4824b8fd',
    maxPerRun: '0xbc64295f',
    allowance: '0xdd62ed3e',
    setOptIn: '0xb741dff1',
    approve: '0x095ea7b3'
  };
  var CONVERTED_TOPIC = '0xe6a45eea08a42f7c3f90f290e8ecf15e16174981943adf509fc9ea49808a64c6';

  /// Is this wallet opted in, and what cap did they set?
  async function convertStatus(addr) {
    if (!CFG.converter) return null;
    var on = await call(CFG.converter, C_SEL.optedIn + word(addr));
    var cap = await call(CFG.converter, C_SEL.maxPerRun + word(addr));
    var allow = await call(CFG.usdg,
      C_SEL.allowance + word(addr) + word(CFG.converter));
    if (on === null) return null;
    return {
      on: toBig(on) === 1n,
      cap: cap === null ? 0n : toBig(cap),
      approved: allow === null ? 0n : toBig(allow)
    };
  }

  /// Turn conversion on or off. `cap` is in USDG units, 0 for no cap.
  async function setConvert(on, cap, from) {
    return await send(CFG.converter,
      C_SEL.setOptIn + word(on ? 1 : 0) + word(cap || 0), 0n, from);
  }

  /// Approve USDG so the converter can take it. Bounded rather than infinite.
  async function approveUsdgForConvert(from, amount) {
    return await send(CFG.usdg,
      C_SEL.approve + word(CFG.converter) + word(amount), 0n, from);
  }

  /// Everything this wallet has ever converted: USDG in, $FLIP out.
  ///
  /// Read from the contract's own Converted events rather than tracked
  /// anywhere, so it cannot drift from what actually happened.
  async function convertedTotals(addr) {
    if (!CFG.converter) return null;
    var topic = CONVERTED_TOPIC;
    var logs = await rpcLogsRange(
      { address: CFG.converter, topics: [topic, '0x' + word(addr)] },
      CFG.fromBlock, 'latest').catch(function () { return null; });
    if (!logs) return null;
    var usdgIn = 0n, stackOut = 0n;
    logs.forEach(function (g) {
      var d = String(g.data || '').replace(/^0x/, '');
      if (d.length < 128) return;
      usdgIn += BigInt('0x' + d.slice(0, 64));
      stackOut += BigInt('0x' + d.slice(64, 128));
    });
    return { usdgIn: usdgIn, stackOut: stackOut, runs: logs.length };
  }

  async function claimAllNoSig(ids, from) {
    var data = SEL.claimAllMany + word(32) + word(ids.length)
      + ids.map(function (v) { return word(v); }).join('');
    return await send(CFG.claimAll, data, null, from);
  }

  // ------------------------------------------------- the previous vault
  //
  // After an engine change the old vault still holds what it held. Nothing
  // is moved for holders (that would mean touching their assets), so it is
  // shown alongside the live vault and claimed from here. Each helper below
  // is the plain-vault claim aimed at CFG.vaultLegacy; the claim-all contract
  // that was bound to that vault (CFG.claimAllLegacy) still works for it, with
  // the approval holders already gave it.
  /// The previous vaults that hold anything for a token, newest first.
  async function legacyVaultsHolding(tokenId) {
    var out = [];
    var lvs = legacyVaults();
    for (var i = 0; i < lvs.length; i++) {
      var led = await ledgerOf(lvs[i], tokenId);
      if (led.length) out.push(lvs[i]);
    }
    return out;
  }
  /// Claim from every previous vault that holds something, one transaction
  /// each (there is usually one). Returns the last transaction hash.
  async function claimVaultLegacy(tokenId, from) {
    var lvs = await legacyVaultsHolding(tokenId);
    if (!lvs.length) lvs = legacyVaults().slice(0, 1);
    if (!lvs.length) throw new Error('no previous vault');
    var h = null;
    for (var i = 0; i < lvs.length; i++) h = await send(lvs[i], SEL.claim + word(tokenId), null, from);
    return h;
  }
  /// The claim calls for the previous vaults, for a batched send: one per
  /// vault that holds something.
  async function claimCallsLegacy(tokenId) {
    var lvs = await legacyVaultsHolding(tokenId);
    return lvs.map(function (lv) { return { to: lv, data: SEL.claim + word(tokenId) }; });
  }
  async function claimCallLegacy(tokenId) {
    var calls = await claimCallsLegacy(tokenId);
    if (!calls.length) {
      if (!legacyVaults().length) throw new Error('no previous vault');
      return { to: legacyVaults()[0], data: SEL.claim + word(tokenId) };
    }
    return calls[0];
  }
  async function claimOneAssetLegacy(tokenId, assetIdx, from) {
    var lvs = legacyVaults();
    if (!lvs.length) throw new Error('no previous vault');
    // the vault that actually holds this asset for the token
    var target = lvs[0];
    for (var i = 0; i < lvs.length; i++) {
      var led = await ledgerOf(lvs[i], tokenId);
      if (led.some(function (h) { return h.idx === assetIdx; })) { target = lvs[i]; break; }
    }
    return await send(target, SEL.claimOne + word(tokenId) + word(assetIdx), null, from);
  }
  async function claimAllApprovedLegacy(from) {
    if (!CFG.claimAllLegacy) return false;
    // the previous claim-all is bound to the previous vault, which checks
    // ownership on the collection it was deployed against
    var raw = await call(CFG.nftLegacy || CFG.nft, SEL.isApprovedForAll + word(from) + word(CFG.claimAllLegacy));
    return toBig(raw) === 1n;
  }
  async function claimAllNoSigLegacy(ids, from) {
    if (!CFG.claimAllLegacy) throw new Error('no previous claim-all');
    var data = SEL.claimAllMany + word(32) + word(ids.length)
      + ids.map(function (v) { return word(v); }).join('');
    return await send(CFG.claimAllLegacy, data, null, from);
  }

  /// Claim many Flipperz in a single transaction.
  ///
  /// One signature is still needed per Flipper, because the vault binds each to
  /// a token id and nonce and cannot be changed. Those are free and instant.
  /// What this removes is the thirty separate transactions behind them.
  ///
  /// Returns {hash, asked}. The caller should check the vaults afterwards
  /// rather than trust the receipt: a claim that reverts inside the batch is
  /// skipped on purpose, so a success here does not mean every one emptied.
  async function claimManyBatch(ids, from) {
    var v = await vaultAddress();
    if (!v) throw new Error('no vault');
    var p = provider();

    var nonces = [], sigs = [];
    for (var i = 0; i < ids.length; i++) {
      var nRaw = await call(v, SEL.claimNonce + word(ids[i]));
      var nonce = toBig(nRaw) || 0n;
      var toSign = await call(v, SEL.claimHash + word(ids[i]) + word(nonce));
      if (!toSign || toSign === '0x') throw new Error('could not read the claim hash for #' + ids[i]);
      var sig = await p.request({ method: 'personal_sign', params: [toSign, from] });
      nonces.push(nonce);
      sigs.push(String(sig).replace(/^0x/, ''));
    }

    // claimMany(uint256[],uint256[],bytes[])
    var n = ids.length;
    var offIds = 3 * 32;
    var offNonces = offIds + 32 + 32 * n;
    var offSigs = offNonces + 32 + 32 * n;
    var head = word(offIds) + word(offNonces) + word(offSigs);
    var bodyIds = word(n) + ids.map(function (x) { return word(x); }).join('');
    var bodyNonces = word(n) + nonces.map(function (x) { return word(x); }).join('');
    var rel = [], tail = '', cur = 32 * n;
    for (var k = 0; k < sigs.length; k++) {
      rel.push(cur);
      var bytes = sigs[k].length / 2;
      var pad = (32 - (bytes % 32)) % 32;
      tail += word(bytes) + sigs[k] + '00'.repeat(pad);
      cur += 32 + bytes + pad;
    }
    var bodySigs = word(n) + rel.map(function (x) { return word(x); }).join('') + tail;

    var data = SEL.claimMany + head + bodyIds + bodyNonces + bodySigs;
    var hash = await send(CFG.claimBatch, data, null, from);
    return { hash: hash, asked: n };
  }

  // ---- writes
  async function send(to, data, valueWei, from) {
    var p = provider();
    var tx = { from: from, to: to, data: data };
    if (valueWei && valueWei > 0n) tx.value = '0x' + valueWei.toString(16);
    return await p.request({ method: 'eth_sendTransaction', params: [tx] });
  }

  async function mint(quantity, from, priceWei) {
    return await send(CFG.nft, SEL.mint + word(BigInt(quantity)), priceWei * BigInt(quantity), from);
  }

  async function reserveMint(from) {
    return await send(CFG.nft, SEL.reserveMint, 0n, from);
  }

  /// One wallet popup: allow the NFT contract to take the activation burn.
  ///
  /// Refused during a migration freeze, like every other write. It used not to
  /// be, which meant a freeze let an approval through and then blocked the
  /// action it was for: the holder had granted an allowance for nothing.
  async function approveStack(from, amountWei) {
    await noWritesWhileMigrating();
    return await send(CFG.stack, SEL.approve + word(CFG.nft) + word(amountWei), 0n, from);
  }

  // ------------------------------------------------------------- staking
  var _legacyAt = {};   // wallet -> which earlier staking contract holds its stake
  //
  // Lock $FLIP, earn a bonus on what your Flipperz already earn. The
  // contract only ever holds the stakes; the bonus arrives from the keeper
  // as plain ETH with each sweep, so there is nothing here to claim.
  var STK_SEL = {
    stakeTokens: '0x7547c7a3',
    unstakeTokens: '0x608e4dd0',
    setFocus: '0x06bf397a',
    stakes: '0x16934fc4',
    bonusBps: '0x300adb21',
    totalStaked: '0x817b1cd2',
  };

  /// Everything the staking panel shows, in one pass: the stake, its tier,
  /// the wallet's balance and allowance, and the pool total.
  async function stakingInfo(addr) {
    if (!CFG.staking || !CFG.stack) return null;
    var res = await callBatch([
      { to: CFG.staking, data: STK_SEL.stakes + word(addr) },
      { to: CFG.stack, data: SEL.balanceOf + word(addr) },
      { to: CFG.stack, data: SEL.allowance + word(addr) + word(CFG.staking) },
      { to: CFG.staking, data: STK_SEL.totalStaked },
    ]);
    if (!res || res[0] === null) return null;
    var s = String(res[0]).replace(/^0x/, '');
    var amount = BigInt('0x' + (s.slice(0, 64) || '0'));
    var out = {
      amount: amount,
      sinceRound: Number(BigInt('0x' + (s.slice(64, 128) || '0'))),
      focusId: Number(BigInt('0x' + (s.slice(128, 192) || '0'))),
      balance: toBig(res[1]) || 0n,
      allowance: toBig(res[2]) || 0n,
      totalStaked: toBig(res[3]) || 0n,
      bonusBps: 0,
    };
    if (amount > 0n) {
      var b = await call(CFG.staking, STK_SEL.bonusBps + word(amount));
      out.bonusBps = b === null ? 0 : Number(toBig(b));
    }
    return out;
  }

  /// The two numbers the home page shows: how much is locked, by how many.
  async function stakingStats() {
    if (!CFG.staking) return null;
    // The stake lives across the live contract and the earlier ones while
    // people migrate at their own pace, and every one of those stakes earns
    // its bonus. A tile that read only the live contract shrank the number
    // the moment the migration started, which read as money leaving.
    var addrs = [CFG.staking].concat(CFG.stakingLegacyList || (CFG.stakingLegacy ? [CFG.stakingLegacy] : []));
    addrs = addrs.filter(function (a, i) { return a && addrs.indexOf(a) === i; });
    var reqs = [];
    addrs.forEach(function (a) {
      reqs.push({ to: a, data: STK_SEL.totalStaked });
      reqs.push({ to: a, data: '0xdff69787' });     // stakerCount()
    });
    var res = await callBatch(reqs);
    if (!res || res.some(function (r) { return r === null; })) return null;
    var total = 0n;
    var counts = [];
    for (var i = 0; i < addrs.length; i++) {
      total += toBig(res[i * 2]) || 0n;
      counts.push(Number(toBig(res[i * 2 + 1]) || 0n));
    }
    // A wallet mid-migration sits in two contracts at once; summing the raw
    // counts would count it twice. Walk the (small) staker lists and dedupe.
    var stakers = counts.reduce(function (x, y) { return x + y; }, 0);
    try {
      var seen = {};
      var n = 0;
      for (var c = 0; c < addrs.length; c++) {
        for (var off = 0; off < counts[c]; off += 50) {
          var raw = await call(addrs[c], '0xd2521c30' + word(off) + word(50)); // stakersWindow(uint256,uint256)
          if (!raw) throw new Error('window read failed');
          var hex = raw.slice(2);
          // who[] is the first dynamic array: its offset then length then items
          var whoOff = Number(BigInt('0x' + hex.slice(0, 64))) * 2;
          var len = Number(BigInt('0x' + hex.slice(whoOff, whoOff + 64)));
          for (var k = 0; k < len; k++) {
            var wallet = '0x' + hex.slice(whoOff + 64 + k * 64 + 24, whoOff + 64 + (k + 1) * 64);
            if (!seen[wallet]) { seen[wallet] = 1; n++; }
          }
        }
      }
      stakers = n;
    } catch (e) { /* the summed count stands: slightly high beats absent */ }
    return { totalStaked: total, stakers: stakers };
  }

  async function approveStackForStaking(from, amountWei) {
    return await send(CFG.stack, SEL.approve + word(CFG.staking) + word(amountWei), 0n, from);
  }
  async function stakeStack(amountWei, from) {
    return await send(CFG.staking, STK_SEL.stakeTokens + word(amountWei), 0n, from);
  }
  async function unstakeStack(amountWei, from) {
    return await send(CFG.staking, STK_SEL.unstakeTokens + word(amountWei), 0n, from);
  }
  // ------------------------------------------------------------- reforge
  //
  // A fused Flipper's absorbed parts are frozen by the NFT. Reforge is the
  // ladder for that number: burn $FLIP, the average part weight rises, the
  // keeper counts the extra in the split and the next engine reads it
  // natively. Capped at what Top Tier on every part would have given.
  var RF_SEL = {
    reforge: '0x9abcafef',   // reforge(uint256,uint256)
    quote: '0x315f1a41',     // quote(uint256,uint256)
    avgWeight: '0x9f38ac7b',
    headroom: '0xce44dd9b',
    extra: '0x6f2641e1',
    burnedFor: '0x8412b015',
  };
  var RF_RUNGS = [140, 190, 250, 350];

  /// Everything the reforge panel shows for one token: the pool's average,
  /// the room left, what has been added, and the quote for each rung.
  async function reforgeInfo(tokenId, owner) {
    if (!CFG.reforge || !CFG.stack) return null;
    var items = [
      { to: CFG.reforge, data: RF_SEL.avgWeight + word(tokenId) },
      { to: CFG.reforge, data: RF_SEL.headroom + word(tokenId) },
      { to: CFG.reforge, data: RF_SEL.extra + word(tokenId) },
      { to: CFG.reforge, data: RF_SEL.burnedFor + word(tokenId) },
      { to: CFG.stack, data: SEL.allowance + word(owner) + word(CFG.reforge) },
    ];
    RF_RUNGS.forEach(function (r) {
      items.push({ to: CFG.reforge, data: RF_SEL.quote + word(tokenId) + word(r) });
    });
    var res = await callBatch(items);
    if (!res || res[0] === null) return null;
    var out = {
      avg: Number(toBig(res[0]) || 0n),
      headroom: Number(toBig(res[1]) || 0n),
      extra: Number(toBig(res[2]) || 0n),
      burned: toBig(res[3]) || 0n,
      allowance: toBig(res[4]) || 0n,
      quotes: {},
    };
    RF_RUNGS.forEach(function (r, i) { out.quotes[r] = toBig(res[5 + i]) || 0n; });
    return out;
  }
  async function approveStackForReforge(from, amountWei) {
    return await send(CFG.stack, SEL.approve + word(CFG.reforge) + word(amountWei), 0n, from);
  }
  var MIGRATING_MSG = 'Flipperz is moving to its new contract right now. Activating, upgrading, '
    + 'fusing, reforging and changing picks are paused for a few minutes; your Flipper, its tier, '
    + 'its picks and its vault come across exactly as they are. Claims still work.';
  var STALE_MSG = 'This page is out of date: Flipperz has moved to its new contract. Reload the page and try again.';
  // The served contracts.js is the source of truth, not the copy this tab loaded:
  // a tab opened before the move would otherwise keep writing to the retired
  // contract (and a tab opened before the freeze would not know about it). One
  // small no-store fetch before every write; a failed fetch falls back to the
  // loaded config rather than blocking a holder.
  var _liveCfg = { at: 0, migrating: null, nft: null };
  async function liveConfig() {
    if (Date.now() - _liveCfg.at < 20000 && _liveCfg.nft) return _liveCfg;
    try {
      var r = await fetch('/assets/contracts.js?fresh=' + Date.now(), { cache: 'no-store' });
      if (r.ok) {
        var txt = await r.text();
        var m1 = /\n\s*migrating:\s*(true|false)/.exec(txt);
        var m2 = /\n\s*nft:\s*'(0x[0-9a-fA-F]{40})'/.exec(txt);
        if (m1 && m2) { _liveCfg = { at: Date.now(), migrating: m1[1] === 'true', nft: m2[1] }; }
      }
    } catch (e) { /* offline or file:// : use what was loaded */ }
    return _liveCfg;
  }
  async function noWritesWhileMigrating() {
    if (CFG.migrating) throw new Error(MIGRATING_MSG);
    var live = await liveConfig();
    if (live.migrating) throw new Error(MIGRATING_MSG);
    if (live.nft && live.nft.toLowerCase() !== String(CFG.nft).toLowerCase()) throw new Error(STALE_MSG);
  }
  // and once a minute, so an open tab learns about the freeze or the move without a write
  (function watchLive() {
    try {
      if (location.protocol === 'file:') return;
      setInterval(function () {
        liveConfig().then(function (live) {
          var stale = live.nft && live.nft.toLowerCase() !== String(CFG.nft).toLowerCase();
          if (!(live.migrating || stale)) return;
          if (document.getElementById('migratingBanner')) return;
          var b = document.createElement('div');
          b.id = 'migratingBanner';
          b.setAttribute('style', 'position:sticky;top:0;z-index:9999;background:#e8c547;color:#111;'
            + 'font:600 14px/1.4 Menlo,Consolas,monospace;padding:10px 16px;text-align:center');
          b.textContent = stale
            ? 'Flipperz has moved to its new contract. Reload this page to carry on.'
            : 'Flipperz is moving to its new contract right now. Activating, upgrading, fusing, reforging and '
              + 'changing picks are paused for a few minutes. Every Flipper comes across exactly as it is.';
          document.body.insertBefore(b, document.body.firstChild);
        }).catch(function () {});
      }, 60000);
    } catch (e) { /* courtesy only */ }
  })();
  async function reforge(tokenId, targetAvg, from) {
    await noWritesWhileMigrating();
    return await send(CFG.reforge, RF_SEL.reforge + word(tokenId) + word(targetAvg), 0n, from);
  }
  /// The extra weight a reforged Flipper carries, after the fuse bonus, in
  /// the same units as weightOf. Zero for anything unreforged or if the
  /// contract is not deployed, so callers can always add it.
  async function reforgeExtraWeight(tokenId, parts) {
    if (!CFG.reforge) return 0;
    var r = await call(CFG.reforge, RF_SEL.extra + word(tokenId));
    var x = Number(toBig(r) || 0n);
    if (!x) return 0;
    var bonus = parts >= 3 ? 13000 : (parts === 2 ? 12000 : 10000);
    return Math.floor(x * bonus / 10000);
  }

  /// What a wallet still has in the first staking contract, if anything.
  async function legacyStake(addr) {
    // Whichever earlier contract still holds this wallet's stake speaks for
    // it; unstakeLegacy is pointed at the same one via _legacyAt.
    var list = CFG.stakingLegacyList || [CFG.stakingLegacy];
    for (var li = 0; li < list.length; li++) {
      var r = await call(list[li], STK_SEL.stakes + word(addr));
      if (r && toBig('0x' + String(r).slice(2, 66)) > 0n) { _legacyAt[addr.toLowerCase()] = list[li]; break; }
    }
    if (!r) return 0n;
    if (r === null) return 0n;
    var s = String(r).replace(/^0x/, '');
    return BigInt('0x' + (s.slice(0, 64) || '0'));
  }
  async function unstackLegacy(amountWei, from) {
    var at = _legacyAt[from.toLowerCase()] || CFG.stakingLegacy;
    return await send(at, STK_SEL.unstakeTokens + word(amountWei), 0n, from);
  }
  async function setStakeFocus(tokenId, from) {
    return await send(CFG.staking, STK_SEL.setFocus + word(tokenId), 0n, from);
  }

  /// One wallet popup: burn 25,000 $FLIP and wake the Flipper.
  async function activate(id, from) {
    await noWritesWhileMigrating();
    return await send(CFG.nft, SEL.activate + word(id), 0n, from);
  }

  /// Save which stocks this Flipper buys. Until now the picker on the site
  /// only ever changed the page: nothing was sent to the chain, so every
  /// Flipper sat on the contract's own default of 100% USDG. This is the call
  /// that was missing.
  ///
  /// setSplit(uint256,uint8[],uint16[]) - two dynamic arrays, so the encoding
  /// is: id, offset to idx, offset to bps, then each array's length and items.
  async function setSplit(tokenId, idxs, bpsList, from) {
    await noWritesWhileMigrating();
    var eng = await roundsAddress();
    if (!eng) throw new Error('no engine');
    var offIdx = 3 * 32;
    var offBps = offIdx + 32 + 32 * idxs.length;
    var data = SEL.setSplit + word(tokenId) + word(offIdx) + word(offBps)
      + word(idxs.length) + idxs.map(function (v) { return word(v); }).join('')
      + word(bpsList.length) + bpsList.map(function (v) { return word(v); }).join('');
    return await send(eng, data, 0n, from);
  }

  /// What this Flipper is currently set to buy: three asset slots, three
  /// percentages in basis points, and how many of them are in use.
  async function splitOf(tokenId) {
    var eng = await roundsAddress();
    if (!eng) return null;
    var hex = await call(eng, SEL.splitOf + word(tokenId));
    if (!hex || hex === '0x') return null;
    var b = hex.slice(2);
    var out = [];
    var count = Number(BigInt('0x' + b.slice(6 * 64, 7 * 64)));
    for (var i = 0; i < count; i++) {
      out.push({
        idx: Number(BigInt('0x' + b.slice(i * 64, (i + 1) * 64))),
        bps: Number(BigInt('0x' + b.slice((3 + i) * 64, (4 + i) * 64))),
      });
    }
    return out;
  }

  /// What reaching a tier costs in total. Index 0 is the 1x base that
  /// activation itself pays for; 1 to 4 are 1.4x, 1.9x, 2.5x and 3.5x.
  async function tierBurnAt(idx) {
    return toBig(await call(CFG.nft, SEL.tierBurnAt + word(idx)));
  }

  /// How much this Flipper has burned toward its tier so far.
  async function tokenTierBurned(id) {
    return toBig(await readNft('tierBurned', id));
  }

  /// Burn up to a tier. The contract charges the difference from whatever this
  /// Flipper has already burned, so upgrading never pays twice.
  async function upgradeTier(id, tierIdx, from) {
    await noWritesWhileMigrating();
    return await send(CFG.nft, SEL.upgradeTier + word(id) + word(tierIdx), 0n, from);
  }

  /// What a fuse of this many Flipperz burns. Two costs FUSE_BURN_TWO; a third
  /// adds FUSE_BURN_THREE on top. Read from the contract, never hardcoded.
  async function fuseBurn(count) {
    var two = toBig(await call(CFG.nft, SEL.fuseBurnTwo));
    if (count < 3) return two;
    return two + toBig(await call(CFG.nft, SEL.fuseBurnThree));
  }

  // ---------------------------------------------------------- trait workshop
  //
  // Inert until FlipperzCV5 is live: every read here reverts on the current
  // contract, which is reported as workshopLive:false, and nothing calls
  // applySwap unless that says otherwise.

  /// What the chain says about a Flipper's look and its window.
  async function swapState(tokenId) {
    var res = await callBatch([
      { to: CFG.nft, data: SEL.swapConfig + word(tokenId) },
      { to: CFG.nft, data: SEL.swapCount + word(tokenId) },
      { to: CFG.nft, data: SEL.freeWindowAvailable + word(tokenId) },
      { to: CFG.nft, data: SEL.swapBurn },
      // Read fresh, right before a swap is sent, because both can change while
      // the page is open. A Flipper that sold between load and confirm would
      // otherwise take an approval for a burn and then revert NotOwner.
      { to: CFG.nft, data: SEL.ownerOf + word(tokenId) },
      { to: CFG.nft, data: SEL.fusedArt + word(tokenId) },
    ]);
    var live = res[3] !== null && res[3] !== undefined && toBig(res[3]) > 0n;
    var fused = res[5] === null ? 0n : toBig(res[5]);
    var donors = 0;
    if (fused & 0xffffn) donors++;
    if ((fused >> 16n) & 0xffffn) donors++;
    return {
      workshopLive: live,
      config: res[0] === null ? 0n : toBig(res[0]),
      count: res[1] === null ? 0 : Number(toBig(res[1])),
      // null means the read failed, which is NOT the same as "no free window":
      // one is unknown, the other is a promise to charge someone.
      freeWindow: res[2] === null ? null : toBig(res[2]) === 1n,
      burnWei: live ? toBig(res[3]) : 0n,
      owner: res[4] === null ? null : toAddr(res[4]),
      donors: donors,
    };
  }

  /// Everything the page needs to decide what to ask the wallet for: whether
  /// this swap costs anything, and whether the burn is already approved.
  ///
  /// A free window costs nothing and needs no approval, so a holder using
  /// theirs is never shown an approval prompt for a burn that will not happen.
  async function swapCost(tokenId, owner) {
    var st = await swapState(tokenId);
    if (!st.workshopLive) return { workshopLive: false, state: st };
    // A free window that could not be READ is not a free window. Guessing
    // "free" here would send the swap with no approval and let it revert;
    // guessing "paid" would charge someone who had one waiting. Say unknown
    // and let the page stop.
    if (st.freeWindow === null) {
      return { workshopLive: true, unknown: true, state: st };
    }
    if (st.freeWindow) {
      return { workshopLive: true, free: true, needWei: 0n, approved: true, balance: null, state: st };
    }
    var res = await callBatch([
      { to: CFG.stack, data: SEL.balanceOf + word(owner) },
      { to: CFG.stack, data: SEL.allowance + word(owner) + word(CFG.nft) },
    ]);
    var bal = res[0] === null ? null : toBig(res[0]);
    var allow = res[1] === null ? null : toBig(res[1]);
    // An unreadable balance or allowance is unknown, not false. Treating it as
    // false skipped the approval and let the swap revert on allowance, which
    // the page then reported as "not enough $FLIP" to somebody who had plenty.
    if (bal === null || allow === null) {
      return { workshopLive: true, unknown: true, needWei: st.burnWei, state: st };
    }
    return {
      workshopLive: true,
      free: false,
      needWei: st.burnWei,
      balance: bal,
      enough: bal >= st.burnWei,
      approved: allow >= st.burnWei,
      state: st,
    };
  }

  /// Store a chosen look. Burns SWAP_BURN unless a free window is available.
  async function applySwap(tokenId, config, from) {
    await noWritesWhileMigrating();
    var data = SEL.applySwap + word(tokenId) + word(BigInt(config));
    return await send(CFG.nft, data, 0n, from);
  }

  /// Flipperz this wallet sent on with Transfer (the Moved event, which only
  /// the owner can raise) that still sit where they were sent: cold wallets
  /// the holder provably controls. Returns { id: holderAddress }. Only the
  /// moved Flipperz count there, never the rest of that wallet, so moving one
  /// into a stranger's address shows nothing of theirs. Follows a few hops.
  async function coldHeld(addr, _depth, _seen) {
    var depth = _depth || 0;
    var seen = _seen || {};
    seen[String(addr).toLowerCase()] = true;
    var out = {};
    if (depth > 3) return out;
    var moved;
    try {
      moved = await rpcLogsRange({ address: CFG.nft, topics: [MOVED_TOPIC, '0x' + word(addr)] }, CFG.fromBlock, 'latest');
    } catch (e) { return out; }
    if (!moved.length) return out;
    var byTo = {};
    moved.forEach(function (g) {
      var to = toAddr(g.topics[2]);
      if (!to) return;
      (byTo[to.toLowerCase()] = byTo[to.toLowerCase()] || { to: to, ids: {} }).ids[Number(BigInt(g.topics[3]))] = true;
    });
    var tos = Object.keys(byTo).filter(function (k) { return !seen[k]; });
    for (var i = 0; i < tos.length; i++) {
      var rec = byTo[tos[i]];
      seen[tos[i]] = true;
      var ids = Object.keys(rec.ids).map(Number);
      var owners = await callBatch(ids.map(function (id) { return { to: CFG.nft, data: SEL.ownerOf + word(id) }; }));
      ids.forEach(function (id, j) {
        var o = owners[j] && toAddr(owners[j]);
        if (o && o.toLowerCase() === rec.to.toLowerCase()) out[id] = rec.to;
      });
      var deeper = await coldHeld(rec.to, depth + 1, seen);
      Object.keys(deeper).forEach(function (id) { out[id] = deeper[id]; });
    }
    return out;
  }

  /// Send your own Flipperz to another wallet of yours: free, they stay
  /// awake and keep everything. move(address,uint256[]): address, then the
  /// array by hand - offset, length, ids.
  async function move(to, ids, from) {
    await noWritesWhileMigrating();
    var data = SEL.move + word(to) + word(64) + word(ids.length)
      + ids.map(function (id) { return word(id); }).join('');
    return await send(CFG.nft, data, 0n, from);
  }

  /// Whether an address has code: a contract, not a wallet. Null if unreadable.
  async function isContract(addr) {
    try {
      var r = await rpcPost({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [addr, 'latest'] });
      var code = r && (r.result !== undefined ? r.result : r);
      if (typeof code !== 'string') return null;
      // An EIP-7702 delegation (0xef0100 + address) is a wallet that has
      // upgraded itself to a smart account - the Robinhood wallet does this -
      // and it can hold NFTs like any wallet. Only real contract code counts.
      if (/^0xef0100/i.test(code)) return false;
      return code !== '0x';
    } catch (e) { return null; }
  }

  /// Whether the live contract has move() at all (FlipperzCV6). One read,
  /// remembered for the page's life when it says yes; retried when it says
  /// no, so the page notices the upgrade without a reload.
  var _moveLive = false;
  async function moveLive() {
    if (_moveLive) return true;
    for (var attempt = 0; attempt < 3 && !_moveLive; attempt++) {
      if (attempt) await new Promise(function (r) { setTimeout(r, 600 * attempt); });
      try {
        var r = await call(CFG.nft, SEL.heldSince + word(1));
        _moveLive = !!(r && String(r).length >= 66);
      } catch (e) { _moveLive = false; }
    }
    return _moveLive;
  }

  /// Fuse two or three Flipperz into the first one in the list. The rest are
  /// burned. The array is ABI encoded by hand: offset, length, then the ids.
  async function fuse(ids, from) {
    await noWritesWhileMigrating();
    var data = SEL.fuse + word(32) + word(ids.length)
      + ids.map(function (id) { return word(id); }).join('');
    return await send(CFG.nft, data, 0n, from);
  }

  async function waitForTx(hash, onTick) {
    var p = provider();
    for (var i = 0; i < 120; i++) {
      try {
        var r = await p.request({ method: 'eth_getTransactionReceipt', params: [hash] });
        if (r) return r;
      } catch (e) {}
      if (onTick) onTick(i);
      await new Promise(function (res) { setTimeout(res, 2500); });
    }
    return null;
  }

  /// Wait for a transaction and insist it actually succeeded. waitForTx returns
  /// the receipt whatever its status, and a reverted transaction has a receipt
  /// too, so anything that reports success to a holder must come through here.
  async function confirmTx(hash, onTick) {
    var r = await waitForTx(hash, onTick);
    if (!r) throw new Error('still not confirmed. Check your wallet before trying again.');
    if (Number(r.status) !== 1) throw new Error('the transaction failed on chain.');
    return r;
  }

  function fmt(wei, dp) {
    if (wei === null || wei === undefined) return '';
    var s = (Number(wei) / 1e18);
    return s.toLocaleString(undefined, { maximumFractionDigits: dp === undefined ? 4 : dp });
  }

  /// The token address lives on the NFT contract. Resolve it once at load so
  /// every page has it before it paints, instead of each call racing to find
  /// out and showing a zero in the meantime.
  // The token is launched and its address is permanent, so it no longer needs
  // discovering from the chain at all. Discovery stays as a cross-check, but a
  // failed read must not lock the site: the activate button read 'Activation
  // opens when $FLIP is live' for a holder in two browsers because one
  // throttled call returned nothing, the catch swallowed it, and nothing ever
  // retried. That message was true for one week in August and false since.
  var readyPromise = null;
  function ready() {
    if (!readyPromise) {
      readyPromise = readNft('stack').then(function (h) {
        var a = toAddr(h);
        if (a && a !== '0x0000000000000000000000000000000000000000') CFG.stack = a;
        else CFG.stack = CFG.stack || STACK_LIVE;
        return CFG.stack;
      }).catch(function () {
        CFG.stack = CFG.stack || STACK_LIVE;
        return CFG.stack;
      });
    }
    return readyPromise;
  }
  // and never boot with it empty
  if (!CFG.stack) CFG.stack = STACK_LIVE;

  /// $FLIP destroyed forever: the dead address's balance on the token.
  /// Null until the token is wired in at launch.
  async function stackBurned() {
    if (!CFG.stack) await readNft('stack').then(function (h) {
      var a = toAddr(h);
      if (a && a !== '0x0000000000000000000000000000000000000000') CFG.stack = a;
    });
    if (!CFG.stack) return null;
    var hex = await call(CFG.stack, SEL.balanceOf + word('000000000000000000000000000000000000dEaD'));
    return hex === null ? null : toBig(hex);
  }

  /// What share of $FLIP has been burned, 0-100.
  ///
  /// A burn here sends tokens to the dead address rather than reducing
  /// totalSupply, so the denominator is the full mint and the share is honest.
  /// Kept apart from the NFT burn figure on purpose: they are different
  /// supplies and reading one as the other is exactly the confusion to avoid.
  async function stackBurnedPct() {
    var burned = await stackBurned();
    if (burned === null) return null;
    if (!CFG.stack) return null;
    var sup = await call(CFG.stack, SEL.totalSupply);
    if (sup === null) return null;
    var total = toBig(sup);
    if (total === 0n) return null;
    return Number((burned * 1000000n) / total) / 10000;
  }

  /// How many Flipperz exist or can still be minted: 3,000 minus every one
  /// that fusion has destroyed. Falls and never rises.
  async function liveSupply() {
    // How many Flipperz exist right now, which is what totalSupply counts:
    // every one ever minted, the make-good 159 included, less everything
    // fusion has burned.
    //
    // This used to read totalMinted as well and work it out as 3000 minus the
    // burned, from the days when 3,000 was every Flipper there would ever be.
    // It still gave the right answer, but only because totalMinted happens to
    // be exactly 3,000 and the two errors cancelled; the make-good mint has
    // its own counter. Asking the chain the question directly is one call
    // instead of two and stays right if either number ever moves.
    var supply = await readNft('totalSupply');
    return supply === null ? null : Number(BigInt(supply));
  }

  // ---------------------------------------------------------------- vault
  // Earnings in vault mode belong to the token, not the wallet, so every read
  // here is keyed by token id. Nothing needs a wallet connected.
  var _vaultAddr;      // cached: the engine's vault(), read once
  var _assetMeta = {}; // cached: assetIdx -> {token, symbol, decimals}

  // Dollar values come from the same oracle the engine buys at, so the number
  // a holder reads is the number their earnings were actually priced against.
  // USDG is the dollar unit here: quoting 1 ETH into USDG gives ETH in dollars,
  // and quoting 1 ETH into a stock gives that stock per ETH. Dividing the two
  // gives dollars per share without needing an external price feed.
  var _usdIdx = 11;      // USDG
  var _prices;           // cached: {idx: usdPerWholeToken}
  var _pricesAt = 0;

  var PRICE_KEY = 'stackers.prices.v1';

  async function assetUsdPrices() {
    if (_prices && Date.now() - _pricesAt < 120000) return _prices;
    // Last known prices, so a cached page can put a dollar figure on screen
    // without waiting on a node that may be refusing requests. A price a few
    // minutes old is far better than a tile that says nothing.
    if (!_prices) {
      try {
        var saved = JSON.parse(localStorage.getItem(PRICE_KEY) || 'null');
        if (saved && saved.px && Date.now() - saved.at < 3600000) {
          _prices = saved.px;
          _pricesAt = 0;    // usable now, still refreshed below
        }
      } catch (e) { /* no cache, no matter */ }
    }
    var stale = _prices;
    var eng = await roundsAddress();
    if (!eng) return stale || {};
    var ONE = BigInt(10) ** BigInt(18);

    // every asset priced in one request rather than one per asset, which was
    // twelve round trips and most of the wait before a dollar figure appeared
    var meta = await assetMetaAll();
    var n = Object.keys(meta).length;
    if (!n) return stale || {};
    var quotes = await callBatch(Array.from({ length: n }, function (_, i) {
      return { to: eng, data: SEL.twapQuote + word(i) + word(ONE) };
    }));
    // The third engine prices some assets by its own observations rather
    // than a V3 TWAP, and twapQuote reverts for those. Ask spotQuote for any
    // that came back empty; V2 has no spotQuote, so a miss there stays a miss.
    var missing = [];
    for (var m = 0; m < n; m++) if (!quotes[m] || quotes[m].length < 66) missing.push(m);
    if (missing.length) {
      var spots = await callBatch(missing.map(function (i) {
        return { to: eng, data: SPOT_QUOTE_SEL + word(i) + word(ONE) };
      }));
      missing.forEach(function (i, k) { if (spots[k] && spots[k].length >= 66) quotes[i] = spots[k]; });
    }

    var usdgPerEth = toBig(quotes[_usdIdx]);
    if (!usdgPerEth) return stale || {};
    var ethUsd = Number(usdgPerEth) / Math.pow(10, meta[_usdIdx].decimals);

    var out = {};
    out[_usdIdx] = 1;
    out.ethUsd = ethUsd;   // callers pricing raw ETH rather than a holding
    var missing = 0;
    for (var i = 0; i < n; i++) {
      if (i === _usdIdx || !meta[i]) continue;
      var per = toBig(quotes[i]);
      var tokensPerEth = per ? Number(per) / Math.pow(10, meta[i].decimals) : 0;
      if (tokensPerEth > 0) { out[i] = ethUsd / tokensPerEth; continue; }
      // One quote refused by a throttled node used to leave that asset with
      // no price for two minutes, and the partial table was written to
      // localStorage on top. AAPL vanished from every dollar figure on the
      // dashboard for a while. Fall back to the last good price for that
      // asset, and only cache and persist a complete table.
      if (stale && stale[i] !== undefined) out[i] = stale[i];
      else missing++;
    }
    _prices = out;
    _pricesAt = missing ? Date.now() - 100000 : Date.now();   // retry soon if incomplete
    if (!missing) {
      try {
        localStorage.setItem(PRICE_KEY, JSON.stringify({ at: Date.now(), px: out }));
        // and an hourly history, so a price change can be shown even where
        // the node cannot answer for old blocks
        var hist = JSON.parse(localStorage.getItem(PRICE_KEY + '.hist') || '[]');
        if (!hist.length || Date.now() - hist[hist.length - 1].at > 3600000) {
          hist.push({ at: Date.now(), px: out });
          while (hist.length > 48) hist.shift();
          localStorage.setItem(PRICE_KEY + '.hist', JSON.stringify(hist));
        }
      } catch (e) { /* private mode */ }
    }
    return out;
  }

  /// Every asset's USD price as the engine's oracle saw it at an earlier
  /// block. Used for the 24 hour change beside each holding. No caching to
  /// localStorage: this is a one-off read per page.
  var _pxAt = {};
  async function assetUsdPricesAt(block) {
    if (_pxAt[block]) return _pxAt[block];
    var eng = await roundsAddress();
    var meta = await assetMetaAll();
    var n = Object.keys(meta).length;
    if (!eng || !n) return {};
    var ONE = BigInt(10) ** BigInt(18);
    var quotes = await callBatch(Array.from({ length: n }, function (_, i) {
      return { to: eng, data: SEL.twapQuote + word(i) + word(ONE), block: block };
    }));
    var missing = [];
    for (var m = 0; m < n; m++) if (!quotes[m] || quotes[m].length < 66) missing.push(m);
    if (missing.length) {
      var spots = await callBatch(missing.map(function (i) {
        return { to: eng, data: SPOT_QUOTE_SEL + word(i) + word(ONE), block: block };
      }));
      missing.forEach(function (i, k) { if (spots[k] && spots[k].length >= 66) quotes[i] = spots[k]; });
    }
    var usdgPerEth = toBig(quotes[_usdIdx]);
    if (!usdgPerEth) return {};
    var ethUsd = Number(usdgPerEth) / Math.pow(10, meta[_usdIdx].decimals);
    var out = {}; out[_usdIdx] = 1; out.ethUsd = ethUsd;
    for (var i = 0; i < n; i++) {
      if (i === _usdIdx || !meta[i]) continue;
      var per = toBig(quotes[i]);
      var tokensPerEth = per ? Number(per) / Math.pow(10, meta[i].decimals) : 0;
      if (tokensPerEth > 0) out[i] = ethUsd / tokensPerEth;
    }
    _pxAt[block] = out;
    return out;
  }

  /// Percent change of each asset's USD price over the last 24 hours, from
  /// the oracle now against the oracle a day of blocks ago. {idx: pct}.
  var _chg = null, _chgAt = 0;
  async function assetChange24h() {
    if (_chg && Date.now() - _chgAt < 600000) return _chg;
    var now = await assetUsdPrices();
    var then = {}, hours = 24;
    // first choice: the oracle a day of blocks ago
    try {
      var head = await blockTime('latest');
      var back = await blockTime(Math.max(1, head.number - 20000));
      var perBlock = (head.time - back.time) / (head.number - back.number || 1);
      if (perBlock > 0) then = await assetUsdPricesAt(Math.max(1, Math.round(head.number - 86400 / perBlock)));
    } catch (e) { then = {}; }
    // otherwise the oldest snapshot this browser kept (at least an hour old)
    if (!Object.keys(then).length) {
      try {
        var hist = JSON.parse(localStorage.getItem(PRICE_KEY + '.hist') || '[]');
        var old = hist.filter(function (h) { return Date.now() - h.at >= 3600000 && Date.now() - h.at <= 30 * 3600000; })[0];
        if (old) { then = old.px; hours = Math.round((Date.now() - old.at) / 3600000); }
      } catch (e) { /* nothing to compare with */ }
    }
    var out = { hours: hours, chg: {} };
    Object.keys(now).forEach(function (k) {
      if (k === 'ethUsd') return;
      var a = then[k], b = now[k];
      if (a > 0 && b > 0) out.chg[k] = (b / a - 1) * 100;
    });
    _chg = out; _chgAt = Date.now();
    return out;
  }

  /// Dollar total for a list of holdings as returned by vaultHoldings.
  /// Returns null when no price could be read, so the caller can stay silent
  /// rather than print a confident $0.00 that is really 'do not know'.
  async function usdTotal(holdings) {
    if (!holdings || !holdings.length) return 0;
    var px = await assetUsdPrices();
    var sum = 0, known = false;
    holdings.forEach(function (h) {
      var p = px[h.idx];
      if (p === undefined) return;
      known = true;
      sum += (Number(h.amount) / Math.pow(10, h.decimals)) * p;
    });
    return known ? sum : null;
  }

  function fmtUsd(v) {
    if (v === null || v === undefined) return '';
    return '$' + v.toLocaleString(undefined,
      { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  async function vaultAddress() {
    if (_vaultAddr !== undefined) return _vaultAddr;
    var eng = await roundsAddress();
    if (!eng) return CFG.vaultAddr || null;
    var raw = await call(eng, SEL.vault);
    // A failed read is not an answer. This used to cache null and the page
    // told holders 'vault not deployed' about a vault holding their stock,
    // for the rest of the session, because one call happened to be throttled.
    if (raw === null || raw === '0x') return CFG.vaultAddr || null;
    var a = toAddr(raw);
    _vaultAddr = (a && a !== '0x0000000000000000000000000000000000000000')
      ? a : (CFG.vaultAddr || null);
    return _vaultAddr;
  }

  async function assetMeta(idx) {
    if (_assetMeta[idx]) return _assetMeta[idx];
    var eng = await roundsAddress();
    var raw = await call(eng, SEL.assets + word(idx));
    // Asset is a struct; the token address is the first field
    var token = toAddr('0x' + raw.slice(2, 66));
    var meta = { token: token, symbol: '?', decimals: 18 };
    try {
      var sym = await call(token, SEL.symbol);
      meta.symbol = safeSymbol(decodeString(sym)) || '?';
      meta.decimals = Number(toBig(await call(token, SEL.decimals)));
    } catch (e) { /* a token that will not describe itself still shows a balance */ }
    _assetMeta[idx] = meta;
    return meta;
  }

  /// A token's own name, cleaned before it is ever shown. This string comes
  /// from another contract and ends up in the page, so it is reduced here to
  /// the characters a ticker can legitimately contain. Escaping at each place
  /// it is drawn would work until somebody adds one more place and forgets.
  function safeSymbol(raw) {
    if (!raw) return '';
    return String(raw).replace(/[^A-Za-z0-9._-]/g, '').slice(0, 12);
  }

  function decodeString(hex) {
    if (!hex || hex.length < 130) return null;
    var body = hex.slice(2);
    var len = Number(BigInt('0x' + body.slice(64, 128)));
    var chars = body.slice(128, 128 + len * 2);
    var out = '';
    for (var i = 0; i < chars.length; i += 2) out += String.fromCharCode(parseInt(chars.substr(i, 2), 16));
    return out;
  }

  /// One vault's ledger for a token, as [{idx, symbol, amount, decimals, display}].
  async function ledgerOf(vaultAddrHex, tokenId) {
    var raw = await call(vaultAddrHex, SEL.balancesOf + word(tokenId));
    if (!raw || raw === '0x') return [];
    var body = raw.slice(2);
    var amountsOff = Number(BigInt('0x' + body.slice(64, 128))) * 2;
    var len = Number(BigInt('0x' + body.slice(amountsOff, amountsOff + 64)));
    var out = [];
    for (var i = 0; i < len; i++) {
      var amt = BigInt('0x' + body.slice(amountsOff + 64 + i * 64, amountsOff + 128 + i * 64));
      if (amt === 0n) continue;
      var meta = await assetMeta(i);
      out.push({
        idx: i,
        symbol: meta.symbol,
        decimals: meta.decimals,
        amount: amt,
        display: fmtUnits(amt, meta.decimals)
      });
    }
    return out;
  }

  /// Everything a token holds, across the live vault and the previous one,
  /// as [{idx, symbol, amount, decimals, display}], one line per asset.
  async function vaultHoldings(tokenId) {
    var v = await vaultAddress();
    var out = v ? await ledgerOf(v, tokenId) : [];
    var old = await legacyVaultHoldings(tokenId);
    old.forEach(function (h) {
      var cur = out.filter(function (x) { return x.idx === h.idx; })[0];
      if (cur) { cur.amount += h.amount; cur.display = fmtUnits(cur.amount, cur.decimals); }
      else out.push(h);
    });
    out.sort(function (a, b) { return a.idx - b.idx; });
    return out;
  }

  /// What the previous engines' vaults still hold for a token, summed per
  /// asset; [] when there is no previous vault or they are empty for it.
  async function legacyVaultHoldings(tokenId, wallet) {
    var lvs = legacyVaults();
    var out = [];
    if (CFG.nftLegacy && wallet) {
      // the previous vaults answer to the retired token's holder
      var raw = await call(CFG.nftLegacy, SEL.ownerOf + word(tokenId)).catch(function () { return null; });
      var o = raw && raw !== '0x' ? toAddr(raw) : null;
      if (!o || o.toLowerCase() !== String(wallet).toLowerCase()) return [];
    }
    for (var i = 0; i < lvs.length; i++) {
      var led = await ledgerOf(lvs[i], tokenId);
      led.forEach(function (h) {
        var cur = out.filter(function (x) { return x.idx === h.idx; })[0];
        if (cur) { cur.amount += h.amount; cur.display = fmtUnits(cur.amount, cur.decimals); }
        else out.push({ idx: h.idx, symbol: h.symbol, decimals: h.decimals, amount: h.amount, display: h.display });
      });
    }
    out.sort(function (a, b) { return a.idx - b.idx; });
    return out;
  }

  function fmtUnits(amount, decimals) {
    var d = BigInt(10) ** BigInt(decimals || 18);
    var whole = amount / d;
    var frac = ((amount % d) * 10000n) / d;
    return whole.toString() + '.' + frac.toString().padStart(4, '0');
  }

  /// Assets a delivery could not hand over, held against the token until
  /// somebody pushes them. They are real holdings, already bought, so they have
  /// to be visible: a holder should never have money sitting somewhere the site
  /// does not mention.
  async function owedOf(tokenId) {
    var eng = await roundsAddress();
    if (!eng) return [];
    var out = [];
    var count = Number(toBig(await call(eng, SEL.assetCount)));
    for (var i = 0; i < count; i++) {
      var amt = toBig(await call(eng, SEL.owedToken + word(tokenId) + word(i)));
      if (amt === 0n) continue;
      var meta = await assetMeta(i);
      out.push({ idx: i, symbol: meta.symbol, amount: amt, display: fmtUnits(amt, meta.decimals) });
    }
    return out;
  }

  /// Everything these Flipperz have ever been paid, claimed or not.
  ///
  /// Reading the vault's current contents answers a different question: it
  /// drops the moment a holder claims to their wallet, so a wallet that has
  /// taken its stock out would read as having earned nothing. The engine emits
  /// Delivered on every payment, to the vault or straight to a wallet, so the
  /// events are the only record that survives a claim. Anything the engine
  /// owes but has not managed to push is added on top, since it has been
  /// earned and simply has not moved yet.
  ///
  /// Returns [{idx, symbol, amount, decimals, display}], same shape as
  /// vaultHoldings, so callers can price it with usdTotal unchanged.
  var DELIVERED_TOPIC =
    '0x8110a247e3bf84088ca20c991ad431b68293ca3bdfe626df91b9744bf4d7b9ce';

  /// Every dollar the engine has spent buying stock for holders, all time.
  ///
  /// Summed from the ETH each delivery consumed rather than from the current
  /// price of what it bought, so the figure is what was actually put in and
  /// does not move when the market does. One log query plus one price read,
  /// cached for a minute because it is on pages that anyone can load.
  var _paid, _paidAt = 0;
  async function totalPaidUsd() {
    if (_paid !== undefined && Date.now() - _paidAt < 60000) return _paid;
    try {
      var saved = JSON.parse(localStorage.getItem('stackers.paid.v1') || 'null');
      if (saved && !saved.est && Date.now() - saved.at < 120000) { _paid = saved.usd; _paidAt = Date.now(); return _paid; }
    } catch (e) { /* no cache */ }
    var eng = await roundsAddress();
    if (!eng) return null;

    // Ask the site for the total rather than working it out here.
    //
    // There are more than forty thousand Delivered events now and about 1,400
    // more every hour, one per live Flipper per round. Summing them in the
    // browser meant a long run of log queries, most of them refused for being
    // over the node's ten thousand log cap and retried in halves, which is why
    // this tile sat on dots. /api/paid does the scan once, keeps a running
    // total while it is warm, and is cached at the edge, so the usual case is
    // one small request and no chain access at all.
    var wei = null;
    try {
      // Plain request, so the EDGE cache can do its job.
      //
      // This used to carry a per-minute cache buster and no-store, to stop one
      // browser sitting on an old figure. The cost was hidden and large: a
      // unique URL per visitor per minute is a cache miss every time, so every
      // open tab woke the function and made it read the chain. Under real
      // traffic that alone exhausted the upstreams and took the whole site's
      // reads down with it. The endpoint sets s-maxage itself and the figure
      // moves once an hour, so a shared edge copy is both cheaper and correct.
      var r = await fetch('/api/paid', { headers: { Accept: 'application/json' } });
      if (r.ok) {
        var j = await r.json();
        // The endpoint's dollar figure is locked in as it happens: each hour's
        // ETH at what that hour's USDG deliveries got for it. Preferred over
        // repricing the whole history at today's rate, which made an all time
        // total fall on a day ETH dipped.
        if (j && typeof j.usd === 'number' && j.usd > 0) {
          _paid = Math.round(j.usd);
          // The all-time figure can only go up. An answer that is behind the
          // chain (a cold instance still catching up, marked partial) must not
          // pull the tile below the figure this browser already showed.
          // Only a PARTIAL answer defers to what this browser saw before, and
          // only to a figure the endpoint itself gave. The previous rule kept
          // any higher number for a week, so a spot-repriced fallback from an
          // outage (too high by design) sat on the home page for days.
          try {
            var prev = JSON.parse(localStorage.getItem('stackers.paid.v1') || 'null');
            if (prev && !prev.est && prev.usd > _paid && j.partial) _paid = prev.usd;
          } catch (e3) { /* no cache */ }
          // A partial answer is a cold instance still walking the chain, so
          // its total is LOW. Show it only until the full figure arrives:
          // never saved, and re-asked in 30 seconds rather than 60.
          if (j.partial) {
            _paidAt = Date.now() - 30000;
            return _paid;
          }
          _paidAt = Date.now();
          try { localStorage.setItem('stackers.paid.v1', JSON.stringify({ usd: _paid, at: _paidAt })); } catch (e2) {}
          return _paid;
        }
        if (j && j.wei) wei = BigInt(j.wei);
      }
    } catch (e) { /* fall through to reading it the slow way */ }

    if (wei === null) {
      // The endpoint is unreachable or this is running somewhere it does not
      // exist. Slow, but a slow number beats no number. Every engine that ever
      // paid, in one query: an engine change is not a reset.
      var logs = await rpcLogsRange({ address: engineAddresses(), topics: [DELIVERED_TOPIC] },
                                    CFG.fromBlock, 'latest');
      wei = 0n;
      logs.forEach(function (g) {
        var d = String(g.data || '').replace(/^0x/, '');
        if (d.length < 128) return;
        wei += BigInt('0x' + d.slice(0, 64));    // ethIn, what the buy cost
      });
    }
    var px = await assetUsdPrices();
    if (!px || !px.ethUsd) return null;
    _paid = (Number(wei) / 1e18) * px.ethUsd;
    _paidAt = Date.now();
    // an estimate at today's price, never the figure of record: marked so it
    // can never outrank the endpoint's answer later
    try { localStorage.setItem('stackers.paid.v1', JSON.stringify({ at: Date.now(), usd: _paid, est: true })); }
    catch (e) { /* private mode */ }
    return _paid;
  }

  /// The deliveries behind the last lifetimeEarned() call, as a timeline
  /// [{block, wei, idx}] oldest first. For the dashboard's earnings chart.
  var _lastSeries = [];
  function lifetimeSeries() { return _lastSeries.slice(); }

  /// A block's timestamp, seconds. Two of these turn block numbers into
  /// times for a chart, without a per-delivery lookup.
  async function blockTime(n) {
    var j = await rpcPost({ jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber',
                            params: [n === 'latest' ? 'latest' : '0x' + Number(n).toString(16), false] });
    if (!j || !j.result) throw new Error('no block');
    return { number: Number(BigInt(j.result.number)), time: Number(BigInt(j.result.timestamp)) };
  }

  /// What these Flipperz have earned for `owner`, since each one arrived in
  /// that wallet. Without `owner`, the tokens' whole history.
  ///
  /// A Flipper bought on a marketplace carries its vault with it, but not
  /// its past: showing the previous owner's hours as the buyer's "total
  /// earned" confused people about what they had actually made. So each
  /// token's scan starts at the block it last arrived in this wallet (the
  /// mint block for a minter, so nothing changes for them). A `move` between
  /// your own wallets (FlipperzCV6) does NOT restart it: tokensOf follows the
  /// move back to where the run of ownership really began.
  async function lifetimeEarned(tokenIds, owner) {
    var eng = await roundsAddress();
    if (!eng || !tokenIds || !tokenIds.length) return [];
    var since = {};
    if (owner) {
      // The arrival map decides whose history counts. Falling back to the
      // full history when this read failed showed buyers the previous
      // owner's earnings as their own; wrong numbers are worse than no
      // numbers, so retry and then refuse.
      var key = owner.toLowerCase();
      for (var att = 0; att < 3 && !_receivedAt[key]; att++) {
        try { await tokensOf(owner); } catch (e) {
          await new Promise(function (r) { setTimeout(r, 500 * (att + 1)); });
        }
      }
      if (!_receivedAt[key]) throw new Error('delivery history incomplete');
      since = _receivedAt[key];
      // A Flipper this wallet FUSED AWAY earned for this wallet while it
      // lived, and fusing must never shrink the total. A burn out of the
      // wallet keeps its history; a sale hands it to the buyer. Burned
      // tokens receive no deliveries afterwards, so the arrival clip alone
      // is the whole clip.
      try {
        var ZERO = '0'.repeat(64);
        var burnt = await rpcLogsRange({
          address: CFG.nftLegacy ? [CFG.nft, CFG.nftLegacy] : CFG.nft,
          topics: [TRANSFER_TOPIC, '0x' + word(owner), '0x' + ZERO]
        }, CFG.fromBlock, 'latest');
        var extra = [];
        burnt.forEach(function (g) {
          var id = Number(BigInt(g.topics[3]));
          if (since[id] && tokenIds.indexOf(id) === -1 && extra.indexOf(id) === -1) extra.push(id);
        });
        if (extra.length) tokenIds = tokenIds.concat(extra);
      } catch (e) { /* the owned tokens still count; the fused history returns next load */ }
    }
    // Ask for this holder's deliveries only.
    //
    // tokenId is an indexed topic, so the node can filter server side. The
    // first version pulled every Delivered event in the collection and sifted
    // them in the browser, which meant downloading more than ten thousand logs
    // to find a handful. Past ten thousand the node refuses outright, and just
    // under it the response is large enough that the proxy times out at
    // random. Filtering by topic returns a few rows instead of megabytes.
    var logs = [];

    // One query for MANY Flipperz, not one per Flipper.
    //
    // tokenId is an indexed topic and JSON-RPC lets a topic position carry a
    // LIST of values, matched as OR. Asking per token meant a wallet with
    // thirty Flipperz made thirty deep scans of millions of blocks each, and
    // the page crawled or timed out; splitting wallets was the only way round
    // it. Batched, the same wallet makes one or two queries.
    //
    // The scan starts at the OLDEST arrival in the batch, because one range
    // has to serve every token in it, and each token's own rows are trimmed to
    // its own arrival afterwards. Reading a little wider costs one pass; it
    // never adds someone else's history to a total.
    var IDS_PER_QUERY = 40;
    var fetchMany = function (ids) {
      var from = ids.reduce(function (lo, id) {
        var s0 = since[id] || CFG.fromBlock;
        return s0 < lo ? s0 : lo;
      }, Infinity);
      if (!isFinite(from)) from = CFG.fromBlock;
      return rpcLogsRange({
        address: engineAddresses(),
        topics: [DELIVERED_TOPIC, ids.map(function (id) { return '0x' + word(id); })]
      }, from, 'latest').catch(function () { return null; });
    };

    for (var b = 0; b < tokenIds.length; b += IDS_PER_QUERY) {
      var slice = tokenIds.slice(b, b + IDS_PER_QUERY);
      if (b) await new Promise(function (r) { setTimeout(r, 200); });
      var got = await fetchMany(slice);
      for (var attempt = 0; attempt < 2 && got === null; attempt++) {
        await new Promise(function (r) { setTimeout(r, 600 * (attempt + 1)); });
        got = await fetchMany(slice);
      }
      // a token whose history could not be read must not read as zero earned
      if (got === null) throw new Error('delivery history incomplete');
      // trim each token's rows to when IT arrived in this wallet
      got.forEach(function (g) {
        if (!g.topics || g.topics.length < 2) return;
        var id = Number(BigInt(g.topics[1]));
        var s0 = since[id];
        if (s0 && Number(BigInt(g.blockNumber)) < s0) return;
        logs.push(g);
      });
    }

    var totals = {};   // assetIdx -> BigInt of tokens received
    // The same deliveries as a timeline, kept for the dashboard's chart:
    // (block, ETH spent) per delivery, oldest first. Nothing extra is read.
    var series = [];
    logs.forEach(function (g) {
      if (!g.topics || g.topics.length < 3) return;
      var idx = Number(BigInt(g.topics[2]));
      // data is (ethIn, out); the shares received are the second word
      var d = String(g.data || '').replace(/^0x/, '');
      if (d.length < 128) return;
      var got = BigInt('0x' + d.slice(64, 128));
      totals[idx] = (totals[idx] || 0n) + got;
      series.push({ block: Number(BigInt(g.blockNumber)), wei: BigInt('0x' + d.slice(0, 64)), idx: idx });
    });
    series.sort(function (a, b) { return a.block - b.block; });
    _lastSeries = series;

    // earned but still stuck in the engine, batched rather than twelve
    // separate calls per token
    var owedAll = await owedMany(tokenIds);
    Object.keys(owedAll).forEach(function (id) {
      owedAll[id].forEach(function (o) {
        totals[o.idx] = (totals[o.idx] || 0n) + o.amount;
      });
    });

    // The gacha, accounted net so nothing is double counted: spins spend
    // USDG the engine already delivered, so every spin comes OFF the total,
    // sell-back money goes back ON, and a card still held counts at its
    // insured value. Pull a $70 card for a $25.75 spin and the total rises
    // by the ~$44 actually made; sell it later and the insured value is
    // swapped for the cash.
    if (owner && CFG.gacha) {
      try {
        var SELLBACK_SETTLED = '0x5fdfc59c588f8359640f5808373cf6ef48f47f488c1882c7e58b2b7e5489243f';
        var SPIN_PAID = '0xce79bb8aacb429b0511bd06b45493027e23d7e10cf1d764867ad38580a43543e';
        var gnet = 0n;
        var paid = await rpcLogsRange({
          address: CFG.gacha,
          topics: [SELLBACK_SETTLED, null, '0x' + word(owner)]
        }, CFG.fromBlock, 'latest');
        paid.forEach(function (g) {
          var d = String(g.data || '').replace(/^0x/, '');
          if (d.length >= 64) gnet += BigInt('0x' + d.slice(0, 64));
        });
        var spins = await rpcLogsRange({
          address: CFG.gacha,
          topics: [SPIN_PAID, null, '0x' + word(owner)]
        }, CFG.fromBlock, 'latest');
        spins.forEach(function (g) {
          var d = String(g.data || '').replace(/^0x/, '');
          if (d.length >= 64) gnet -= BigInt('0x' + d.slice(0, 64));
        });
        // cards still in hand, at insured value (claimed NFTs included:
        // taking the real card to a Solana wallet is keeping it)
        try {
          var gw = await fetch('/api/gacha/wallet/' + owner, { cache: 'no-store' });
          var gj = await gw.json();
          (gj.cards || []).forEach(function (c) {
            if (c.state === 'held' || c.state === 'withdrawn') {
              gnet += BigInt(Math.round(Number(c.insured || 0) * 1e6));
            }
          });
        } catch (e2) { /* no service, count the cash flows alone */ }
        if (gnet !== 0n) {
          var metaAll = await assetMetaAll();
          var usdgIdx = null;
          Object.keys(metaAll).forEach(function (k) {
            if (String(metaAll[k].token || '').toLowerCase() === CFG.usdg.toLowerCase()) usdgIdx = Number(k);
          });
          if (usdgIdx !== null) totals[usdgIdx] = (totals[usdgIdx] || 0n) + gnet;
        }
      } catch (e) { /* the gacha read failing must not hide engine earnings */ }
    }

    var out = [];
    var keys = Object.keys(totals).map(Number).sort(function (a, b) { return a - b; });
    for (var k = 0; k < keys.length; k++) {
      var ix = keys[k];
      if (!totals[ix]) continue;
      var meta = await assetMeta(ix);
      out.push({
        idx: ix, symbol: meta.symbol, amount: totals[ix],
        decimals: meta.decimals, display: fmtUnits(totals[ix], meta.decimals)
      });
    }
    return out;
  }

  /// Permissionless: anyone can push them, and they can only go to the owner.
  /// `engine` names which engine holds the slot (owedMany reports it); the
  /// live one when not given.
  async function claimOwed(tokenId, assetIdx, from, engine) {
    var eng = engine || await roundsAddress();
    return await send(eng, SEL.claimOwed + word(tokenId) + word(assetIdx), null, from);
  }

  /// Take one asset out. The way through when another asset in the same vault
  /// refuses to move and the sweep cannot complete.
  async function claimOneAsset(tokenId, assetIdx, from) {
    var v = await vaultAddress();
    if (!v) throw new Error('the vault is not deployed yet');
    return await send(v, SEL.claimOne + word(tokenId) + word(assetIdx), null, from);
  }

  /// false means VAULT (the default), true means collect straight to the wallet
  async function isCollectMode(tokenId) {
    var eng = await roundsAddress();
    if (!eng) return false;
    return toBig(await call(eng, SEL.collectMode + word(tokenId))) === 1n;
  }

  async function setCollectMode(tokenId, collect, from) {
    await noWritesWhileMigrating();
    var eng = await roundsAddress();
    return await send(eng, SEL.setCollectMode + word(tokenId) + word(collect ? 1 : 0), null, from);
  }

  /// Take everything this token holds. Always pays the token's current owner.
  async function claimVault(tokenId, from) {
    var v = await vaultAddress();
    if (!v) throw new Error('the vault is not deployed yet');
    return await send(v, SEL.claim + word(tokenId), null, from);
  }

  /// Take everything a token holds without paying gas: the owner signs a
  /// message, our relay submits it and pays. The assets still go to the owner,
  /// because paying the owner is the only thing `claimFor` can do. If the relay
  /// is unavailable this throws and the caller falls back to a normal claim, so
  /// nobody's money ever depends on our server.
  /// Is the free relay actually switched on?
  ///
  /// Asked before a signature is requested, not after. The relay signs nothing
  /// and spends nothing when it is off, but the client used to collect the
  /// holder's signature first and only then discover it: every claim cost a
  /// signature that was thrown away, and then a transaction the holder paid for
  /// anyway. Probing is one cheap request and the answer is remembered.
  var _relayOn = null;
  async function relayAvailable() {
    if (_relayOn !== null) return _relayOn;
    try {
      var r = await fetch('/api/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ probe: true })
      });
      // 503 is the relay saying it is switched off; 404/405/501 is a host with
      // no relay at all (a local copy, a static mirror). Anything else,
      // including the 400 a probe rightly earns, means it is there and
      // listening.
      _relayOn = [503, 404, 405, 501].indexOf(r.status) === -1;
    } catch (e) {
      _relayOn = false;
    }
    return _relayOn;
  }

  /// Claim many, gasless, in one transaction.
  ///
  /// A signature per Flipper, which the vault requires and which costs nothing,
  /// then the relay submits them all as a single call and pays for it. This is
  /// the combination worth having: the holder signs, pays no gas, and waits on
  /// one transaction rather than thirty.
  ///
  /// Throws if the relay will not take it, so the caller can fall back to
  /// sending the batch itself or to claiming one at a time.
  async function claimManyGasless(ids, from, onProgress) {
    var v = await vaultAddress();
    if (!v) throw new Error('the vault is not deployed yet');
    var p = provider();
    if (!p) throw new Error('no wallet connected');
    if (!(await relayAvailable())) throw new Error('the free relay is switched off');

    var claims = [];
    for (var i = 0; i < ids.length; i++) {
      if (onProgress) onProgress(i, ids.length);
      var nRaw = await call(v, SEL.claimNonce + word(ids[i]));
      if (nRaw === null || nRaw === '0x') {
        throw new Error('could not read the chain, try again in a moment');
      }
      var nonce = Number(toBig(nRaw));
      var toSign = await call(v, SEL.claimHash + word(ids[i]) + word(nonce));
      if (!toSign || toSign === '0x') throw new Error('could not read the claim hash');
      var sig = await p.request({ method: 'personal_sign', params: [toSign, from] });
      claims.push({ tokenId: Number(ids[i]), nonce: nonce, signature: sig });
    }

    var r = await fetch('/api/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claims: claims })
    });
    var j = await r.json().catch(function () { return {}; });
    if (j.txHash) return { hash: j.txHash, claimed: j.claimed || claims.length };
    var e = new Error(j.error || 'the relay could not submit the batch');
    e.status = r.status;
    // anything other than a clean refusal may already be on its way
    if (!(r.status === 400 || r.status === 409 || r.status === 413 || r.status === 429)) {
      e.submitted = true;
    }
    throw e;
  }

  async function claimGasless(tokenId, from) {
    var v = await vaultAddress();
    if (!v) throw new Error('the vault is not deployed yet');
    var p = provider();
    if (!p) throw new Error('no wallet connected');
    // ask before signing, so a switched off relay does not cost a signature
    if (!(await relayAvailable())) throw new Error('the free relay is switched off');

    var nonceRaw = await call(v, SEL.claimNonce + word(tokenId));
    if (nonceRaw === null || nonceRaw === '0x') {
      // a failed read would look like nonce zero and waste the holder's
      // signature on a claim the contract is certain to refuse
      throw new Error('could not read the chain, try again in a moment');
    }
    var nonce = Number(toBig(nonceRaw));
    // the contract tells us the exact 32 bytes to sign, so nothing has to be
    // hashed here and the two can never disagree
    var toSign = await call(v, SEL.claimHash + word(tokenId) + word(nonce));
    var sig = await p.request({ method: 'personal_sign', params: [toSign, from] });

    var r;
    try {
      r = await fetch('/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tokenId: tokenId, nonce: nonce, signature: sig })
      });
    } catch (netErr) {
      // The request never completed, so we cannot know whether it was acted on.
      // Treating that as "nothing happened" would send a second, paid claim for
      // something that may already be on its way.
      var ne = new Error('could not reach the relay. Check before trying again.');
      ne.submitted = true;
      throw ne;
    }
    var j = await r.json().catch(function () { return {}; });
    if (j.txHash) return j.txHash;

    // Only these prove that nothing was signed: the relay refused the claim
    // before it ever reached a signer. Anything else, including a 500 or a
    // timeout, may mean a transaction is already out there.
    var provesNothingSent = (r.status === 400 || r.status === 409 ||
                             r.status === 413 || r.status === 429 || r.status === 503);
    var e = new Error(j.error || 'the relay could not submit it');
    e.status = r.status;
    if (!provesNothingSent) e.submitted = true;
    throw e;
  }

  // ------------------------------------------------------------ into margin
  //
  // Turning earned stock into USDG, so it can be used as margin without going
  // to an exchange and back.
  //
  // Every asset the engine buys is reached through a Uniswap V3 route it
  // already stores: WETH -fee1-> mid -fee2-> token, where `mid` is USDG for
  // every stock but META. Selling back to USDG is therefore the same route
  // walked backwards, and the fees come off the engine rather than out of a
  // table here. A hardcoded fee tier would be wrong the day an asset is
  // re-registered against a different pool, and a swap sent with the wrong fee
  // does not fail cleanly: it reverts after the wallet has already been asked
  // to sign.

  var ROUTE_KEY = 'stackers.assetRoutes.v2';   // v2: the shape now carries a v3 flag
  var LEG_OF_SEL = '0x06535396';   // legOf(uint8,uint8)
  var SPOT_QUOTE_SEL = '0x8f45e94b';   // spotQuote(uint8,uint256)
  var _routes;
  async function assetRoutes() {
    if (_routes) return _routes;
    var eng = await roundsAddress();
    if (!eng) return null;
    try {
      var cached = JSON.parse(localStorage.getItem(ROUTE_KEY) || 'null');
      if (cached && cached.eng === eng && cached.routes) {
        _routes = cached.routes;
        return _routes;
      }
    } catch (e) { /* a corrupt cache is just a cache miss */ }

    var meta = await assetMetaAll();
    var n = Object.keys(meta).length;
    if (!n) return null;

    // Read, and read again if the node was busy.
    //
    // Loading this cold fires two batched reads back to back, and the node
    // rate limits well inside that: the second batch comes back short and the
    // whole conversion panel then tells a holder their stock cannot be read.
    // One unhurried retry clears it, and these values change so rarely that
    // the answer is worth keeping across visits rather than asked for again.
    var raws;
    for (var attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(function (r) { setTimeout(r, 900); });
      raws = await callBatch(Array.from({ length: n }, function (_, i) {
        return { to: eng, data: SEL.assets + word(i) };
      }));
      // A short answer is a failed read, not an asset with no route. Caching
      // one would leave every later swap building a path out of zero
      // addresses, which is a swap that reverts after the wallet has signed.
      // V2's Asset is eight words, V3's is seven; either is a full answer
      if (!raws.some(function (r) { return !r || r.length < 2 + 64 * 7; })) break;
      raws = null;
    }
    if (!raws) return null;

    var out = {};
    for (var i = 0; i < n; i++) {
      var b = raws[i].slice(2);
      var at = function (k) { return b.slice(k * 64, (k + 1) * 64); };
      var v3 = b.length === 64 * 7;
      // V2: (token, pool1, pool2, mid, fee1, fee2, isStock, exists)
      // V3: (token, isStock, exists, floorMode, legCount, slipBps, maxPerRound)
      // The third engine keeps its routes as legs (legOf), not as a mid and
      // two fees, so those read as empty here and anything that builds a
      // swap path from them must ask the engine for the legs instead.
      out[i] = v3 ? {
        token: toAddr('0x' + at(0)),
        mid: null,
        fee1: 0,
        fee2: 0,
        isStock: BigInt('0x' + at(1)) === 1n,
        v3: true
      } : {
        token: toAddr('0x' + at(0)),
        mid: toAddr('0x' + at(3)),
        fee1: Number(BigInt('0x' + at(4))),
        fee2: Number(BigInt('0x' + at(5))),
        isStock: BigInt('0x' + at(6)) === 1n
      };
    }
    _routes = out;
    try { localStorage.setItem(ROUTE_KEY, JSON.stringify({ eng: eng, routes: out })); }
    catch (e) { /* private mode */ }
    return out;
  }

  var ZERO_ADDR = '0x0000000000000000000000000000000000000000';

  /// A packed V3 path from one asset to USDG: address, fee, address, ...
  async function usdgPath(idx) {
    var routes = await assetRoutes();
    if (!routes || !routes[idx] || idx === _usdIdx) return null;
    var a = routes[idx];
    var hex = function (n, bytes) { return BigInt(n).toString(16).padStart(bytes * 2, '0'); };
    var addr = function (s) { return s.toLowerCase().replace(/^0x/, ''); };

    // The third engine keeps routes as legs. Walk them backwards to build the
    // sell path, and only if every leg is a V3 pool: a V2 or V4 leg cannot be
    // expressed as a V3 router path, and null here means 'not sellable from
    // this page', which the page already says.
    if (a.v3) {
      var eng = await roundsAddress();
      var araw = await call(eng, SEL.assets + word(idx));
      if (!araw || araw.length < 2 + 64 * 7) return null;
      var legCount = Number(BigInt('0x' + araw.slice(2 + 64 * 4, 2 + 64 * 5)));
      var legs = [];
      for (var j = 0; j < legCount; j++) {
        var lr = await call(eng, LEG_OF_SEL + word(idx) + word(j));
        if (!lr || lr.length < 2 + 64 * 7) return null;
        var lb = lr.slice(2);
        var kind = Number(BigInt('0x' + lb.slice(0, 64)));
        if (kind !== 2) return null;
        legs.push({ tokenIn: toAddr('0x' + lb.slice(64, 128)), tokenOut: toAddr('0x' + lb.slice(128, 192)),
                    fee: Number(BigInt('0x' + lb.slice(256, 320))) });
      }
      if (!legs.length) return null;
      var usdA = routes[_usdIdx];
      var path = addr(a.token);
      for (var k = legs.length - 1; k >= 0; k--) {
        path += hex(legs[k].fee, 3) + addr(legs[k].tokenIn);
        if (usdA && legs[k].tokenIn.toLowerCase() === usdA.token.toLowerCase()) return '0x' + path;
      }
      // ended at WETH: on through the engine's own WETH->USDG leg
      if (!usdA) return null;
      var uraw = await call(eng, LEG_OF_SEL + word(_usdIdx) + word(0));
      if (!uraw || uraw.length < 2 + 64 * 7) return null;
      var ufee = Number(BigInt('0x' + uraw.slice(2 + 64 * 4, 2 + 64 * 5)));
      return '0x' + path + hex(ufee, 3) + addr(usdA.token);
    }

    // The ordinary case: the asset was bought through USDG, so one hop sells
    // it back. META has no USDG pool and is bought straight off WETH, so it
    // goes home the long way, through WETH and the same pool the engine uses
    // to reach USDG in the first place.
    if (a.mid && a.mid !== ZERO_ADDR) {
      return '0x' + addr(a.token) + hex(a.fee2, 3) + addr(a.mid);
    }
    var usd = routes[_usdIdx];
    if (!usd) return null;
    var weth = await wethAddress();
    if (!weth) return null;
    return '0x' + addr(a.token) + hex(a.fee1, 3) + addr(weth)
      + hex(usd.fee1, 3) + addr(usd.token);
  }

  var _weth;
  async function wethAddress() {
    if (_weth) return _weth;
    var eng = await roundsAddress();
    if (!eng) return null;
    var raw = await call(eng, SEL.weth);
    if (!raw || raw.length < 66) return null;
    _weth = toAddr('0x' + raw.slice(2, 66));
    return _weth;
  }

  /// What the wallet holds of every asset, priced. Stocks only, since USDG is
  /// already margin and needs no converting.
  async function walletAssets(owner) {
    var meta = await assetMetaAll();
    var routes = await assetRoutes();
    var n = Object.keys(meta).length;
    if (!n || !routes) return null;
    var idxs = [];
    for (var i = 0; i < n; i++) if (i !== _usdIdx && routes[i]) idxs.push(i);

    var bals = await callBatch(idxs.map(function (i) {
      return { to: routes[i].token, data: SEL.balanceOf + word(owner) };
    }));
    // A throttled read here would otherwise read as an empty wallet, and the
    // page would tell a holder they have no stock to convert.
    if (bals.some(function (b) { return b === null; })) return null;

    var px = await assetUsdPrices();
    var out = [];
    for (var k = 0; k < idxs.length; k++) {
      var raw = toBig(bals[k]);
      if (!raw) continue;
      var ix = idxs[k];
      var amount = Number(raw) / Math.pow(10, meta[ix].decimals);
      out.push({
        idx: ix,
        symbol: meta[ix].symbol,
        decimals: meta[ix].decimals,
        raw: raw,
        amount: amount,
        usd: px && px[ix] ? amount * px[ix] : null
      });
    }
    out.sort(function (a, b) { return (b.usd || 0) - (a.usd || 0); });
    return out;
  }

  /// The wallet's own ETH, for checking there is enough left to pay gas.
  async function ethBalance(owner) {
    var r = await rpcPost({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance',
                            params: [owner, 'latest'] });
    if (!r || !r.result) return null;
    return BigInt(r.result);
  }

  async function assetAllowance(idx, owner) {
    var routes = await assetRoutes();
    if (!routes || !routes[idx]) return 0n;
    var raw = await call(routes[idx].token, SEL.allowance + word(owner) + word(CFG.router));
    return toBig(raw) || 0n;
  }

  async function approveAsset(idx, from, amountWei) {
    var routes = await assetRoutes();
    if (!routes || !routes[idx]) throw new Error('no route for that asset');
    return await send(routes[idx].token,
      SEL.approve + word(CFG.router) + word(amountWei), null, from);
  }

  /// Sell one asset into USDG through the router.
  ///
  /// `minOut` is the caller's floor, in USDG's own units. It is required
  /// rather than defaulted to zero: a swap with no floor is a swap that can be
  /// sandwiched for everything it is worth, and the one place that is easiest
  /// to forget is the place it costs a holder real money.
  async function swapToUsdg(idx, amountRaw, minOut, from) {
    var path = await usdgPath(idx);
    if (!path) throw new Error('no USDG route for that asset');
    if (minOut === undefined || minOut === null) throw new Error('a minimum out is required');
    var bytes = path.slice(2);
    var len = bytes.length / 2;
    var padded = bytes + '0'.repeat((32 - (len % 32 || 32)) * 2);
    // one struct argument, dynamic because the path is: an offset to the
    // tuple, then the tuple's own head, then the path's length and bytes
    var data = SEL.exactInput
      + word(32)
      + word(128)          // where the path sits inside the tuple
      + word(from)
      + word(amountRaw)
      + word(minOut)
      + word(len)
      + padded;
    return await send(CFG.router, data, null, from);
  }

  window.stackersContracts = {
    claimGasless: claimGasless,
    claimManyBatch: claimManyBatch,
    claimManyGasless: claimManyGasless,
    relayAvailable: relayAvailable,
    claimAllApproved: claimAllApproved,
    approveClaimAll: approveClaimAll,
    revokeClaimAll: revokeClaimAll,
    claimAllNoSig: claimAllNoSig,
    claimVaultLegacy: claimVaultLegacy,
    claimCallLegacy: claimCallLegacy,
    claimCallsLegacy: claimCallsLegacy,
    legacyVaults: legacyVaults,
    claimOneAssetLegacy: claimOneAssetLegacy,
    claimAllApprovedLegacy: claimAllApprovedLegacy,
    claimAllNoSigLegacy: claimAllNoSigLegacy,
    legacyVaultHoldings: legacyVaultHoldings,
    engineAddresses: engineAddresses,
    lifetimeSeries: lifetimeSeries,
    blockTime: blockTime,
    convertStatus: convertStatus,
    setConvert: setConvert,
    approveUsdgForConvert: approveUsdgForConvert,
    convertedTotals: convertedTotals,
    batchSupported: batchSupported,
    sendCalls: sendCalls,
    waitForCalls: waitForCalls,
    claimCall: claimCall,
    splitCall: splitCall,
    assetRoutes: assetRoutes,
    usdgPath: usdgPath,
    walletAssets: walletAssets,
    assetAllowance: assetAllowance,
    approveAsset: approveAsset,
    swapToUsdg: swapToUsdg,
    ethBalance: ethBalance,
    usdIndex: function () { return _usdIdx; },
    owedOf: owedOf,
    claimOwed: claimOwed,
    claimOneAsset: claimOneAsset,
    vaultAddress: vaultAddress,
    vaultHoldings: vaultHoldings,
    ledgerOf: ledgerOf,
    isCollectMode: isCollectMode,
    setCollectMode: setCollectMode,
    claimVault: claimVault,
    fmtUnits: fmtUnits,
    assetUsdPrices: assetUsdPrices,
    assetChange24h: assetChange24h,
    usdTotal: usdTotal,
    fmtUsd: fmtUsd,
    lifetimeEarned: lifetimeEarned,
    totalPaidUsd: totalPaidUsd,
    liveSupply: liveSupply,
    stackBurned: stackBurned,
    stackBurnedPct: stackBurnedPct,
    callBatch: callBatch,
    assetMetaAll: assetMetaAll,
    stackerBundle: stackerBundle,
    owedMany: owedMany,
    tokensOf: tokensOf,
    tokensOfLegacyOnly: tokensOfLegacyOnly,
    mapLimited: mapLimited,
    tokenInfo: tokenInfo,
    pendingEth: pendingEth,
    roundsAddress: roundsAddress,
    stackAllowance: stackAllowance,
    stakingInfo: stakingInfo,
    stakingStats: stakingStats,
    approveStackForStaking: approveStackForStaking,
    stakeStack: stakeStack,
    unstakeStack: unstakeStack,
    legacyStake: legacyStake,
    unstakeLegacy: unstackLegacy,
    reforgeInfo: reforgeInfo,
    reforge: reforge,
    approveStackForReforge: approveStackForReforge,
    reforgeExtraWeight: reforgeExtraWeight,
    RF_RUNGS: RF_RUNGS,
    setStakeFocus: setStakeFocus,
    activateBurn: activateBurn,
    approveStack: approveStack,
    activate: activate,
    fuse: fuse,
    setSplit: setSplit,
    splitOf: splitOf,
    upgradeTier: upgradeTier,
    tokenTierBurned: tokenTierBurned,
    tierBurnAt: tierBurnAt,
    fuseBurn: fuseBurn,
    swapState: swapState,
    swapCost: swapCost,
    applySwap: applySwap,
    move: move,
    moveLive: moveLive,
    coldHeld: coldHeld,
    receivedAt: function (addr) { return _receivedAt[String(addr).toLowerCase()] || null; },
    isContract: isContract,
    cfg: CFG,
    mintState: mintState,
    mint: mint,
    reserveMint: reserveMint,
    waitForTx: waitForTx,
    confirmTx: confirmTx,
    stackBalance: stackBalance,
    ready: ready,
    fmt: fmt
  };
})();

// The move banner: shown on every page while CFG.migrating is true.
(function () {
  try {
    if (!window.stackersContracts || !window.stackersContracts.cfg.migrating) return;
    var paint = function () {
      if (document.getElementById('migratingBanner')) return;
      var b = document.createElement('div');
      b.id = 'migratingBanner';
      b.setAttribute('style', 'position:sticky;top:0;z-index:9999;background:#e8c547;color:#111;'
        + 'font:600 14px/1.4 Menlo,Consolas,monospace;padding:10px 16px;text-align:center');
      b.textContent = 'Flipperz is moving to its new contract right now. Activating, upgrading, fusing, reforging and '
        + 'changing picks are paused for a few minutes. Every Flipper comes across exactly as it is: same id, same '
        + 'owner, same tier, same picks, same vault. Nothing to do on your side.';
      document.body.insertBefore(b, document.body.firstChild);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint); else paint();
  } catch (e) { /* the banner is a courtesy */ }
})();
