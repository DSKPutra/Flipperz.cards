// Flipperz wallet connect - any injected EVM wallet (MetaMask, Rabby, Coinbase, Brave, OKX...)
(function () {
  var CHAIN_HEX = '0x1237'; // Robinhood Chain 4663
  var STORE = 'stackers.wallet.disconnected';
  var state = { addr: null, chain: null };
  var menu = null;

  // ------------------------------------------------------ finding wallets
  //
  // Every wallet used to fight over window.ethereum, and whichever won got the
  // connection whether the holder wanted it or not. Somebody with MetaMask,
  // Rabby and Phantom installed had no way to choose, and Robinhood Wallet
  // users could not connect at all.
  //
  // EIP-6963 fixed that at the standard level: wallets announce themselves with
  // a name, an icon and a stable id, and the page lists them. Anything that
  // does not announce still shows up through window.ethereum, so nothing is
  // lost by supporting it.
  var found = [];        // [{ info, provider }]
  var CHOSEN = 'stackers.wallet.rdns';

  function announce(ev) {
    var d = ev.detail;
    if (!d || !d.info || !d.provider) return;
    if (found.some(function (f) { return f.info.rdns === d.info.rdns; })) return;
    found.push(d);
    paintChooser();
  }
  window.addEventListener('eip6963:announceProvider', announce);
  window.dispatchEvent(new Event('eip6963:requestProvider'));

  function providers() {
    if (found.length) return found.map(function (f) { return f.provider; });
    var eth = window.ethereum;
    if (!eth) return [];
    return (eth.providers && eth.providers.length) ? eth.providers : [eth];
  }

  /// The wallet to use without asking: the one chosen last time, if it is still
  /// here, otherwise the only one, otherwise nothing and the page asks.
  function pick() {
    var want = null;
    try { want = localStorage.getItem(CHOSEN); } catch (e) {}
    if (want) {
      var hit = found.filter(function (f) { return f.info.rdns === want; })[0];
      if (hit) return hit.provider;
    }
    var list = providers();
    return list.length === 1 ? list[0] : (found.length ? null : (list[0] || null));
  }
  function short(a) { return a.slice(0, 6) + '…' + a.slice(-4); }
  function wrongNetwork() { return state.chain && state.chain !== CHAIN_HEX; }

  function paint() {
    document.querySelectorAll('.connect').forEach(function (b) {
      b.removeAttribute('aria-disabled');
      b.style.cursor = 'pointer';
      if (state.addr) {
        b.textContent = short(state.addr) + (wrongNetwork() ? ' · wrong network' : '');
        b.classList.add('connected');
        b.title = wrongNetwork()
          ? 'Connected, but not on Robinhood Chain (4663). Click for options.'
          : 'Connected. Click for options.';
        // connected: dark button, green address and border. Green text on the
        // green 'Connect wallet' fill could not be read at all.
        b.style.color = wrongNetwork() ? 'var(--red)' : 'var(--accent-hi)';
        b.style.borderColor = wrongNetwork() ? 'var(--red)' : 'var(--accent)';
        b.style.background = 'rgba(7,9,12,.9)';
      } else {
        b.textContent = 'Connect wallet';
        b.classList.remove('connected');
        b.title = providers().length ? 'Connect any EVM wallet' : 'No EVM wallet detected. Install MetaMask, Rabby, or another EVM wallet.';
        b.style.color = '';
        b.style.borderColor = '';
        b.style.background = '';
      }
    });
    document.querySelectorAll('[data-wallet-addr]').forEach(function (el) {
      el.textContent = state.addr ? short(state.addr) : 'not connected';
    });
    document.dispatchEvent(new CustomEvent('wallet', { detail: state }));
  }



  // ------------------------------------------------------- WalletConnect
  //
  // The only way to reach a wallet that is not in this browser. Robinhood
  // Wallet has no extension at all, so for anyone on a desktop with it on their
  // phone, this is the whole path: scan a code, approve on the phone.
  //
  // Both libraries are served from our own origin and loaded only when somebody
  // actually picks this. The bundle is 875KB and no page should pay for it just
  // in case. The QR is drawn here rather than by their modal, because that
  // modal fetches its own assets from a CDN and the CSP forbids it, rightly.
  var WC_PROJECT_ID = '9b15eed20a52f79db6d1be7f1f1ca19d';   // cloud.reown.com
  var wc = { provider: null, loading: false };

  // Wallets that live on a phone, listed by name so nobody has to know that
  // "WalletConnect" is the door to them. Same session underneath either way;
  // the difference is only how the request gets to the app.
  //
  //   on a phone   the link opens the wallet directly, no camera involved
  //   on a desktop there is no app here to open, so it falls back to the QR
  //
  // The links and logos are WalletConnect's own registry values, fetched once
  // and kept here rather than looked up at runtime: the logos are served from
  // their CDN and the CSP does not allow images from it, quite deliberately.
  // `rdns` is only used to drop a row when that wallet's extension is already
  // in this browser, so it never appears twice.
  var WALLETS = [
    { key: 'robinhood', name: 'Robinhood Wallet', rdns: 'com.robinhood.wallet',
      native: 'robinhood-wallet://' },
    { key: 'trust', name: 'Trust Wallet', rdns: 'com.trustwallet.app',
      native: 'trust://', universal: 'https://link.trustwallet.com' },
    { key: 'metamask', name: 'MetaMask', rdns: 'io.metamask',
      native: 'metamask://', universal: 'https://metamask.app.link' },
    { key: 'rainbow', name: 'Rainbow', rdns: 'me.rainbow',
      native: 'rainbow://', universal: 'https://rnbwapp.com' }
  ];

  var onPhone = /android|iphone|ipad|ipod/i.test(navigator.userAgent || '');

  /// Hand the connection request to a wallet app.
  ///
  /// Universal links are preferred on iOS, where a custom scheme for an app
  /// that is not installed fails silently and leaves the page looking broken.
  /// Android handles the native scheme better, so it goes first there.
  function openWallet(w, uri) {
    var enc = encodeURIComponent(uri);
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    var link = (ios && w.universal)
      ? w.universal + '/wc?uri=' + enc
      : w.native + 'wc?uri=' + enc;
    window.location.href = link;
  }

  function loadScript(src) {
    return new Promise(function (ok, fail) {
      if (document.querySelector('script[src="' + src + '"]')) return ok();
      var el = document.createElement('script');
      el.src = src;
      el.onload = ok;
      el.onerror = function () { fail(new Error('could not load ' + src)); };
      document.head.appendChild(el);
    });
  }

  function drawQr(uri, into) {
    var qr = window.qrcode(0, 'M');
    qr.addData(uri);
    qr.make();
    into.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    var svg = into.querySelector('svg');
    if (svg) {
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.style.cssText = 'width:100%;height:100%;display:block';
      // the generator draws black on nothing; give it a card to sit on
      svg.querySelectorAll('path,rect').forEach(function (n) {
        if (n.getAttribute('fill') === '#000000') n.setAttribute('fill', '#0b0e11');
      });
    }
  }

  async function startWalletConnect(target) {
    if (wc.loading) return;
    // Panel first, always. Failing before it is drawn made the row look dead:
    // a click, and nothing at all on screen.
    showWcPanel(target);
    if (!WC_PROJECT_ID) {
      showWcMessage('WalletConnect is not set up yet. Use one of the wallets '
        + 'above, or open flipperz.cards inside your wallet app.');
      var q = chooser && chooser.querySelector('.wp-qr');
      if (q) q.innerHTML = '';
      return;
    }
    wc.loading = true;
    try {
      await loadScript('assets/qrcode.js');
      // The bundle is built for Node as much as the browser and reaches for
      // `process` and `global` on the way up. Without them it throws before it
      // exports anything, which looks exactly like the file failing to load.
      // Two small objects, defined only if nothing else has.
      if (!window.process) {
        window.process = { env: {}, browser: true, version: '', versions: {},
                           nextTick: function (f) { setTimeout(f, 0); } };
      }
      if (!window.global) window.global = window;
      await loadScript('assets/walletconnect.umd.js');
      // The bundle registers itself under its package name, brackets and all,
      // rather than a tidy identifier. Checked in this order so a future
      // version that picks a nicer name still works.
      var ns = window['@walletconnect/ethereum-provider']
        || window.WalletConnectEthereumProvider || {};
      var EP = ns.EthereumProvider || ns.default || window.EthereumProvider;
      if (!EP || !EP.init) throw new Error('WalletConnect did not load');

      var provider = wc.provider || await EP.init({
        projectId: WC_PROJECT_ID,
        chains: [4663],
        showQrModal: false,          // we draw it, see above
        rpcMap: { 4663: 'https://rpc.mainnet.chain.robinhood.com' },
        metadata: {
          name: 'Flipperz',
          description: 'Flip stocks every hour',
          url: 'https://flipperz.cards',
          icons: ['https://flipperz.cards/img/favicon.png']
        }
      });
      wc.provider = provider;

      provider.on('display_uri', function (uri) {
        // A named wallet on a phone: hand it straight over, no code to scan.
        if (target && onPhone) { openWallet(target, uri); return; }
        var box = chooser && chooser.querySelector('.wp-qr');
        if (box) {
          drawQr(uri, box);
          var copy = chooser.querySelector('.wp-copy');
          if (copy) copy.onclick = function () {
            navigator.clipboard && navigator.clipboard.writeText(uri);
            copy.textContent = 'copied';
            setTimeout(function () { copy.textContent = 'copy link'; }, 1600);
          };
        }
      });

      await provider.connect();
      closeChooser();
      connectWith(provider);
    } catch (e) {
      showWcMessage(/reject|denied|closed/i.test((e && e.message) || '')
        ? 'Cancelled on the phone.'
        : 'Could not start WalletConnect. ' + ((e && e.message) || ''));
    } finally {
      wc.loading = false;
    }
  }

  function showWcPanel(target) {
    if (!chooser) openChooser();
    var list = chooser.querySelector('.wp-list');
    var says = target
      ? (onPhone
          ? 'Opening ' + target.name + '. Approve the connection there.'
          : 'Scan this with ' + target.name + ' on your phone, then approve'
            + ' the connection.')
      : 'Scan with Robinhood Wallet, Trust, MetaMask or any wallet app,'
        + ' then approve the connection on your phone.';
    list.innerHTML = '<div class="wp-scan">'
      + '<div class="wp-qr"><div class="wp-spin"></div></div>'
      + '<p>' + says + '</p>'
      + '<button class="wp-copy" type="button">copy link</button>'
      + '<button class="wp-back-btn" type="button">back to wallets</button>'
      + '</div>';
    list.querySelector('.wp-back-btn').onclick = function () { openChooser(); };
  }

  function showWcMessage(msg) {
    var box = chooser && chooser.querySelector('.wp-scan');
    if (box) box.querySelector('p').textContent = msg;
  }

  // ------------------------------------------------------------- the chooser
  var chooser = null;

  function paintChooser() {
    // a wallet that announces itself while the list is open should appear in it
    if (chooser) openChooser();
  }

  function closeChooser() {
    if (chooser && chooser.parentNode) chooser.parentNode.removeChild(chooser);
    chooser = null;
  }

  function openChooser() {
    var was = !!chooser;
    closeChooser();
    chooser = document.createElement('div');
    chooser.className = 'walletpick';
    chooser.innerHTML =
      '<div class="wp-back"></div>'
      + '<div class="wp-box" role="dialog" aria-label="Connect a wallet">'
      + '<div class="wp-head"><span>Connect wallet</span>'
      + '<button class="wp-x" aria-label="Close">'
      + '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">'
      + '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" '
      + 'stroke-linecap="round" fill="none"/></svg></button></div>'
      + '<div class="wp-list"></div>'
      + '<div class="wp-foot"><span class="wp-dot"></span><b>flipperz.cards</b>'
      + '<span class="wp-sep">/</span>we only ever ask you to sign</div>'
      + '</div>';
    var list = chooser.querySelector('.wp-list');

    var arrowSvg = '<svg viewBox="0 0 24 24" width="16" height="16"'
      + ' aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor"'
      + ' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'
      + ' fill="none"/></svg>';

    var wcRow = document.createElement('button');
    wcRow.className = 'wp-item wp-wc';
    wcRow.type = 'button';
    wcRow.innerHTML = '<span class="wp-icon wp-icon-wc">'
      + '<svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">'
      + '<path d="M9 12.4c3.9-3.8 10.2-3.8 14 0l.5.5-1.6 1.6-.5-.5c-2.7-2.6-7.1-2.6-9.8 0'
      + 'l-.5.5L9.5 13l-.5-.6zm17.3 3.3l1.4 1.4-6.4 6.3-3.2-3.2-3.2 3.2-6.4-6.3 1.4-1.4'
      + '3.2 3.2 3.2-3.2 3.2 3.2 3.2-3.2z" fill="currentColor"/></svg></span>'
      + '<span class="wp-name">Other wallet</span>'
      + '<span class="wp-tag wp-tag-qr">' + (onPhone ? 'WalletConnect' : 'QR code')
      + '</span><span class="wp-go">' + arrowSvg + '</span>';
    // no argument: the generic path, which shows the code rather than opening
    // any particular app. The click event must not be mistaken for a wallet.
    wcRow.addEventListener('click', function () { startWalletConnect(null); });

    if (!found.length && !window.ethereum && !onPhone) {
      var none = document.createElement('div');
      none.className = 'wp-none';
      none.innerHTML = 'No wallet extension in this browser. Pick the wallet '
        + 'you use on your phone and scan the code with it.';
      list.appendChild(none);
    }

    found.forEach(function (f) {
      var b = document.createElement('button');
      b.className = 'wp-item';
      b.type = 'button';
      // the wallet's own logo, which it supplies as a data URI in the
      // announcement, so there is nothing for us to host or keep up to date
      var shell = document.createElement('span');
      shell.className = 'wp-icon';
      var img = document.createElement('img');
      img.src = f.info.icon; img.alt = '';
      shell.appendChild(img);
      var name = document.createElement('span');
      name.className = 'wp-name';
      name.textContent = f.info.name;
      var tag = document.createElement('span');
      tag.className = 'wp-tag';
      tag.textContent = 'Installed';
      var arrow = document.createElement('span');
      arrow.className = 'wp-go';
      arrow.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16"'
        + ' aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor"'
        + ' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'
        + ' fill="none"/></svg>';
      b.appendChild(shell); b.appendChild(name); b.appendChild(tag); b.appendChild(arrow);
      b.addEventListener('click', function () {
        try { localStorage.setItem(CHOSEN, f.info.rdns); } catch (e) {}
        closeChooser();
        connectWith(f.provider);
      });
      list.appendChild(b);
    });

    // Wallets that live on a phone, by name. Anything already installed as an
    // extension is left out, so the same wallet is never offered twice.
    WALLETS.forEach(function (w) {
      if (found.some(function (f) { return f.info.rdns === w.rdns; })) return;
      var b = document.createElement('button');
      b.className = 'wp-item';
      b.type = 'button';
      var shell = document.createElement('span');
      shell.className = 'wp-icon';
      var img = document.createElement('img');
      img.src = 'img/wallets/' + w.key + '.png';
      img.alt = '';
      shell.appendChild(img);
      var name = document.createElement('span');
      name.className = 'wp-name';
      name.textContent = w.name;
      var tag = document.createElement('span');
      tag.className = 'wp-tag wp-tag-qr';
      tag.textContent = onPhone ? 'Open app' : 'QR code';
      var arrow = document.createElement('span');
      arrow.className = 'wp-go';
      arrow.innerHTML = arrowSvg;
      b.appendChild(shell); b.appendChild(name); b.appendChild(tag);
      b.appendChild(arrow);
      b.addEventListener('click', function () { startWalletConnect(w); });
      list.appendChild(b);
    });

    // Last, as the catch all for anything not named above.
    list.appendChild(wcRow);

    // anything that never announced itself, so nobody is locked out by a wallet
    // that has not caught up with the standard
    if (!found.length && window.ethereum) {
      var b2 = document.createElement('button');
      b2.className = 'wp-item';
      b2.type = 'button';
      b2.innerHTML = '<span class="wp-name">Browser wallet</span>'
        + '<span class="wp-tag">detected</span>';
      b2.addEventListener('click', function () {
        closeChooser();
        connectWith(window.ethereum);
      });
      list.insertBefore(b2, list.firstChild);
    }

    chooser.querySelector('.wp-x').addEventListener('click', closeChooser);
    chooser.querySelector('.wp-back').addEventListener('click', closeChooser);
    document.body.appendChild(chooser);
    if (!was) {
      var first = chooser.querySelector('.wp-item');
      if (first) first.focus();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeChooser();
  });

  // ---------------------------------------------------------------- the menu
  function closeMenu() {
    if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
    menu = null;
  }

  function openMenu(anchor) {
    closeMenu();
    var r = anchor.getBoundingClientRect();
    menu = document.createElement('div');
    menu.className = 'walletmenu';
    menu.setAttribute('role', 'menu');
    menu.style.cssText = [
      'position:fixed',
      'top:' + Math.round(r.bottom + 8) + 'px',
      'left:' + Math.round(Math.min(r.left, window.innerWidth - 250)) + 'px',
      'width:236px',
      'z-index:2000',
      'background:var(--panel2,#131720)',
      'border:2px solid var(--line,#262d37)',
      'box-shadow:6px 6px 0 rgba(0,0,0,.45)',
      'font-family:var(--mono,monospace)',
      'font-size:13px'
    ].join(';');

    var rows = [
      { k: 'addr', label: state.addr, sub: wrongNetwork() ? 'not on Robinhood Chain' : 'Robinhood Chain', plain: true },
      { k: 'copy', label: 'Copy address' },
      { k: 'change', label: 'Change wallet' },
      { k: 'disconnect', label: 'Disconnect', danger: true }
    ];
    if (wrongNetwork()) {
      rows.splice(1, 0, { k: 'switch', label: 'Switch to Robinhood Chain' });
    }

    rows.forEach(function (row) {
      var el = document.createElement(row.plain ? 'div' : 'button');
      if (!row.plain) {
        el.type = 'button';
        el.setAttribute('role', 'menuitem');
      }
      el.setAttribute('data-act', row.k);
      el.style.cssText = [
        'display:block',
        'width:100%',
        'box-sizing:border-box',
        'text-align:left',
        'padding:11px 14px',
        'background:transparent',
        'border:0',
        'border-bottom:1px solid var(--line,#262d37)',
        'color:' + (row.danger ? 'var(--red,#e05a4e)' : 'var(--text,#eef1f6)'),
        'font:inherit',
        row.plain ? 'cursor:default' : 'cursor:pointer'
      ].join(';');
      if (row.plain) {
        el.innerHTML = '<div style="font-weight:800">' + short(row.label) + '</div>' +
          '<div style="color:var(--muted,#8b94a3);font-size:11.5px;margin-top:3px">' + row.sub + '</div>';
      } else {
        el.textContent = row.label;
        el.addEventListener('mouseenter', function () { el.style.background = 'rgba(255,255,255,.04)'; });
        el.addEventListener('mouseleave', function () { el.style.background = 'transparent'; });
      }
      menu.appendChild(el);
    });
    menu.lastChild.style.borderBottom = '0';
    document.body.appendChild(menu);
  }

  async function disconnect() {
    // Actually hand the permission back, not just forget it here.
    //
    // Forgetting the session on our side left the wallet still connected, so
    // the next Connect called eth_requestAccounts, the wallet saw an account
    // it had already approved, and it reconnected the same one without ever
    // showing a picker. Disconnect has to mean disconnected: revoke where the
    // wallet supports it (EIP-2255), and forget which wallet was chosen so
    // the chooser comes back rather than the last one being assumed.
    var p = activeProvider || pick();
    try { localStorage.setItem(STORE, '1'); } catch (e) {}
    try { localStorage.removeItem(CHOSEN); } catch (e) {}
    activeProvider = null;
    state.addr = null;
    state.chain = null;
    closeMenu();
    paint();
    if (p && p.request) {
      try {
        await p.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] });
      } catch (e) {
        // older wallets have no revoke: the flag above still keeps us
        // disconnected, and the next connect asks them to choose
      }
    }
    paint();
  }

  function flash(msg) {
    document.querySelectorAll('.connect').forEach(function (b) {
      b.textContent = msg;
    });
    setTimeout(paint, 2600);
  }

  /// Changing wallet is two deliberate steps. Chaining several wallet requests
  /// behind one click gets the second popup queued instead of shown, which is
  /// why a single request per click is the only reliable shape. Step one drops
  /// the permission and forgets the session; step two is the user clicking
  /// connect, which now opens a fresh account picker.
  async function changeWallet() {
    var p = activeProvider || pick();
    closeMenu();
    try {
      if (p && p.request) {
        await p.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] });
      }
    } catch (e) {
      // wallet has no revoke method; the picker below still asks
    }
    activeProvider = null;
    state.addr = null;
    state.chain = null;
    // forget which wallet was chosen, so the chooser lists them all again
    try { localStorage.setItem(STORE, '1'); } catch (e) {}
    try { localStorage.removeItem(CHOSEN); } catch (e) {}
    paint();
    // open the chooser now rather than making them press connect again: the
    // revoke above has already returned, so this popup is not queued behind it
    openChooser();
  }

  async function refreshChain(p) {
    try { state.chain = await p.request({ method: 'eth_chainId' }); } catch (e) { state.chain = null; }
  }
  async function trySwitch(p) {
    try {
      await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] });
    } catch (e) { /* chain not added in the wallet yet - fine pre-launch */ }
    await refreshChain(p);
    paint();
  }
  async function connect() {
    // More than one wallet, or none remembered: ask rather than guess.
    if (!pick()) {
      openChooser();
      return;
    }
    await connectWith(pick());
  }

  // The provider actually connected, whatever kind it is. WalletConnect
  // sessions have no window.ethereum, and anything that goes looking for one
  // finds null and throws on null.request. This is the single place the rest
  // of the site should get its provider from.
  var activeProvider = null;

  async function connectWith(p) {
    if (!p) { openChooser(); return; }
    activeProvider = p;
    var wasOff = false;
    try { wasOff = localStorage.getItem(STORE) === '1'; } catch (e) {}
    try { localStorage.removeItem(STORE); } catch (e) {}
    try {
      // Coming back from a deliberate disconnect, ask the wallet to present
      // its account picker rather than silently handing back the same account
      // it approved before. Wallets that do not implement this simply carry on
      // to eth_requestAccounts below, which is the old behaviour.
      if (wasOff) {
        try {
          await p.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] });
        } catch (e) {
          if (e && (e.code === 4001 || /reject|denied/i.test(String(e.message)))) { paint(); return; }
        }
      }
      var accs = await p.request({ method: 'eth_requestAccounts' });
      state.addr = accs && accs[0] ? accs[0] : null;
      await refreshChain(p);
      paint();
      if (state.addr && state.chain !== CHAIN_HEX) trySwitch(p);
      listen(p);
    } catch (e) { paint(); }
  }
  function listen(p) {
    if (p.__stackersListening) return;
    p.__stackersListening = true;
    p.on && p.on('accountsChanged', function (a) {
      var wanted = false;
      try { wanted = localStorage.getItem(STORE) === '1'; } catch (e) {}
      state.addr = (!wanted && a && a[0]) ? a[0] : null;
      closeMenu();
      paint();
    });
    p.on && p.on('chainChanged', function (c) { state.chain = c; closeMenu(); paint(); });
  }
  async function silent() {
    var p = pick();
    if (!p) { paint(); return; }
    var off = false;
    try { off = localStorage.getItem(STORE) === '1'; } catch (e) {}
    if (off) { paint(); return; } // user chose to disconnect; do not reconnect
    try {
      var accs = await p.request({ method: 'eth_accounts' });
      if (accs && accs[0]) {
        state.addr = accs[0];
        activeProvider = p;
        await refreshChain(p);
        listen(p);
      }
    } catch (e) {}
    paint();
  }

  document.addEventListener('click', function (e) {
    var item = e.target.closest('.walletmenu [data-act]');
    if (item) {
      var act = item.getAttribute('data-act');
      if (act === 'disconnect') disconnect();
      else if (act === 'change') changeWallet();
      else if (act === 'switch') { closeMenu(); trySwitch(pick()); }
      else if (act === 'copy') {
        try { navigator.clipboard.writeText(state.addr); } catch (er) {}
        item.textContent = 'Copied';
        setTimeout(closeMenu, 600);
      }
      return;
    }
    var b = e.target.closest('.connect');
    if (b) {
      if (state.addr) {
        if (menu) closeMenu(); else openMenu(b);
      } else {
        connect();
      }
      return;
    }
    closeMenu(); // any click elsewhere dismisses
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
  window.addEventListener('resize', closeMenu);

  silent();
  window.stackersWallet = {
    get: function () { return state; },
    // the connected provider, injected or WalletConnect alike; null when
    // nothing is connected. Transactions must come here, never window.ethereum
    provider: function () { return activeProvider || pick(); },
    connect: connect,
    disconnect: disconnect,
    change: changeWallet,
    switchChain: function () { var p = activeProvider || pick(); if (p) trySwitch(p); }
  };
})();
