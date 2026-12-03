# Admin Warehouse AI Agent

An end-to-end conversational **AI Automation Agent** built with **n8n**, **Google Gemini 2.5 Flash**, **Telegram Bot**, and **Google Sheets**. Warehouse staff can log incoming/outgoing inventory using natural Indonesian language and generate period-filtered analytical summaries plus downloadable CSV reports directly from Telegram.

---

## Live Demo

![Admin Warehouse AI Agent Live Demo](assets/demo_admin_warehouse.gif)

Full HD walkthrough video (1280x674 MP4, typing segments accelerated): [`assets/demo_admin_warehouse.mp4`](assets/demo_admin_warehouse.mp4)

What the demo shows in real time:
1. **Incoming Transaction Logging:** Natural Indonesian Telegram message parsed by Gemini 2.5 Flash and appended to Google Sheets.
2. **Outgoing Transaction Logging:** Outgoing stock recorded with automatic type classification and confirmation reply.
3. **Validation Guardrail:** Incomplete message (`barang masuk lakban bening`) rejected safely with human-readable format guidance, keeping Google Sheets clean.
4. **Live Google Sheets Sync:** Both valid transactions immediately visible in `Sheet1` without invalid entries.

---

## Architecture

```mermaid
flowchart LR
    TG["Telegram Trigger"] --> IF{"Contains 'laporan'?\n(case-insensitive)"}

    IF -- "False (Log Transaction)" --> LLM1["LLM Append Data\n(Gemini 2.5 Flash + Structured Parser)"]
    LLM1 --> VAL["Validate Date & Schema\n(JS Code Node)"]
    VAL --> ISVAL{"isValid?"}
    ISVAL -- "True" --> APP["Google Sheets\nAppend Row"]
    APP --> OK["Telegram\nConfirmation Reply"]
    ISVAL -- "False" --> ERR["Telegram\nFormat Guide Reply"]

    IF -- "True (Request Report)" --> LLM2["LLM Report\n(Gemini 2.5 Flash + Structured Parser)"]
    LLM2 --> PREP["Prepare Filter\n(Luxon Date Range)"]
    PREP --> GET["Google Sheets\nGet Rows"]
    GET --> FILT["Filtering\n(Type + Inclusive Date)"]
    FILT --> RES["Resume\n(Totals + Net Balance + Anomalies)"]
    RES --> REP["Telegram\nText Summary"]
    FILT --> CSV["Convert to File\n(CSV)"]
    CSV --> DOC["Telegram\nSend CSV Document"]
```

---

## Engineering Safeguards

- **Structured LLM Extraction:** Uses LangChain Structured Output Parser on `models/gemini-2.5-flash` to transform free-form Indonesian chat messages into strict JSON (`date`, `type`, `name`, `quantity`, `unit`, `person`).
- **Deterministic Validation Gate (`Validate Date`):** Rejects incomplete extractions, non-positive quantities, invalid transaction types, or malformed dates before writing to Google Sheets, preventing LLM hallucinations from corrupting operational data.
- **Robust Period Parsing (`Prepare Filter` & `Filtering`):** Supports `today`, `yesterday`, `this_month`, `last_month`, `this_year`, `last_year`, `YYYY-MM`, `YYYY-MM-DD`, and Indonesian/English date strings (`20 Mei 2025`, `May 2025`) with inclusive end-date matching.
- **Numeric Aggregation & Anomaly Detection (`Resume`):** Safely converts string quantities from Google Sheets to numbers, computes net inventory movement, flags zero/negative anomalies, and formats period labels cleanly.
- **Dynamic Reply Routing:** Uses `{{ $('Telegram Trigger').first().json.message.chat.id }}` so responses are sent dynamically to the requesting chat without hardcoded personal IDs.

---

## Example Telegram Commands

- **Record incoming goods:**
  `barang masuk engine produksi dengan jumlah 2 buah diterima oleh Pak Maman pada 2 Desember 2026`
- **Record outgoing goods:**
  `barang keluar bahan bakar bensin dengan jumlah 5 liter disetujui oleh Bu Dewi pada 20 Mei 2026`
- **Request monthly report + CSV export:**
  `Laporan barang masuk dan keluar bulan ini`

### Google Sheets Schema (`Sheet1`)

Sample output: [`samples/laporan-gudang-sample.csv`](samples/laporan-gudang-sample.csv)

```csv
date,type,name,quantity,unit,person
```

---

## Quick Start

### Prerequisites

- Docker and Docker Compose
- Telegram Bot Token via [@BotFather](https://t.me/BotFather)
- Google Gemini API Key via [Google AI Studio](https://aistudio.google.com/apikey)
- Google Cloud OAuth2 credentials (**Google Sheets API** + **Google Drive API** enabled)
- Public HTTPS tunnel ([ngrok](https://ngrok.com) or Cloudflare Tunnel) for Telegram webhooks

### 1. Configure Environment

```bash
cp .env.example .env
```

Set the required values in `.env`:

- `N8N_ENCRYPTION_KEY`: generate with `openssl rand -base64 32`
- `N8N_WEBHOOK_URL` and `N8N_EDITOR_BASE_URL`: your public HTTPS URL (e.g. `https://<subdomain>.ngrok-free.app/`)

### 2. Launch n8n

```bash
docker compose up -d
```

Open n8n at `http://localhost:5678` (or your HTTPS ngrok URL).

### 3. Import Workflow & Bind Credentials

1. In n8n, go to **Workflows -> Import from File** and select `workflows/admin-warehouse-ai-agent.json`.
2. Connect the three required credentials:

| Credential | Nodes |
| --- | --- |
| Telegram API | `Telegram Trigger`, `Send a text message`, `Invalid Format Massage`, `Send a text message1`, `Send a document` |
| Google Gemini (PaLM) API | `Google Gemini Chat Model`, `Google Gemini Chat Model1` |
| Google Sheets OAuth2 API | `Append row in sheet`, `Get row(s) in sheet` |

3. In Google Cloud Console, add `<N8N_WEBHOOK_URL>rest/oauth2-credential/callback` under **Authorized redirect URIs**, then complete **Sign in with Google** inside n8n.
4. Click **Save** and toggle **Publish / Active**.

---

## Automated Testing & CI

Run the workflow validation and JS Code node test suite locally:

```bash
node tests/test_workflow.js
```

GitHub Actions (`.github/workflows/ci.yml`) runs this test suite automatically on every push and pull request to verify:

- Workflow JSON integrity
- Valid Gemini model configuration (`models/gemini-2.5-flash`) and case-insensitive routing
- No hardcoded Telegram `chatId`
- All 4 embedded JS Code nodes (`Validate Date`, `Prepare Filter`, `Filtering`, `Resume`)

---

## Repository Structure

```text
Admin-Warehouse-AI-Agent/
├── .github/
│   └── workflows/
│       └── ci.yml
├── assets/
│   ├── demo_admin_warehouse.gif
│   └── demo_admin_warehouse.mp4
├── docs/
│   └── setup-ngrok-telegram.txt
├── samples/
│   └── laporan-gudang-sample.csv
├── tests/
│   └── test_workflow.js
├── workflows/
│   └── admin-warehouse-ai-agent.json
├── .env.example
├── .gitignore
├── docker-compose.yml
└── README.md
```

---

## Security Practices

Runtime files and secrets are excluded via `.gitignore` and must never be committed:

- `.env`, `config`, `database.sqlite`, `*-shm`, `*-wal`, `n8nEventLog*.log`, `storage/`

For detailed ngrok + Telegram setup notes, see [`docs/setup-ngrok-telegram.txt`](docs/setup-ngrok-telegram.txt).

