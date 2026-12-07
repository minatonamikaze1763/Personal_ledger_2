# Vault Ledger · Next Dimension Customs

Vault Ledger is a cloud-backed income and expense tracker with the NDC black-and-gold design.

## Features
- Username/password registration and sign-in, with account-scoped MongoDB storage.
- Multiple named ledgers; add, edit, delete, filter, and search transactions.
- Linked transfers between ledgers; income, expense, balance, and account reports.
- Server-assigned, account-specific transaction IDs in the format `TRAN0000001`, visible in ledger and account transaction tables and their CSV downloads. IDs are retained through edits and are never reassigned to another transaction.
- Charts, budget preferences, and wealth insights.
- Automatic cloud saves and visible save status; navigation and sign-out wait for pending changes.
- Optional one-time migration of existing browser ledgers after signing in. The old data is not deleted automatically.

## Cloud API
The frontend uses `https://server.nextdimensioncustoms.in/api/vault-ledger`.

The server implementation is in [ndcserver](https://github.com/minatonamikaze1763/ndcserver), in its isolated `vault-ledger/` module. It provides `POST /register`, `POST /login`, `POST /logout`, `GET /me`, and authenticated `GET /state` / `PUT /state`. Session hashes and per-account snapshots are stored in separate MongoDB collections. Revision checks prevent silently overwriting newer snapshots.

## Deployment
1. Deploy the updated `ndcserver` main branch with its existing MongoDB configuration and restart the service. Startup creates the Vault Ledger indexes.
2. Publish this repository's main branch using the existing static hosting configuration. The GitHub Pages origin is allowed only for the Vault Ledger API; if another hostname is used, add that origin to the server's `ALLOWED_ORIGINS` configuration.
3. Open Vault Ledger, create an account and sign in. Verify a new ledger and transaction survive a reload, and check that a second account cannot see the first account's data.

The app requires internet access for saving. If a save fails, use **Retry save** before leaving the page. Do not dismiss a pending-save warning until the server confirms the changes.

Manual JSON/Excel/PDF import/export, browser-local vault locking, and the old theme selector have been retired. Transaction tables support CSV downloads with transaction IDs.

Made by **Nandhu** · Next Dimension Customs
