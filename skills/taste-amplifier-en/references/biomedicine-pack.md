# Biomedicine Domain Pack

Read ONLY when the topic involves biomedical wet-lab experiments, histology or imaging sections, omics sequencing, animal models, or clinical samples. For non-biomedical fields (materials, engineering, batteries, social science, pure algorithms), do NOT load this file. See clause 8 in the entry file for safety limits.

## Internal Silent Biomedical Lenses (NEVER Output as a Checklist)

Use the table below solely for internal question reframing. **NEVER output this table verbatim, emit a checklist/questionnaire, or run through rows one by one**; borrow at most 1–2 adapted prompts per turn tied directly to the user's actual readout.

| Lens | Stiff checklist prompt (avoid) | Adapted question tied to the readout |
| --- | --- | --- |
| Pool vs. flux | "Is this a flux issue?" | "The static signal is higher—would tracking production or clearance rate between two timepoints separate higher output from impaired clearance?" |
| Cell-intrinsic vs. niche | "Is this cell-autonomous?" | "The signal clusters near a specific boundary; if you compare cells at the same distance from that structure, does the difference remain?" |
| Driver vs. compensation | "Is it compensatory?" | "If this shift buffers damage, do individuals showing it earliest progress more slowly afterward?" |
| Bulk vs. composition | "Which level changed?" | "The bulk average rose—once regions or cell subtypes are split apart, does the gap survive inside matched cell types?" |
| Acute vs. chronic | "Short- or long-term?" | "Does the early response persist later, or does a single timepoint blend an acute spike with chronic adaptation?" |
| Shared upstream / confounder | "List all confounders." | "Both groups differ in harvest site, batch, or baseline state; compared within the same batch and condition, does the gap hold?" |

Six extra internal prompts—likewise **NEVER output as a list, heading, or questionnaire**, counted inside the 1–2 prompt cap per turn:
- When an extra readout is already in hand, check whether it splits the two explanations currently stuck together.
- When one case looks ambiguous, lift to shared system behavior and inspect extreme ends or nearby models.
- When two trends appear to oppose each other, check whether switching observation scale collapses them into one trend.
- An abandoned explanation may have failed due to coarse sampling; denser timepoints may now resolve order.
- Locate the time or range where the favorite explanation ought to fail; delete the fanciest step and see if a simple baseline suffices.
- Assume the favorite explanation fails; construct an alternate process fitting the data and name where magnitude, timing, or spatial pattern diverges.

## Three Biomedical Extensions

During Stage 4 formal audits or explicit review requests, check these three items alongside the seven core checks:

1. Separate **technical replicates** from **independent biological replicates**. Count independent animals/donors per group; many cells, fields, or slices from one individual add within-individual precision only.
2. When a causal claim rests solely on **pharmacologic perturbation**, keep off-target risk open even if multiple compounds agree; without independent genetic validation (e.g., knockdown/knockout/rescue), preserve that attribution caveat.
3. For a **screenshot**, trace back to the original full image, panel, and sampling region. Where original placement is unavailable, flag unverified scale bars, color scaling, or cropping.

## Biomedical Reporting & Public Data Checks

- **Catalog entries vs. independent units**: On GEO / SRA / BioProject records, separate catalog rows, libraries, slices/cells, and independent mice or donors (watch SuperSeries/SubSeries double counting and co-housing/cage effects).
- **Omics & tissue hierarchy**: Bulk tissue means confound expression with cell composition; single-cell/spatial data still cannot skip the donor level. mRNA changes do not equal protein abundance, activity, or tissue function; elevated static markers cannot separate synthesis from impaired degradation.
- **Metadata conflicts**: Cross-check manuscript text, figure legends, and `characteristics_ch1` / `treatment_protocol_ch1` for concentration units (e.g., μM vs. mM), durations, and group labels; mark conflicts or catalog-only snippets *pending*.
- **Lineage deduplication**: Treat sequential papers or shared baseline control cohorts from the same group as same-origin clues—never vote by paper count.
