# kestrel-platform

Services for Kestrel's storefront and edge network.

| Path | What it is |
| --- | --- |
| `features/` | Feature pipeline: the metadata catalog and its read grants, the feature builder that turns catalog columns into a feature file, and the edge loader that loads that file at startup. |
| `checkout/` | Checkout: the API gateway in front of order-service, and order-service's handler and worker pool. |
| `premortem/` | Simulation rig used by Premortem: probes that wire each system's components together under realistic load and return metrics. |
| `premortem.yml` | Premortem's map of the systems above: paths, probe, parameters and service-level objectives. |

All code is plain ES modules with no runtime dependencies. Services take their clock, timers and downstream
clients as arguments, so the rig can run them in virtual time.

## Premortem

Premortem runs each pull request's own code at the base commit, at the pull request's commit (twice)
and with one change reverted, using the probes in `premortem/`. It reads operating conditions such as
peak load from Jira, Jira Service Management and Confluence, and reports what it ran and what it saw on
the pull request. It reads `premortem.yml` and `premortem/` from the default branch only.

## Contributing

Open a pull request against `main`. Keep each pull request to one change, and link its Jira work item
in the title.
