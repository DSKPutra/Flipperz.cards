// Flipperz — shared behaviour
(function () {
  // Hourly round countdown (site heartbeat)
  function tick() {
    var now = new Date();
    var next = new Date(now); next.setMinutes(60, 0, 0);
    var s = Math.max(0, Math.floor((next - now) / 1000));
    var mm = String(Math.floor(s / 60)).padStart(2, '0');
    var ss = String(s % 60).padStart(2, '0');
    document.querySelectorAll('[data-round]').forEach(function (el) {
      el.innerHTML = 'next round in <b>' + mm + ':' + ss + '</b>';
    });
    if (s === 0) {
      document.querySelectorAll('[data-round]').forEach(function (el) {
        el.style.borderColor = 'var(--accent)';
        setTimeout(function () { el.style.borderColor = 'var(--line)'; }, 1200);
      });
    }
  }
  tick(); setInterval(tick, 1000);

  // Live supply: 3,000 minus everything fusion has burned, straight from the
  // chain. Elements marked data-live-supply update in place, with a flash when
  // the number falls.
  function paintSupply() {
    var els = document.querySelectorAll('[data-live-supply]');
    if (!els.length || !window.stackersContracts || !window.stackersContracts.liveSupply) return;
    window.stackersContracts.liveSupply().then(function (n) {
      if (n === null) return;
      els.forEach(function (el) {
        var was = parseInt(el.textContent.replace(/[^0-9]/g, ''), 10);
        el.textContent = n.toLocaleString();
        if (isFinite(was) && n < was) {
          el.style.color = 'var(--accent)';
          setTimeout(function () { el.style.color = ''; }, 1500);
        }
      });
    }).catch(function () {});
  }
  paintSupply(); setInterval(paintSupply, 20000);

  // How many Flipperz fusion has destroyed, and what share of every one ever
  // minted that is: the 3,000 of launch plus the 159 of the make-good mint.
  // Minting is over, so the number that matters is no longer how many were
  // sold but how many are left.
  var MINTED_TOTAL = 3159;
  function paintDestroyed() {
    var counts = document.querySelectorAll('[data-burned-count]');
    var pcts = document.querySelectorAll('[data-burned-pct]');
    if ((!counts.length && !pcts.length) || !window.stackersContracts
        || !window.stackersContracts.liveSupply) return;
    window.stackersContracts.liveSupply().then(function (n) {
      if (n === null) return;
      var gone = Math.max(0, MINTED_TOTAL - n);
      var pct = (gone / MINTED_TOTAL) * 100;
      counts.forEach(function (el) { el.textContent = gone.toLocaleString(); });
      pcts.forEach(function (el) { el.textContent = pct.toFixed(2) + '%'; });
      // the bar would be invisible at a fraction of a percent, so it floors at
      // a sliver once anything at all has burned
      document.querySelectorAll('[data-burn-bar]').forEach(function (b) {
        b.style.width = (gone ? Math.max(1.5, pct) : 0).toFixed(2) + '%';
      });
    }).catch(function () {});
  }
  paintDestroyed(); setInterval(paintDestroyed, 20000);

  // The token's burn, kept visibly separate from the NFT one. 66 million of a
  // billion reads as a far bigger number than 122 of 3,000, and putting the
  // two percentages side by side without saying which supply each measures is
  // what made the collection figure look wrong.
  function paintStackBurnedPct() {
    var els = document.querySelectorAll('[data-stack-burned-pct]');
    if (!els.length || !window.stackersContracts
        || !window.stackersContracts.stackBurnedPct) return;
    window.stackersContracts.stackBurnedPct().then(function (p) {
      if (p === null) return;
      els.forEach(function (el) { el.textContent = p.toFixed(2) + '%'; });
      document.querySelectorAll('[data-stack-burn-bar]').forEach(function (b) {
        b.style.width = (p ? Math.max(1.5, p) : 0).toFixed(2) + '%';
      });
    }).catch(function () {});
  }
  paintStackBurnedPct(); setInterval(paintStackBurnedPct, 20000);

  // Everything the engine has bought for holders, in dollars. This is the
  // number that answers 'does this actually pay', so it belongs where people
  // land rather than buried in a dashboard they need a wallet to see.
  function paintPaid() {
    var els = document.querySelectorAll('[data-paid-usd]');
    if (!els.length || !window.stackersContracts
        || !window.stackersContracts.totalPaidUsd) return;

    // This used to scan every delivery the collection had ever made, which took
    // around thirteen seconds and, on a page where a holder is also reading
    // their own Flipperz, competed for the same per second allowance and
    // starved the read that person was actually waiting on. Hence the six
    // second head start given to their own numbers.
    //
    // It is now a single cached request to /api/paid, so it no longer costs the
    // chain anything worth protecting against. The head start is kept but cut
    // right down: a holder's own figures still go first, they just do not have
    // to win by six seconds any more.
    var mine = document.getElementById('grid');
    var wait = mine ? 750 : 0;
    setTimeout(function () { runPaid(els); }, wait);
    // and keep it moving: it changes every hour, and a tab left open showed
    // the figure from whenever it was opened
    setInterval(function () { runPaid(els); }, 5 * 60 * 1000);
  }

  function runPaid(els) {
    window.stackersContracts.totalPaidUsd().then(function (usd) {
      if (usd === null || usd === undefined) return;
      var txt = '$' + usd.toLocaleString(undefined,
        { minimumFractionDigits: 0, maximumFractionDigits: 0 });
      els.forEach(function (el) {
        var was = el.textContent;
        el.textContent = txt;
        if (was && was !== txt && /\$/.test(was)) {
          el.style.color = 'var(--accent)';
          setTimeout(function () { el.style.color = ''; }, 1500);
        }
      });
    }).catch(function () {});
  }
  paintPaid(); setInterval(paintPaid, 60000);

  // How many have actually been minted, and the bar that tracks it. This is
  // the number people watch during a mint, so it reads straight from the
  // chain rather than from a hardcoded total.
  function paintMinted() {
    var els = document.querySelectorAll('[data-minted]');
    var bars = document.querySelectorAll('[data-mint-bar]');
    if ((!els.length && !bars.length) || !window.stackersContracts) return;
    window.stackersContracts.mintState(null).then(function (st) {
      if (!st || typeof st.minted === 'undefined' || st.minted === null) return;
      var n = Number(st.minted);
      els.forEach(function (el) { el.textContent = n.toLocaleString(); });
      var pct = Math.max(0, Math.min(100, (n / 3000) * 100));
      bars.forEach(function (b) { b.style.width = pct.toFixed(1) + '%'; });
    }).catch(function () {});
  }
  paintMinted(); setInterval(paintMinted, 20000);

  // $FLIP burned forever, live from the dead address. Counts up and flashes
  // as activations, tiers and fuses destroy supply. Shows a dash until the
  // token launches.
  function paintBurned() {
    var els = document.querySelectorAll('[data-stack-burned]');
    if (!els.length || !window.stackersContracts || !window.stackersContracts.stackBurned) return;
    window.stackersContracts.stackBurned().then(function (v) {
      els.forEach(function (el) {
        // null means the token is not wired yet. Keep whatever is on screen
        // rather than claiming zero, which reads as 'nobody has burned any'.
        if (v === null) { if (!el.getAttribute('data-was')) el.textContent = '...'; return; }
        var n = Number(v / 1000000000000000000n);
        var was = parseInt(el.getAttribute('data-was') || '-1', 10);
        el.textContent = n.toLocaleString();
        el.setAttribute('data-was', String(n));
        if (was >= 0 && n > was) {
          el.style.color = 'var(--accent)';
          setTimeout(function () { el.style.color = ''; }, 1500);
        }
      });
    }).catch(function () {});
  }
  // wait for the token address to resolve before the first paint, so the
  // counter never shows a zero that is really 'not loaded yet'
  if (window.stackersContracts && window.stackersContracts.ready) {
    window.stackersContracts.ready().then(paintBurned);
  }
  paintBurned(); setInterval(paintBurned, 20000);

  // $FLIP locked in staking, live from the contract. Same manners as the
  // burned counter: never paint a zero that really means 'not loaded', and
  // flash green when the number climbs.
  function paintStaked() {
    // Only elements that carry the attribute as a marker, i.e. with no
    // value. A panel that happened to set data-staked="123" for its own
    // purposes was matched here and had its whole contents replaced by a
    // number; the dashboard's staking box lost its title, buttons and
    // dropdown that way.
    var els = document.querySelectorAll('[data-staked=""]');
    var who = document.querySelectorAll('[data-stakers=""]');
    if ((!els.length && !who.length) || !window.stackersContracts
        || !window.stackersContracts.stakingStats) return;
    window.stackersContracts.stakingStats().then(function (st) {
      if (!st) return;
      var n = Number(st.totalStaked / 1000000000000000000n);
      els.forEach(function (el) {
        var was = parseInt(el.getAttribute('data-was') || '-1', 10);
        el.textContent = n.toLocaleString();
        el.setAttribute('data-was', String(n));
        if (was >= 0 && n > was) {
          el.style.color = 'var(--accent)';
          setTimeout(function () { el.style.color = ''; }, 1500);
        }
      });
      who.forEach(function (el) { el.textContent = st.stakers.toLocaleString(); });
      // the headline is the share of the billion, like the burned tile next
      // to it; the raw count lives in the line underneath
      var pct = n / 1e9 * 100;
      document.querySelectorAll('[data-staked-pct]').forEach(function (el) {
        el.textContent = pct.toFixed(2) + '%';
      });
      document.querySelectorAll('[data-staked-bar]').forEach(function (b) {
        b.style.width = Math.max(0, Math.min(100, pct)).toFixed(2) + '%';
      });
    }).catch(function () {});
  }
  paintStaked(); setInterval(paintStaked, 30000);

  // Next $FLIP drop: the keeper pays on 4-hour UTC blocks, so the countdown
  // is a fact about the clock, not a guess about a bot's uptime.
  function tickStack() {
    var els = document.querySelectorAll('[data-stack-drop]');
    if (!els.length) return;
    var now = Math.floor(Date.now() / 1000);
    var s = 4 * 3600 - (now % (4 * 3600));
    var h = Math.floor(s / 3600);
    var mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    var ss = String(s % 60).padStart(2, '0');
    els.forEach(function (el) { el.textContent = h + ':' + mm + ':' + ss; });
  }
  tickStack(); setInterval(tickStack, 1000);

  // A bare mm:ss for the hourly round, for places that want just the number
  function tickBare() {
    var els = document.querySelectorAll('[data-round-bare]');
    if (!els.length) return;
    var now = new Date();
    var next = new Date(now); next.setMinutes(60, 0, 0);
    var s = Math.max(0, Math.floor((next - now) / 1000));
    var mm = String(Math.floor(s / 60)).padStart(2, '0');
    var ss = String(s % 60).padStart(2, '0');
    els.forEach(function (el) { el.textContent = mm + ':' + ss; });
  }
  tickBare(); setInterval(tickBare, 1000);

  // Count-up animation for stats when they scroll into view
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target, target = parseInt(el.getAttribute('data-count'), 10);
      io.unobserve(el);
      var t0 = null;
      function step(ts) {
        if (!t0) t0 = ts;
        var p = Math.min(1, (ts - t0) / 900);
        el.textContent = Math.floor(target * (0.2 + 0.8 * p)).toLocaleString();
        if (p < 1) requestAnimationFrame(step); else el.textContent = target.toLocaleString();
      }
      requestAnimationFrame(step);
    });
  }, { threshold: 0.4 });
  document.querySelectorAll('[data-count]').forEach(function (el) { io.observe(el); });

  // Hero grid: rotating tiles, no NFT ever shown twice at once
  var pool = ['1','2','5','12','42','77','123','256','512','1000','1500','2500'];
  for (var pi = 60; pi < 3000; pi += 100) pool.push(String(pi));
  var grid = document.querySelector('.grid9');
  if (grid) {
    var imgs = grid.querySelectorAll('img');
    var shown = [];
    var shuffled = pool.slice().sort(function () { return Math.random() - 0.5; });
    imgs.forEach(function (im, i) {
      shown[i] = shuffled[i];
      im.src = 'img/' + shuffled[i] + '.png';
    });
    setInterval(function () {
      var i = Math.floor(Math.random() * imgs.length);
      var candidates = pool.filter(function (id) { return shown.indexOf(id) === -1; });
      if (!candidates.length) return;
      var next = candidates[Math.floor(Math.random() * candidates.length)];
      imgs[i].style.opacity = 0;
      setTimeout(function () {
        shown[i] = next;
        imgs[i].src = 'img/' + next + '.png';
        imgs[i].style.opacity = 1;
      }, 260);
    }, 3200);
  }

  // Active nav link
  var page = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav a.link').forEach(function (a) {
    if (a.getAttribute('href') === page) a.classList.add('active');
  });

  document.querySelectorAll('[data-year]').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });
})();
