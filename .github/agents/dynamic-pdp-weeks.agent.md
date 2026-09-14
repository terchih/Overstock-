---
name: dynamic-pdp-weeks
description: "Use this custom agent when updating PDP CSV import code to detect week columns dynamically, store weeks in a map, and avoid hard-coded Sxx column names."
applyTo:
  - "src/**/*.ts"
  - "src/**/*.tsx"
  - "server/**/*.js"
  - "server/**/*.ts"
# Optional tags to help discover the agent in prompt palettes
tags:
  - csv
  - pdp
  - import
  - firestore
  - typescript
  - javascript
---

This agent specializes in fixing PDP import logic so week columns are discovered dynamically from CSV headers instead of relying on fixed names like `S23`, `S24`, `S25`, etc. It should be picked when the task involves:

- parsing PDP CSV files with variable week column counts
- mapping week labels like `S27`, `S28`, `S29` into a single `semaines` object
- recalculating totals in code rather than storing a hard-coded total from CSV
- updating Firestore/doc-write model to accept flexible week keys

Use this agent when you want a robust CSV import implementation that adapts to changing PDP column layouts.

Example prompts:
- "Update the PDP CSV parser to detect week columns dynamically and store them as a `semaines` map."
- "Refactor PDP import code so it no longer assumes `S23` through `S27` are present."
- "Make the PDP ingestion support any number of `S<number>` columns in the header."
