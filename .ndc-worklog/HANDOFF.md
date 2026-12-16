# Handoff
Deploy ndcserver b9e10924cc0b8f9ccb60b79150adfa0471fc40d7 first, then frontend main. Verify GET/POST bootstrap, home period balances, normal creation/edit/delete, journal deletion, transfer success/timeout retry, and report/history loaders. Capture browser Network timings and Server-Timing; if backend is slow, inspect DNS, MongoDB pool and connection/transaction metrics before modifying timeouts. Confirm no duplicate writes or unexpected PUT /state during reads. No CORS/auth changes.

Follow-up is frontend-only. Once deployed, hard refresh and exercise slow bootstrap and rapid report-format switches. No backend restart required for this patch. Existing infrastructure/network timeouts remain separate from browser-side request deadlines.

Frontend-only Accounting due action patch: after Pages deploy, hard refresh Accounting, verify open eligible rows have Delete beside Close / receive and protected rows do not. No VPS restart required.
