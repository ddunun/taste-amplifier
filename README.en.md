# Taste Amplifier (English Edition)

**Problem framing, hypothesis comparison, and causal reasoning for biomedical research** · English Skill (`taste-amplifier-en`) · v1.7.0-rc.1 draft

[中文说明](README.md) · [Interactive Walkthrough](https://ddunun.github.io/taste-amplifier/en/WALKTHROUGH.html) · [Install](#install) · [How It Works](#loop) · [Files](#files) · [Feedback](https://github.com/ddunun/taste-amplifier/issues/new/choose)

In a lab meeting, one plot shows that mean RNA expression of a gene doubled in keloid scars compared with normal scars. Someone suggests hunting for the upstream regulator. A student in the back asks: **"If we compare matched cell types side by side, is the gap still there?"**

That single question can save months of work.

*Taste* is that scientific judgment: noticing where a summary metric hides something decisive, deciding which hypothesis deserves your time, and naming what evidence would make you drop it.

`taste-amplifier-en` is built primarily for **biomedical research** and open to trials in **other fields**. Load it into a skill-compatible AI agent to audit papers and preprints, inspect GEO/SRA metadata, sketch sparse world models, climb Pearl's causal ladder, catch pseudoreplication, and prepare concise 1-page lab briefs—while you keep full control over research direction.

*Creativity First, Evidence Aware, Experiment Validated.*

## Quick Install

Install only the English edition using `npx` (requires Node.js):

```sh
npx skills add ddunun/taste-amplifier --skill taste-amplifier-en -g
```

Drop `-g` to install inside the current project only. To install the Chinese edition instead, use `--skill taste-amplifier` (or see [README.md](README.md)).

### Try a First Prompt

```text
I'm preparing a lab meeting. In a simulated dataset, pooled fibroblast COL1A1
RNA signal in keloid is twice that of normal scar, and I only have group means.
No web search and no regulator guesses yet—map what this plot supports and what
must stay marked as unknown.
```

<a id="loop"></a>

## Five-Stage Workflow

| Stage | What it does | Example prompt |
| --- | --- | --- |
| 1. Frame | Pin down readouts, denominators, and observation vs. guess | *"Stick to what the plot literally measures."* |
| 2. Search & sketch | First-pass scan (≤ 8–10 queries) + sparse world model with unknowns | *"Check published work and GEO metadata."* |
| 3. Test & Jump | Pearl's causal ladder; optional **Perspective Jump** (anti-spoiler invite) | *"I'm stuck on one regulator—try a Jump."* |
| 4. Pick comparison | Separate competing explanations, check controls & independent units | *"We present Friday—pick one decisive table."* |
| 5. Update & hand off | Compare outcomes against pre-outcome criteria; 2-sentence Handoff Card | *"Pause here and give me a 2-sentence card."* |

## Interactive Offline Walkthrough

Open the [English 5-stage walkthrough](https://ddunun.github.io/taste-amplifier/en/WALKTHROUGH.html) online, or open [docs/en/WALKTHROUGH.html](docs/en/WALKTHROUGH.html) locally offline. Adjust cell-type proportions vs. within-type means and export a full Markdown report or 2-sentence Handoff Card (zero external loads, zero uploads).

<a id="files"></a>

## Runtime Files (8 Files, Native English)

Authored natively against the shared language-neutral [spec/invariants.md](spec/invariants.md) contract (not machine-translated):

| File | Role |
| --- | --- |
| `skills/taste-amplifier-en/SKILL.md` | Standalone entry point, 8 bottom lines, routing, budgets (`12,136 B / 99 lines`) |
| `references/taste-loop.md` | Sparse modeling, Pearl's causal ladder, 4 Jump types, fork/merge/rollback |
| `references/epistemic-rules.md` | Claim bounds, ATE vs. unit attribution, TOST equivalence, Stage 4 audit |
| `references/evidence-and-tools.md` | First-pass search cap, DOI/PubMed cross-check, conflicting papers, grant/manuscript audit |
| `references/notebook-and-privacy.md` | Zero default disk I/O, Handoff Card, opt-in logging, offline/redaction rules |
| `references/lab-brief-template.md` | Fixed 4-H2 1-page lab meeting brief |
| `references/practice-and-review.md` | Opt-in causal-judgment practice & personal topic review |
| `references/biomedicine-pack.md` | Internal silent biomedical lenses (anti-dump), 3 extensions, GEO/SRA checks |

## Theory Anchors

- Judea Pearl (2009), *Causality*; Pearl (2018), *Seven Sparks* ([arXiv:1801.04016](https://arxiv.org/abs/1801.04016)); Tian & Pearl (2000), *Probabilities of Causation*
- Ho et al. (2022), *Nature* ([doi:10.1038/s41586-022-04743-9](https://doi.org/10.1038/s41586-022-04743-9)) — value-guided sparse representations
- Wong et al. (2025), *CogSci* ([arXiv:2507.12547](https://arxiv.org/abs/2507.12547)) — on-demand world model synthesis
- Zahavy (2026), *ICML* — conceptual jumps

## License

Apache-2.0. See [LICENSE](LICENSE).
