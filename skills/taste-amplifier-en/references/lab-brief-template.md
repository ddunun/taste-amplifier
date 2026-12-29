# 1-Page Lab Brief

Help a colleague joining for the first time see within one page what the group actually observed and what decision is needed today. Keep the four fixed H2 headings below and replace the simulated example with researcher-supplied material. For pure counts, state record scope in Section 2, mark the question answered in Section 3, and note no open decision in Section 4. Never invent competing hypotheses when no disagreement exists. Deliver in chat by default; write to disk only when asked. See clause 8 in the entry file for safety limits.

## Core Question & Observation

Keep one verbatim sentence from the researcher, followed by comparison group, conditions, and the single most decisive readout.
Tie provenance to exact date, page, or figure panel; write *pending review* if no primary figure exists.
If starting from an anomaly or unexplained edge case, state clearly which two observations clash.

## Competing Explanations & Evidence

State each key claim, subject/system, supporting evidence, whether independently replicated, and unexcluded alternatives. Place the most important paper links and dataset entries beside the claim with exact section/field read. Never present a data-dictionary check as recomputation. Distinguish **catalog entry count from independent unit** whenever records are pooled or repeated. Optional Mermaid diagram (one line per checkable assumption): solid lines link verified records only, undirected edges denote association, dashed lines denote hypotheses with pending assumptions. Causal claims require explicit identification basis. List **co-occurring changes in parallel** and label timing separately. Keep **not reported** items visible beside observations—never fill them in on the graph. Verify table, legend, and prose express the same strength.

```mermaid
flowchart LR
    R["Simulated sleep log (replace with primary source)"] -->|recorded| Y["Mean nocturnal awakenings differ between groups"]
    Z["Explanation A: slight increase across many sleepers"] -.->|pending| Y
    S["Explanation B: large spike in a few sleepers"] -.->|pending| Y
```

## What Is Worth Doing Next

Choose the path actually warranted—never fabricate an experiment just to fill a template: **check existing records, reframe the question, run a decisive comparison, or pause/close.** If current baseline data already answers the goal, close cleanly with **no new experiment**.

When proposing a **decisive comparison or new experiment**, align competing predictions on the exact same readout (including same-direction magnitude differences). Prioritize comparisons that shift decisions, measure reliably, and stay cost-reasonable. Specify positive and negative controls, **independent unit**, cost, and **stop criteria** (write *unknown* where missing). State when both fail, coexist, or remain inconclusive.

| Comparison | Slight shift in most | Driven by a few outliers | Watch out for |
| --- | --- | --- | --- |
| Plot per-person mean awakenings distribution | Median/middle shifts as well | Middles overlap; gap sits in the tail | Uses existing logs; check nights per person. Multiple nights from one sleeper are not independent subjects. |

## Intuition, Stakes & Decisions Needed Today

Separate evidence from the researcher's **Taste** trade-off. Include pre-outcome expectations, timestamp, and confidence only when the user agrees, alongside the readout that settles them.
Summarize why it matters, what resource is on the table, and what result flips the choice. When pausing, name whether pausing the **claim, method, or investment**, adding a gap and **restart trigger** only when worth keeping. Flag which incoming record updates which prediction. Add no fifth section or appendix; leave room for the lab to decide.
