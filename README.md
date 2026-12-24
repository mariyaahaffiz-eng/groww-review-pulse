# Groww Review Pulse (n8n + MCP)

Turns public Groww reviews into a weekly product pulse and a support explainer for the most confusing fee.
Companion to the Milestone 4 project (https://github.com/mariyaahaffiz-eng/growwchatbot).

## Flow
Upload CSV -> filter to 12 weeks, mask personal data -> LLM themes (max 5) -> code checks counts, quotes,
word limit and attaches verified fee facts -> **APPROVAL GATE** -> MCP `append_to_notes` -> MCP `create_email_draft`.

## How to run (n8n Cloud, Gemini)
1. Import `workflows/cloud_pulse_gemini.json` and `workflows/cloud_mcp_server.json`.
2. Add credentials: Google Gemini (on **Gemini** and **Gemini Backup**), Gmail and Google Docs (on the two MCP server tools).
   Paste your notes Doc URL into `append_to_notes`.
3. Create a Header Auth credential (`Authorization` = `Bearer <your own long random string>`) and select it on
   **MCP Server** and both **(MCP)** client nodes.
4. In **Config**, set `mcp_url` to your MCP server's Production URL and `email_to` to the recipient.
5. Publish the MCP server, then the pulse workflow.
6. In **Check Access Code**, replace `CHANGE_ME_ACCESS_CODE`. Open the form's Production URL, enter the code and upload `data/reviews.csv`.

### Local test version (no Google account, Groq)
`workflows/pulse.json` with `node local-mcp/server.mjs`; add a Header Auth credential holding your Groq key on
**Analyse Reviews**. It writes `outputs/notes.md` and `outputs/email_draft.eml`. `code/` and
`scripts/build_workflows.py` generate this version only.

## Email behaviour
The **cloud version sends the email** when a person clicks Approve (MCP tool `send_email`). This departs from the
brief's "create a draft, no auto-send"; the approval step is the only check before sending. The local version still
saves a draft only. The sections below that mention drafts describe the local version and the first live run.

## Where MCP approval happens
The **Approval Gate** form page shows the pulse and explainer. The **Approved?** node lets only `Approve` reach
the two MCP Client nodes. `Reject` ends the run with nothing written. The email is only ever a draft.

## Fee issue identified
**DP (Depository Participant) charge on selling shares.** Sellers report deductions that were not clearly shown
before the sale. 201 of 1,990 reviews mention fees or charges (keyword count), but the evidence specific to this
confusion is small: 5 supporting reviews, of which one names DP charges. Many other charge reviews say brokerage is
*high*, which is a price complaint more than a misunderstanding. No review from 1 October mentions exit load,
the fee topic covered in Milestone 4.

## What was and was not tested
- **Live run on n8n Cloud (24 Dec 2026):** full 1,990-review CSV, Gemini, approval, Google Doc append and Gmail draft
  all succeeded. `outputs/` holds the text from that run.
- `outputs/local_demo/` is an earlier local test with a stand-in analysis in place of the model, including `demo.mp4`.
- Theme counts in the live pulse cover only the reviews Gemini tagged, so they understate theme size.
  The "4 were praise" figure is likewise the model's tagging, not a full count.
- `scripts/get_reviews.py` has not been run.

## Data and limits
- `data/reviews.csv`: Google Play reviews from 1 October to 5 December 2026, taken from another public repository
  (see `sources.md`), not scraped by this project. Re-export with the script, and credit the source if you keep it.
- Theme counts come from a 100-review sample of reviews with 8+ words, not all reviews. "Top 3" means the issue
  themes with the most 1-3 star reviews; praise is reported separately.
- Fee facts are fixed in the **Compose Outputs** node (`code/compose.js` locally) with a check date. Re-verify them and update the date before reuse.
  Only DP charge and brokerage have fact sheets; any other detected fee stops the run.
- If the notes append succeeds and the draft step fails, re-running will append a second entry.

## Deliverables
`outputs/`: `weekly_pulse.md`, `fee_explainer.md`, `notes_entry.md`, `email_draft.md`; `local_demo/demo.mp4`.
Also `data/reviews_sample.csv` and `sources.md`.
