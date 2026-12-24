"""Regenerate workflows/*.json from code/*.js  (python scripts/build_workflows.py)."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
js = lambda n: (root / "code" / n).read_text()

def node(name, type_, ver, params, x, y=0, **extra):
    return {"id": name.lower().replace(" ", "-"), "name": name, "type": type_, "typeVersion": ver,
            "position": [x, y], "parameters": params, **extra}

def mcp(name, tool, args, x):
    return node(name, "@n8n/n8n-nodes-langchain.mcpClient", 1.1, {
        "serverTransport": "httpStreamable", "endpointUrl": "={{ $('Config').first().json.mcp_url }}",
        "authentication": "none", "tool": {"__rl": True, "mode": "id", "value": tool},
        "inputMode": "json", "jsonInput": args, "options": {}}, x, -100)

def done(name, title, msg, x, y):
    return node(name, "n8n-nodes-base.form", 1, {"operation": "completion", "completionTitle": title,
                "completionMessage": msg, "options": {}}, x, y, webhookId=name.lower().replace(" ", "-"))

config = [("llm_url", "https://api.groq.com/openai/v1/chat/completions"), ("model", "qwen/qwen3.8-27b"),
          ("mcp_url", "http://127.0.0.1:3333/mcp"), ("email_to", "")]
nodes = [
    node("Upload Reviews", "n8n-nodes-base.formTrigger", 2.2, {
        "formTitle": "Groww Review Pulse", "formDescription": "Upload a public reviews CSV (date, rating, review_text, helpful_count).",
        "formFields": {"values": [{"fieldLabel": "reviews_csv", "fieldType": "file", "acceptFileTypes": ".csv",
                                   "multipleFiles": False, "requiredField": True}]}, "options": {}}, 0, webhookId="groww-review-pulse"),
    node("Read CSV", "n8n-nodes-base.extractFromFile", 1, {"operation": "csv", "binaryPropertyName": "reviews_csv", "options": {}}, 220),
    node("Config", "n8n-nodes-base.set", 3.4, {"assignments": {"assignments": [
        {"id": k, "name": k, "value": v, "type": "string"} for k, v in config]}, "options": {}}, 440, executeOnce=True),
    node("Build Prompt", "n8n-nodes-base.code", 2, {"jsCode": js("prepare.js") + js("prompt.js")}, 660),
    node("Analyse Reviews", "n8n-nodes-base.httpRequest", 4.2, {
        "method": "POST", "url": "={{ $('Config').first().json.llm_url }}",
        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}",
        "options": {"timeout": 120000}}, 880,
        credentials={"httpHeaderAuth": {"id": "groqHeader", "name": "Groq API key"}}),
    node("Compose Outputs", "n8n-nodes-base.code", 2, {"jsCode": js("prepare.js") + js("compose.js")}, 1100),
    node("Approval Gate", "n8n-nodes-base.form", 1, {"defineForm": "fields", "formFields": {"values": [
        {"fieldType": "html", "html": "={{ $json.preview }}"},
        {"fieldLabel": "Decision", "fieldType": "dropdown", "requiredField": True,
         "fieldOptions": {"values": [{"option": "Reject"}, {"option": "Approve"}]}}]},
        "options": {"formTitle": "Review before anything is saved",
                    "formDescription": "Approve appends to the notes doc and creates an email draft. Nothing is sent.",
                    "buttonLabel": "Submit decision"}}, 1320, webhookId="approval-gate"),
    node("Approved?", "n8n-nodes-base.if", 2.2, {"conditions": {
        "options": {"caseSensitive": True, "typeValidation": "strict", "version": 2}, "combinator": "and",
        "conditions": [{"id": "d", "leftValue": "={{ $json.Decision }}", "rightValue": "Approve",
                        "operator": {"type": "string", "operation": "equals"}}]}, "options": {}}, 1540),
    mcp("Append to Notes (MCP)", "append_to_notes",
        "={{ JSON.stringify({ text: $('Compose Outputs').first().json.noteText }) }}", 1760),
    mcp("Create Email Draft (MCP)", "create_email_draft",
        "={{ JSON.stringify({ to: $('Config').first().json.email_to, subject: $('Compose Outputs').first().json.subject, body: $('Compose Outputs').first().json.emailBody }) }}", 1980),
    done("Saved", "Saved", "The note was appended and the email draft created. Nothing was sent.", 2200, -100),
    done("Rejected", "Rejected", "Nothing was saved or drafted.", 1760, 140),
]
link = lambda t: [{"node": t, "type": "main", "index": 0}]
chain = ["Upload Reviews", "Read CSV", "Config", "Build Prompt", "Analyse Reviews", "Compose Outputs", "Approval Gate", "Approved?"]
con = {a: {"main": [link(b)]} for a, b in zip(chain, chain[1:])}
con["Approved?"] = {"main": [link("Append to Notes (MCP)"), link("Rejected")]}
con["Append to Notes (MCP)"] = {"main": [link("Create Email Draft (MCP)")]}
con["Create Email Draft (MCP)"] = {"main": [link("Saved")]}
def save(f, wid, name, nodes, con):
    (root / "workflows" / f).write_text(json.dumps({"id": wid, "name": name, "nodes": nodes, "connections": con,
        "active": False, "settings": {"executionOrder": "v1"}}, indent=1, ensure_ascii=False))
save("pulse.json", "growwPulse000001", "Groww Review Pulse", nodes, con)

ai = lambda k, d: "={{ $fromAI('%s', '%s', 'string') }}" % (k, d)
server = [
    node("MCP Server", "@n8n/n8n-nodes-langchain.mcpTrigger", 2, {"path": "groww-pulse", "authentication": "none"}, 300, webhookId="groww-pulse"),
    node("append_to_notes", "n8n-nodes-base.googleDocsTool", 2, {
        "descriptionType": "manual", "toolDescription": "Append an entry to the notes document", "operation": "update",
        "documentURL": "PASTE_YOUR_GOOGLE_DOC_URL", "actionsUi": {"actionFields": [
            {"object": "text", "action": "insert", "text": ai("text", "Entry to append")}]}}, 180, 220),
    node("create_email_draft", "n8n-nodes-base.gmailTool", 2.1, {
        "descriptionType": "manual", "toolDescription": "Create a Gmail draft. Never sends.",
        "resource": "draft", "operation": "create", "subject": ai("subject", "Subject"), "emailType": "text",
        "message": ai("body", "Body"), "options": {"sendTo": ai("to", "Recipient")}}, 460, 220),
]
tool = {"ai_tool": [[{"node": "MCP Server", "type": "ai_tool", "index": 0}]]}
save("mcp_server_google.json", "growwMcpServer01", "Groww Pulse MCP Server (Docs + Gmail)", server,
     {"append_to_notes": tool, "create_email_draft": tool})
