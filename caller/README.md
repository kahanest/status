# KahaNest test service status

The test system's status page at [status.test.kahanest.com](https://status.test.kahanest.com),
marked TEST and not indexed. Nothing on it is about real customers or real money.

This repository holds no code. Every 5 minutes `.github/workflows/publish.yml` calls the shared
workflow in [kahanest/status-prd](https://github.com/kahanest/status-prd), which builds the page from
test's `public_service_status()` exactly as production's page is built. Change the page there,
never here.

## Set-up (once, by the account owner)

1. Settings, Pages: Source **GitHub Actions**.
2. Settings, Pages: Custom domain `status.test.kahanest.com`, then Enforce HTTPS once the
   certificate is issued.
3. DNS at Cloudflare: a CNAME record `status.test` pointing to `kahanest.github.io`, DNS only.
