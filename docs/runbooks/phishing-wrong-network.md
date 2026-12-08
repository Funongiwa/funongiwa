# Runbook: Wrong-Network & Phishing Report

## Trigger

- Report of a spoofed frontend domain, counterfeit contract address, or wallet warning directing users to the wrong chain ID.

## Procedure

1. Collect evidence: offending URL, screenshots, impersonated contract addresses, DNS WHOIS/registrar, and hosting provider.
2. Verify our official frontend `NetworkBanner` blocks transactions whenever `chainId !== NEXT_PUBLIC_CHAIN_ID` and official deployment manifests in `packages/config/src/deployments/<chainId>.json` remain untampered.
3. Submit takedown notices to:
   - Domain registrar abuse contact and hosting CDN (Cloudflare / Vercel / Netlify).
   - Wallet phishing lists (MetaMask `eth-phishing-detect`, Blockaid, Blowfish, ScamSniffer).
   - Giwa explorer contract verification / warning team.
4. Publish an official notice with the canonical domain and verified `LaunchFactory` address using [`incident-comms.md`](./incident-comms.md).
