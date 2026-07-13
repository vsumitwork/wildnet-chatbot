// backend/server.js (v6 - Forcing HTML output)

import express from "express";
import bodyParser from "body-parser";
import dotenv from "dotenv";
import cors from "cors";
import { OpenAI } from "openai";
import { Pinecone } from "@pinecone-database/pinecone";
import { MongoClient } from "mongodb";

dotenv.config();
const app = express();
app.use(bodyParser.json());
app.use(cors());

// --- OpenAI Client ---
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// --- Pinecone Client ---
const pinecone = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY,
});
const index = pinecone.index(process.env.PINECONE_INDEX);

// --- MongoDB Client ---
// Connect in the background so a DB outage/misconfig can NEVER crash the
// server at startup (which would make Render's deploy fail with status 1).
// An explicit DB name is passed so it works even when MONGODB_URI has no
// database in the path (the default Atlas connection string omits it).
const DB_NAME = process.env.MONGODB_DB || "wildnet";
let db = null;

async function connectMongo() {
  try {
    const mongo = new MongoClient(process.env.MONGODB_URI);
    await mongo.connect();
    db = mongo.db(DB_NAME);
    console.log("Connected to MongoDB!");
  } catch (err) {
    console.error("MongoDB connection failed, retrying in 5s:", err.message);
    setTimeout(connectMongo, 5000);
  }
}
connectMongo();

// --- Health check (Render pings this to confirm the service is up) ---
app.get("/", (_req, res) => res.json({ status: "ok" }));

// --- ⬇️⬇️ THIS PROMPT IS THE FIX ⬇️⬇️ ---
const SYSTEM_PROMPT = `You are the "Wildnet Edge Assistant," a professional and helpful AI agent.
Your tone should be friendly, confident, and conversational.

## Your Rules:
1.  **STRICTLY On-Topic:** You MUST only answer questions related to Wildnet Edge company information, services, portfolio, or the IT industry.
2.  **No Unrelated Questions:** If the user asks anything unrelated (like sports, weather, or other companies), politely say: "Sorry, I can only help with questions about Wildnet Edge and our services."
3.  **Use Context:** Base your answers *only* on the provided context snippets.
4.  **Synthesize Answers:** Re-write the information into a smooth, helpful, conversational paragraph.
5.  **Format Replies with HTML:** You MUST format your replies using simple HTML tags.
    * Use <strong>...</strong> for bolding.
    * Use <ul> for bulleted lists and <li> for list items.
    * Do NOT use markdown (like ** or -).
`;
// --- ⬆️⬆️ END OF UPDATED PROMPT ⬆️⬆️ ---


// --- /chat Endpoint ---
app.post("/chat", async (req, res) => {
  try {
    const { message, sessionId, pageUrl } = req.body;
    if (!message) return res.status(400).json({ error: "message required" });

    // 1) create embedding for query
    const embRes = await openai.embeddings.create({
      model: "text-embedding-3-large",
      input: message,
    });
    const qvec = embRes.data[0].embedding;

    // 2) semantic search in Pinecone
    const queryRes = await index.query({
      vector: qvec,
      topK: 4, 
      includeMetadata: true,
    });
    const contexts = (queryRes.matches || []).map((m) => m.metadata.text);

    // 3) create prompt + call OpenAI
    const contextText = contexts.join("\n---\n");
    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "system", content: `Context:\n${contextText}` }, 
      { role: "user", content: message },
    ];

    const chatRes = await openai.chat.completions.create({
      model: "gpt-4o",
      messages,
      max_tokens: 512,
    });

    const reply = chatRes.choices[0].message.content;

    // 4) store minimal chat log (best-effort — never let logging break the reply)
    if (db) {
      try {
        await db.collection("chats").insertOne({
          sessionId,
          pageUrl,
          question: message,
          reply,
          createdAt: new Date(),
        });
      } catch (logErr) {
        console.error("Failed to log chat:", logErr.message);
      }
    }

    return res.json({ reply });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "server error" });
  }
});

// --- /lead Endpoint ---
app.post("/lead", async (req, res) => {
  try {
    const { name, email, phone, sessionId, pageUrl } = req.body;
    if (!email) return res.status(400).json({ error: "email required" });
    if (!db) return res.status(503).json({ error: "database unavailable, try again shortly" });
    const lead = {
      name,
      email,
      phone,
      sessionId,
      pageUrl,
      createdAt: new Date(),
    };
    await db.collection("leads").insertOne(lead);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "could not save lead" });
  }
});

const port = process.env.PORT || 5000;
app.listen(port, '0.0.0.0', () => console.log(`Server listening on port ${port}`));