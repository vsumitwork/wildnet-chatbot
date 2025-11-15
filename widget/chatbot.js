// widget/chatbot.js (v8 - With Minimized Icon + Lead Capture State)

(function(){
  // --- 1. CONFIGURATION ---
  const API_CHAT = "https://wildnet-backend.onrender.com/chat";
  const API_LEAD = "https://wildnet-backend.onrender.com/lead";

  // --- 2. WIDGET STATE (NEW) ---
  let chatState = "chatting"; // "chatting" or "capturingLead"

  // --- 3. CREATE WIDGET STYLES (Your version) ---
  const style = document.createElement("style");
  style.innerHTML = `
    #wildnet-chat {
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 350px;
      max-width: calc(100% - 40px);
      font-family: Arial, sans-serif;
      z-index: 99999;
      box-shadow: 0 5px 20px rgba(0,0,0,0.15);
      border-radius: 12px;
      overflow: hidden;
      background: #fff; /* Default background when expanded */
      transition: all 0.3s ease;
    }
    #wildnet-chat .header {
      padding: 12px 15px;
      font-weight: 600;
      background: #ff0000; /* Red */
      color: white;
      cursor: pointer;
      display: flex; 
      justify-content: space-between; 
      align-items: center; 
      transition: all 0.3s ease; 
      border-radius: 12px; /* Ensure header has its own radius */
    }
    #wildnet-chat .body {
      display: block;
      height: 400px;
      background: #000000; /* Black */
      display: flex;
      flex-direction: column;
    }
    #wildnet-chat .header-title { display: block; transition: opacity 0.3s ease; }
    #wildnet-chat .header-icon { display: none; width: 28px; height: 28px; }
    #wildnet-chat .header-icon svg { display: block; width: 100%; height: 100%; }
    #wildnet-chat .messages { flex: 1; overflow: auto; padding: 10px; }
    #wildnet-chat .inputRow { display: flex; border-top: 1px solid #333; background: #1a1a1a; }
    #wildnet-chat input { flex: 1; border: none; padding: 12px; font-size: 14px; background: transparent; color: #fff; }
    #wildnet-chat input::placeholder { color: #888; }
    #wildnet-chat input:focus { outline: none; }
    #wildnet-chat button { border: none; padding: 10px 15px; background: #ff0000; color: #fff; cursor: pointer; font-weight: 600; }
    #wildnet-chat .msg { margin-bottom: 8px; padding: 8px 12px; border-radius: 12px; max-width: 80%; font-size: 14px; line-height: 1.4; }
    #wildnet-chat .msg.bot { background: #e9e9eb; color: #000; text-align: left; align-self: flex-start; }
    #wildnet-chat .msg.user { background: #ff0000; color: #fff; text-align: left; align-self: flex-end; margin-left: auto; }
    #wildnet-chat .msg.loading { background: #e9e9eb; color: #555; text-align: left; align-self: flex-start; }
    #wildnet-chat .msg a { color: #06b6d4; }
    #wildnet-chat .msg b, #wildnet-chat .msg strong { font-weight: 600; }
    #wildnet-chat .msg ul { padding-left: 20px; }
    #wildnet-chat.minimized { width: 60px; height: 60px; border-radius: 50%; background: transparent; box-shadow: 0 5px 20px rgba(0,0,0,0.25); }
    #wildnet-chat.minimized .body { display: none; }
    #wildnet-chat.minimized .header { padding: 0; width: 60px; height: 60px; border-radius: 50%; justify-content: center; align-items: center; }
    #wildnet-chat.minimized .header-title { display: none; }
    #wildnet-chat.minimized .header-icon { display: block; }
  `;
  document.head.appendChild(style);

  // --- 4. CREATE WIDGET HTML (Your version) ---
  const container = document.createElement("div");
  container.id = "wildnet-chat";
  container.innerHTML = `
    <div class="header">
        <span class="header-title">Wildnet Edge Assistant</span>
        <div class="header-icon">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white">
                <path d="M0 0h24v24H0V0z" fill="none"/>
                <path d="M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V4c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z"/>
            </svg>
        </div>
    </div>
    <div class="body">
      <div class="messages" id="wn-messages">
         <div class="msg bot">Hello! How can I help you with Wildnet Edge or IT topics today?</div>
      </div>
      <div class="inputRow">
        <input id="wn-input" type="text" placeholder="Ask a question..." />
        <button id="wn-send">Send</button>
      </div>
    </div>
  `;
  document.body.appendChild(container);

  // --- 5. GET DOM ELEMENTS ---
  const messagesEl = document.getElementById("wn-messages");
  const inputEl = document.getElementById("wn-input");
  const sendBtn = document.getElementById("wn-send");
  const header = container.querySelector(".header");

  // --- 6. SESSION ID ---
  const sessionId = localStorage.getItem("wn_session") || (function(){ 
    const s = Math.random().toString(36).slice(2); 
    localStorage.setItem("wn_session", s); 
    return s; 
  })();

  // --- 7. WIDGET FUNCTIONS (UPDATED LOGIC) ---

  function toggleMinimize() {
    container.classList.toggle("minimized");
  }

  function appendMsg(text, cls = "bot") {
    const div = document.createElement("div");
    div.className = "msg " + cls;
    div.innerHTML = text; 
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  // NEW: Main function that routes to chat or lead capture
  async function handleSend() {
    const message = inputEl.value.trim();
    if (!message) return;

    appendMsg(message, "user");
    inputEl.value = "";
    const loadingMsg = appendMsg("…", "loading");

    if (chatState === "capturingLead") {
      // --- STATE 1: CAPTURE THE LEAD ---
      try {
        // Simple parser to find email
        const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)/i;
        const emailMatch = message.match(emailRegex);
        const email = emailMatch ? emailMatch[0] : null;
        
        // Use the rest of the message as the name
        const name = message.replace(emailRegex, "").replace(/my name is|my email is|and|is/gi, "").trim();

        if (!email) {
          loadingMsg.remove();
          appendMsg("I'm sorry, I couldn't find a valid email address. Could you please provide your name and email again?", "bot");
          return; // Stay in "capturingLead" state
        }

        // Send to /lead endpoint
        await fetch(API_LEAD, {
          method: "POST",
          headers: {"Content-Type":"application/json"},
          body: JSON.stringify({ 
            name: name || "Not provided", 
            email: email, 
            sessionId: sessionId, 
            pageUrl: location.href 
          })
        });

        loadingMsg.remove();
        appendMsg("Thank you! Our team will get in touch with you shortly.", "bot");
        chatState = "chatting"; // <-- RESET STATE

      } catch (e) {
        loadingMsg.remove();
        appendMsg("Sorry, there was an error saving your details. Please try again.", "bot");
      }

    } else {
      // --- STATE 2: NORMAL CHAT ---
      try {
        const resp = await fetch(API_CHAT, {
          method: "POST",
          headers: {"Content-Type":"application/json"},
          body: JSON.stringify({ 
            message: message, 
            sessionId: sessionId, 
            pageUrl: location.href 
          })
        });

        if (!resp.ok) { throw new Error("Network response was not ok"); }

        const data = await resp.json();
        loadingMsg.remove();
        appendMsg(data.reply || "Sorry, no answer available.", "bot");

        // Check for lead trigger
        if (/pricing|quote|cost|estimate/i.test(message)) {
          appendMsg("I can connect you with our sales team. May I have your name and email?", "bot");
          chatState = "capturingLead"; // <-- SET STATE
        }

      } catch (e) {
        console.error("Chat Error:", e);
        loadingMsg.remove();
        appendMsg("Sorry, I'm having trouble connecting. Please try again.", "bot");
      }
    }
  }

  // --- 8. EVENT LISTENERS (UPDATED) ---
  sendBtn.addEventListener("click", handleSend);
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      handleSend();
    }
  });
  header.addEventListener("click", toggleMinimize);

})();