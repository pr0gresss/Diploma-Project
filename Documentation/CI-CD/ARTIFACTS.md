# CI artifacts

Download artifacts at the bottom of a GitHub Actions CI run. Retention is 14 days.

| Name | Contents |
| --- | --- |
| `Backend-reports` | HTML/JSON coverage, unit and E2E JUnit XML |
| `Frontend-reports` | HTML/JSON coverage and JUnit XML |
| `Backend-dist` | Compiled backend output |
| `Frontend-dist` | Production frontend, including `Frontend/browser/` |
| `openapi` | Validated committed OpenAPI JSON |

Reports upload even after a failure, when produced. Build artifacts upload after
successful builds and documentation validation. Job summaries show check outcomes
and passed/failed/skipped counts for each JUnit report. Detailed lint and coverage
results remain in the logs. Buildx also provides its build summary/record; image
digests are not published as registry artifacts because images are never pushed.
