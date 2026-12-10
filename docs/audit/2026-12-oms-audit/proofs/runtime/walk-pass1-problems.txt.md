# walk-pass1-problems.txt

The first walk (company admin, the Syrian store, the 64 registered screens at 1280px and 390px, a browser in UTC): every screen answered 200. Below, only the screens where something was refused, threw, or was wider than the window.

```text
desk  /growth/performance
      refused read: GET /api/performance/commission-preview 403
desk  /growth/campaigns
      refused read: GET /api/landing-pages 403
desk  /settings/tracking
      refused read: GET /api/settings/pages-link 403
desk  /settings/ai
      refused read: GET /api/settings/ai/system 403
desk  /settings/system

      page error: Error: Minified React error #418; visit https://react.dev/errors/418?args[]=text&args[]= for the full message or use the non-minified dev environment for full e
desk  /control/audit
      refused read: GET /api/audit/team-leader?day=2026-12-10 403
phone /growth/performance
      refused read: GET /api/performance/commission-preview 403
phone /growth/campaigns
      refused read: GET /api/landing-pages 403
phone /assistant

      page 406px wide in a 390px window
phone /settings/tracking
      refused read: GET /api/settings/pages-link 403
phone /settings/ai
      refused read: GET /api/settings/ai/system 403
phone /control/audit
      refused read: GET /api/audit/team-leader?day=2026-12-10 403
```
