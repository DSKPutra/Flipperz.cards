# Flipperz.cards

Static marketing/dapp site for **Flipperz** — flip stocks every hour.

Flip to activate, pick your stocks, and your Flipper fills with them every hour on
its own. The stock stays inside the NFT, so it is still there if you sell.

## Structure

Pure static site — no build step.

```
index.html          Home / hero
activate.html       Pick your split, activate a Flipper
fuse.html           Fuse workshop
fuse-feed.html      Live fuse feed
gacha.html          Gacha
leverage.html       Leverage / tier ladder
dashboard.html      My Deck (holder dashboard)
docs.html           Docs + contracts
assets/             style.css, app.js, contracts.js, wallet.js
img/                Collection art, coin logos, favicon, social card
```

## Local preview

```bash
python3 -m http.server 8791
# open http://localhost:8791
```

## Deploy

- **Netlify** — `netlify.toml` publishes the repo root, no build command.
- **Vercel** — `vercel.json` serves the root as a static site.
- Both auto-deploy from the connected GitHub repo on push to `main`.

## Note on on-chain data

This site was rebranded from an existing project. `assets/contracts.js` and the
docs still reference the **original** collection's on-chain contract addresses and
RPC, so any live stats it pulls belong to that collection. Before any production
use, replace the contract addresses, RPC endpoint, and external links
(marketplace, explorer, socials) with the real Flipperz values.
