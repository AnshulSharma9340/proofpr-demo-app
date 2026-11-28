# ProofPR proof tests

Each test here proved a real bug in this app (it failed before the fix) and passes now.
Keep them: they stop the same bugs from silently coming back.

Run them against your app running locally:

    pip install pytest httpx
    BASE_URL=http://localhost:3000 pytest proofpr-tests

A test may start with `# proofpr: ...` lines: the conditions ProofPR used to reproduce the
bug (for example `replicas=2` means two copies of the app behind a load balancer).
