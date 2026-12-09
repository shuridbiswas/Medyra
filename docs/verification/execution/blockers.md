# Blockers

| ID | Dependency | Exact missing item | Affected tests | Owner / action | Safe independent work |
|---|---|---|---|---|---|
| B01 | T10 providers and SSO | Signed agreements, institution IdP metadata, provider sandbox credentials | W-M, W-N, INT01 | Project owner; see `INSTITUTION_PARTNERSHIPS.md` | Simulator and adapters stay development-only |
| B02 | Scanner worker | A hosted container to run the antivirus and parser (not Netlify functions) | STORE scan tests, G3 | Project owner | Queue, job table and worker definition are built; uploads stay closed until it exists |
| B03 | Real Supabase Auth and Storage tests | A disposable Supabase project for destructive tests | G2 | Project owner | PGlite tests only for now |
| B04 | Registry facts | A person checks each institution, domain, programme and authority against its official source | COV01 | Project owner or delegate | Entries stay "unconfirmed" and inactive |
| B05 | Live email | Resend and Supabase SMTP dashboard steps from `docs/EMAIL_ARCHITECTURE.md` | Email journeys | Project owner | Templates and code are tested locally |
| B-REG-01 | W1-REGISTRY seeds | Official legal names (EN and FR) of the five Montreal health organizations, and which establishment or network each stands for; CUSM/MUHC legal name | COV01, registry confirm step | Project owner or delegate: read the quebec.ca health-establishments directory | Names present as unconfirmed entries; nothing confirmed |
| B-REG-02 | W1-REGISTRY seeds | Official names, municipalities and any domains of CEGEPs and colleges beyond the three short names in the spec (Andre-Laurendeau, Gerald-Godin, Marie-Victorin), and their full official names | COV01 | Project owner or delegate: quebec.ca college directory | The three CEGEPs are unconfirmed, not in `academic_institutions` |
| B-REG-03 | W1-REGISTRY seeds | Which populations (student, staff, affiliate) each documented mail host serves, read from the UdeM and McGill IT pages | Host confirmation | Steward: read the source pages and tick populations in /admin/registry | Four hosts seeded unconfirmed with no population; they match nothing |
| B-REG-04 | W1-REGISTRY seeds | Remaining professional orders and authorities beyond OIIQ, CMQ and ODNQ, with their official lookup pages | COV01, licence tasks | Project owner or delegate | Three authorities seeded unconfirmed; official URL left empty |
| B-REG-05 | W1-REGISTRY stale-source rule | The student picker does not hide a method closed by a stale source, and legacy methods have no linked source; a steward must link each to a confirmed source | Stale-source UI, COV01 | Later task touching `student-verification/queries.ts`; steward links sources | Trigger refuses new requests with a clear sentence meanwhile |
| B-REG-06 | W1-REGISTRY staffing | A named reviewer cadence for the 180-day review cycle and a decision on notifications for approaching review dates | Operations | Project owner | Stewardship list at /admin/registry?tab=due |
