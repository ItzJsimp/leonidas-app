# Live Model Selection Guide

Model names and provider instances change. Use the list of models your tool offers now.

| Role         | Selection                                                                 | Responsibility                                          |
| ------------ | ------------------------------------------------------------------------- | ------------------------------------------------------- |
| Orchestrator | Current thread model; use a frontier-capable model for high-risk planning | Plan, interfaces, delegation, integration, final review |
| Worker       | Exact model and account your tool lists for helpers | One bounded research or implementation slice            |
| Reviewer     | Orchestrator by default; independent reviewer only when useful            | Diff audit, acceptance checks, corrections              |

1. Read the tool's model list before you choose a helper.
2. Use the exact model ID and account the list shows.
3. Check tool support and context needs.
4. Consider quota, latency, reliability, request count, token use, and expected review effort.
5. For an exact-model evaluation, pin the request model and verify returned model/provider in activity records.
6. If a target is missing or incompatible, record it as unavailable and stop that comparison arm.

Delegation is useful when specialization or parallel execution repays extra calls and review. It is not the default for every task.
