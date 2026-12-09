# Blockers

| ID | Dependency | Exact missing item | Affected tests | Owner / action | Safe independent work |
|---|---|---|---|---|---|
| B01 | T10 providers and SSO | Signed agreements, institution IdP metadata, provider sandbox credentials | W-M, W-N, INT01 | Project owner; see `INSTITUTION_PARTNERSHIPS.md` | Simulator and adapters stay development-only |
| B02 | Scanner worker | A hosted container to run the antivirus and parser (not Netlify functions) | STORE scan tests, G3 | Project owner | Queue, job table and worker definition are built; uploads stay closed until it exists |
| B03 | Real Supabase Auth and Storage tests | A disposable Supabase project for destructive tests | G2 | Project owner | PGlite tests only for now |
| B04 | Registry facts | A person checks each institution, domain, programme and authority against its official source | COV01 | Project owner or delegate | Entries stay "unconfirmed" and inactive |
| B05 | Live email | Resend and Supabase SMTP dashboard steps from `docs/EMAIL_ARCHITECTURE.md` | Email journeys | Project owner | Templates and code are tested locally |
