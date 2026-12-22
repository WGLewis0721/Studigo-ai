# Program feature flags

Merging to `main` deploys production, and the program run cannot change production environment variables. Every learner-facing slice therefore ships behind a flag that is off in production until William turns it on.

## Rule

A program flag is on when either of these holds:

- its environment variable is exactly `1`
- the code is not running in Vercel production (`VERCEL_ENV` is anything other than `production`), which covers local development and previews

Setting the variable to `0` turns a flag off everywhere, including locally.

## To turn a slice on in production

In the Vercel project `studigo-ai`, add the variable below with value `1` for the Production target, then redeploy. Flags that the browser reads need the `NEXT_PUBLIC_` name as well.

## Registry

| Flag | Slice | Controls | Added in |
|---|---|---|---|
| `STUDIGO_MATH_COACH` | A | Coach works through arithmetic and one-variable linear equations with `packages/math`: it confirms the problem, checks each line and names the first slip. Off: math goes to the general Coach, as before. Server only. No migration | The slice A Coach PR |
