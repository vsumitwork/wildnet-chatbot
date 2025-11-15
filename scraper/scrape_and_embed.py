# scrape_and_embed.py (v5 - Corrected for Free Tier Region)

import os, requests, math
from bs4 import BeautifulSoup
from openai import OpenAI
from docx import Document
from pinecone import Pinecone, ServerlessSpec  

# --- Credentials (Set in Environment) ---
OPENAI_KEY = os.environ["OPENAI_API_KEY"]
PINECONE_KEY = os.environ["PINECONE_API_KEY"]
INDEX_NAME = "wildnetedge-knowledge"

# --- Initialize Clients ---
client = OpenAI(api_key=OPENAI_KEY)
pc = Pinecone(api_key=PINECONE_KEY)

# --- Connect to Pinecone Index (Serverless) ---
if INDEX_NAME not in pc.list_indexes().names():
    print(f"Creating new Serverless index: {INDEX_NAME}")
    
    # --- THIS BLOCK IS UPDATED ---
    # The region is now set to "us-east-1", which is
    # the correct region for the free tier.
    pc.create_index(
        name=INDEX_NAME, 
        dimension=3072,  # text-embedding-3-large
        metric="cosine",
        spec=ServerlessSpec(
            cloud="aws",
            region="us-east-1"  # <-- THIS IS THE FIX
        )
    )

index = pc.Index(INDEX_NAME)

# --- Text Extraction Functions (No changes) ---

def scrape(url):
    """Scrapes text from a given URL."""
    try:
        r = requests.get(url, timeout=15)
        r.raise_for_status()
        soup = BeautifulSoup(r.text, "html.parser")
        for s in soup(["script", "style", "noscript", "nav", "footer"]):
            s.extract()
        text = soup.get_text(separator="\n")
        lines = [l.strip() for l in text.splitlines()]
        lines = [l for l in lines if l]
        return "\n".join(lines)
    except Exception as e:
        print(f"Error scraping {url}: {e}")
        return ""

def extract_text_from_docx(filepath):
    """Extracts text from a .docx file."""
    try:
        doc = Document(filepath)
        full_text = []
        for para in doc.paragraphs:
            full_text.append(para.text)
        return "\n".join(full_text)
    except Exception as e:
        print(f"Error reading docx file {filepath}: {e}")
        return ""

def chunk_text(text, max_chars=1500):
    """Chunks text into smaller pieces."""
    words = text.split()
    chunks=[]
    i=0
    while i < len(words):
        chunk_word_count = max_chars // 5 
        chunk = words[i:i + chunk_word_count]
        chunks.append(" ".join(chunk))
        i += chunk_word_count
    return [c for c in chunks if c.strip()]

# --- Main Embedding Logic (No changes) ---

if __name__ == "__main__":
    
    upserts = [] 

    # --- 1. PROCESS LOCAL DOCUMENTS ---
    doc_files = [
        "scraper/brand_guide.docx" 
    ]

    for doc_path in doc_files:
        print(f"Processing document: {doc_path}...")
        txt = extract_text_from_docx(doc_path)
        
        if not txt:
            print(f"Could not extract text from {doc_path}, skipping.")
            continue

        chunks = chunk_text(txt)
        print(f"  -> Found {len(chunks)} chunks.")

        for idx, c in enumerate(chunks):
            emb = client.embeddings.create(model="text-embedding-3-large", input=c).data[0].embedding
            meta = {"source": doc_path, "chunk": idx, "text": c[:500]}
            upserts.append((f"{doc_path}#${idx}", emb, meta))
            
            if len(upserts) >= 50:
                print("  -> Upserting batch of 50 to Pinecone...")
                index.upsert([(u[0], u[1], u[2]) for u in upserts])
                upserts=[]

    # --- 2. PROCESS WEBSITE URLS ---
    urls = [
      "https://wildnetedge.com/",
      "https://wildnetedge.com/about-us/",
      "https://wildnetedge.com/services/",
    ]

    for url in urls:
        print(f"Scraping URL: {url}...")
        txt = scrape(url)
        
        if not txt:
            print(f"Could not scrape text from {url}, skipping.")
            continue
            
        chunks = chunk_text(txt)
        print(f"  -> Found {len(chunks)} chunks.")
        
        for idx, c in enumerate(chunks):
            emb = client.embeddings.create(model="text-embedding-3-large", input=c).data[0].embedding
            meta = {"url": url, "chunk": idx, "text": c[:500]}
            upserts.append((f"{url}#${idx}", emb, meta))
            
            if len(upserts) >= 50:
                print("  -> Upserting batch of 50 to Pinecone...")
                index.upsert([(u[0], u[1], u[2]) for u in upserts])
                upserts=[]

    # --- 3. FINAL UPSERT ---
    if upserts:
        print(f"  -> Upserting final batch of {len(upserts)} to Pinecone...")
        index.upsert([(u[0], u[1], u[2]) for u in upserts])

    print("\n--- Embedding complete! ---")
    print(index.describe_index_stats())