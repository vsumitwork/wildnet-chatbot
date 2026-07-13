# Wildnet Edge Assistant 🤖

An embeddable AI chat widget for the [Wildnet Edge](https://wildnetedge.com) website. It answers visitor questions about the company and its services using a **RAG (Retrieval-Augmented Generation)** pipeline, and automatically captures sales leads when a visitor asks about pricing.

Drop a single `<script>` tag on any page and a floating chat bubble appears in the bottom-right corner.

![Chat widget preview](https://img.shields.io/badge/status-live-brightgreen) ![Node](https://img.shields.io/badge/node-Express%205-green) ![OpenAI](https://img.shields.io/badge/AI-GPT--4o-blue)

---

## ✨ Features

- **Grounded answers (RAG):** Replies are based only on Wildnet Edge's own content, so the bot doesn't hallucinate or go off-topic.
- **Semantic search:** Questions are matched to the most relevant knowledge chunks using vector embeddings in Pinecone.
- **Lead capture:** When a visitor mentions *pricing, quote, cost, or estimate*, the bot asks for their name and email and saves it to MongoDB.
- **Chat logging:** Every conversation is stored in MongoDB for later review.
- **Minimizable floating widget:** Collapses to a chat bubble; expands to a full chat window. No framework required — pure vanilla JS + CSS.
- **HTML-formatted replies:** The model returns clean `<strong>` / `<ul>` formatting instead of raw markdown.

---

## 🧱 Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend widget** | Vanilla JavaScript + CSS (no framework) | Injects the chat UI into any web page |
| **Backend API** | Node.js + [Express 5](https://expressjs.com) (ES modules) | `/chat` and `/lead` endpoints |
| **LLM** | OpenAI **GPT-4o** | Generates conversational answers |
| **Embeddings** | OpenAI **text-embedding-3-large** (3072 dims) | Turns text into vectors |
| **Vector DB** | [Pinecone](https://www.pinecone.io) (serverless, AWS `us-east-1`) | Stores & searches the knowledge base |
| **Database** | [MongoDB](https://www.mongodb.com) (Atlas) | Stores chat logs and captured leads |
| **Data pipeline** | Python (BeautifulSoup, python-docx) | Scrapes the website + brand docs and embeds them |
| **Backend hosting** | [Render](https://render.com) | Runs the Express backend (`wildnet-backend.onrender.com`) |
| **Frontend hosting** | [Vercel](https://vercel.com) | Serves the static widget (`chatbot.js`) |

---

## 🏗️ How It Works

```
                          ┌────────────────────────────────────────────┐
                          │  1. INGESTION (run once / when content changes) │
                          │                                            │
  wildnetedge.com  ─────► │  scraper/scrape_and_embed.py               │
  brand_guide.docx ─────► │   • scrape pages + read .docx              │
                          │   • chunk text                             │
                          │   • embed with text-embedding-3-large  ───►│──► Pinecone index
                          └────────────────────────────────────────────┘

                          ┌────────────────────────────────────────────┐
                          │  2. RUNTIME (every visitor message)         │
  Visitor types ────────► │  widget/chatbot.js  ──POST /chat──►         │
  a question              │  backend/server.js                         │
                          │   • embed the question                     │
                          │   • query Pinecone for top-4 matches  ◄────│◄── Pinecone
                          │   • send matches + question to GPT-4o      │
                          │   • return HTML answer                     │
                          │   • log the chat to MongoDB                │
                          └────────────────────────────────────────────┘
                                          │
                          If message mentions pricing/quote/cost/estimate:
                          bot asks for name + email ──POST /lead──► MongoDB
```

**In plain English:**

1. **Ingestion (offline).** The Python script scrapes key pages of `wildnetedge.com` and reads the `brand_guide.docx`, splits the text into ~300-word chunks, converts each chunk into a 3072-dimension vector with OpenAI, and stores those vectors in Pinecone. This is the bot's "memory."
2. **Runtime (per question).** When a visitor sends a message, the backend embeds the question, asks Pinecone for the 4 most similar knowledge chunks, and feeds those chunks + the question to GPT-4o with a strict system prompt ("only answer about Wildnet Edge, format replies as HTML"). The answer is returned to the widget and the exchange is logged to MongoDB.
3. **Lead capture.** If the message contains words like *pricing* or *quote*, the widget switches into "lead capture" mode, asks for a name and email, extracts the email with a regex, and posts it to the `/lead` endpoint which saves it in MongoDB.

---

## 📁 Project Structure

```
Chatbot/
├── backend/                # Node.js + Express API (deployed on Render)
│   ├── server.js           # /chat (RAG) and /lead (lead capture) endpoints
│   ├── package.json
│   └── .env.example        # Required environment variables
├── scraper/                # Python ingestion pipeline (run manually)
│   ├── scrape_and_embed.py # Scrapes site + docx, embeds into Pinecone
│   ├── brand_guide.docx    # Source brand/company document
│   └── requirements.txt
├── widget/                 # Embeddable frontend chat widget
│   ├── chatbot.js          # The entire widget (UI + logic), vanilla JS
│   └── index.html          # Local test page
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** 18+ and **Python** 3.9+
- Accounts / API keys for **OpenAI**, **Pinecone**, and **MongoDB Atlas**

### 1. Build the knowledge base (run once)

```bash
cd scraper
python -m venv venv
# Windows:  venv\Scripts\activate    |    macOS/Linux:  source venv/bin/activate
pip install -r requirements.txt

# Set your keys (PowerShell example)
$env:OPENAI_API_KEY="sk-..."
$env:PINECONE_API_KEY="..."

python scrape_and_embed.py
```

This creates the `wildnetedge-knowledge` Pinecone index and fills it with embeddings.

### 2. Run the backend API

```bash
cd backend
npm install

# Create your .env from the template and fill in the values
cp .env.example .env      # Windows: copy .env.example .env

npm start   # or: node server.js
```

The server listens on `http://localhost:5000` with two endpoints:

| Method | Endpoint | Body | Purpose |
|--------|----------|------|---------|
| `POST` | `/chat`  | `{ message, sessionId, pageUrl }` | Returns an AI answer `{ reply }` |
| `POST` | `/lead`  | `{ name, email, sessionId, pageUrl }` | Saves a captured lead |

### 3. Test the widget locally

Open `widget/index.html` in a browser. The chat bubble appears in the bottom-right.

> **Note:** `widget/chatbot.js` points at the live Render backend by default. To test against your local server, change `API_CHAT` and `API_LEAD` at the top of the file to `http://localhost:5000/chat` and `http://localhost:5000/lead`.

---

## 🌐 Embedding on a Website

The static widget (`widget/chatbot.js`) is deployed on **Vercel**. To embed it, add one line to any page — the widget builds its own styles and markup:

```html
<script src="https://your-vercel-deployment.vercel.app/chatbot.js" defer></script>
```

> **Deployment split:** the frontend widget is hosted on Vercel, and it calls the Express backend hosted on Render (`wildnet-backend.onrender.com`).

---

## 🔐 Environment Variables

See [`backend/.env.example`](backend/.env.example). Never commit your real `.env` — it's gitignored.

| Variable | Description |
|----------|-------------|
| `PORT` | Port for the Express server (Render sets this automatically) |
| `OPENAI_API_KEY` | OpenAI key for embeddings + chat completions |
| `PINECONE_API_KEY` | Pinecone API key |
| `PINECONE_INDEX` | Pinecone index name (`wildnetedge-knowledge`) |
| `MONGODB_URI` | MongoDB Atlas connection string |

---

## 📝 License

ISC
