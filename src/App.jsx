import React, { useState, useRef } from "react";
import {
  Send,
  Sparkles,
  ChevronLeft,
  AlertCircle,
  Loader2,
  MessageSquare,
  Clock,
  ShieldAlert,
  Flag,
  Hash,
  Heart,
  Quote,
  Upload,
  ArrowLeftRight,
  FileText,
  X,
} from "lucide-react";

const CATEGORIES = [
  {
    id: "romantic",
    label: "Romantic relationship",
    hint: "a partner, situationship, or someone you're dating",
    lens: "attachment, reciprocity, emotional safety, effort balance, and signs of genuine interest vs. ambivalence",
    deepDive: true,
  },
  {
    id: "dating",
    label: "Online dating (pre-relationship)",
    hint: "early-stage texting before anything is defined",
    lens: "genuine curiosity vs. low-effort/breadcrumbing, consistency, and whether interest is escalating or stalling",
    deepDive: true,
  },
  {
    id: "friendship",
    label: "Friendship",
    hint: "a close or casual friend",
    lens: "mutual support, reciprocity, warmth, and whether the friendship feels balanced or one-sided",
    deepDive: true,
  },
  {
    id: "family",
    label: "Family",
    hint: "a parent, sibling, or relative",
    lens: "boundaries, old dynamics resurfacing, tone shifts, and whether communication feels respectful",
    deepDive: true,
  },
  {
    id: "parenting",
    label: "Parenting / co-parenting",
    hint: "coordinating about kids with a partner or ex",
    lens: "cooperation, tone toward the other parent, consistency, and child-centeredness vs. conflict-seeking",
    deepDive: true,
  },
  {
    id: "conflict",
    label: "Conflict or hard conversation",
    hint: "an argument or tense exchange",
    lens: "de-escalation, accountability, listening, and whether resolution was actually reached",
    deepDive: true,
  },
  {
    id: "work",
    label: "Work / professional",
    hint: "a colleague, manager, or client",
    lens: "clarity, professionalism, boundaries, and power dynamics",
    deepDive: false,
  },
  {
    id: "customer",
    label: "Customer / client service",
    hint: "you're on the receiving end of a business interaction",
    lens: "responsiveness, tone, follow-through, and whether your issue was actually resolved",
    deepDive: false,
  },
  {
    id: "group",
    label: "Group chat dynamics",
    hint: "reading tone across multiple people",
    lens: "who dominates the conversation, tone shifts, alliances, and overall group warmth",
    deepDive: false,
  },
  {
    id: "general",
    label: "General / other",
    hint: "anything that doesn't fit neatly above",
    lens: "overall tone, intent, and communication style",
    deepDive: false,
  },
];

const SENTIMENT_STYLE = {
  positive: { bg: "rgba(95,163,156,0.28)", border: "#5FA39C", dot: "#5FA39C" },
  caution: { bg: "rgba(201,123,132,0.28)", border: "#C97B84", dot: "#C97B84" },
  neutral: { bg: "rgba(227,165,66,0.24)", border: "#E3A542", dot: "#E3A542" },
};

const STOPWORDS = new Set([
  "the","a","an","and","or","but","is","are","was","were","be","been","to","of","in","on","at",
  "for","with","it","this","that","i","you","me","my","your","im","its","so","just","not","do",
  "did","have","has","had","if","as","then","they","he","she","we","us","our","their","than",
  "too","very","can","will","would","could","should","about","what","when","where","why","how",
  "who","which","there","here","from","by","up","out","no","yes","ok","okay","like","get","got",
  "going","go","well","really","know","think","yeah","lol","u","ur","one","all","some","them",
];

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildAnnotatedText(original, patterns) {
  const marks = [];
  (patterns || []).forEach((p, idx) => {
    if (!p.evidence_quote) return;
    const q = p.evidence_quote.trim();
    if (q.length < 4) return;
    const i = original.indexOf(q);
    if (i !== -1) marks.push({ start: i, end: i + q.length, patternIdx: idx });
  });
  marks.sort((a, b) => a.start - b.start);
  const clean = [];
  let lastEnd = -1;
  for (const m of marks) {
    if (m.start >= lastEnd) {
      clean.push(m);
      lastEnd = m.end;
    }
  }
  const segments = [];
  let cursor = 0;
  for (const m of clean) {
    if (m.start > cursor) segments.push({ text: original.slice(cursor, m.start), mark: null });
    segments.push({ text: original.slice(m.start, m.end), mark: m.patternIdx });
    cursor = m.end;
  }
  if (cursor < original.length) segments.push({ text: original.slice(cursor), mark: null });
  return segments;
}

function topWords(text) {
  const counts = {};
  (text.toLowerCase().match(/[a-z']+/g) || []).forEach((w) => {
    if (w.length < 3 || STOPWORDS.has(w)) return;
    counts[w] = (counts[w] || 0) + 1;
  });
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word, count]) => ({ word, count }));
}

function parseTimeToMinutes(t) {
  if (!t) return null;
  const m = t.trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (m[3]) {
    const ap = m[3].toLowerCase();
    if (ap === "pm" && h !== 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
  }
  return h * 60 + min;
}

// Converts common export formats (WhatsApp txt export, both Android and iOS styles)
// into our internal "[HH:MM] Sender: text" line format, so timestamps survive.
function convertChatExport(raw) {
  const waLineRe = /^\u200e?\[?(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s*(\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp][Mm.]*)?)\]?\s*-?\s*([^:\n]{1,40}):\s(.*)$/;
  const lines = raw.split(/\r?\n/);
  const converted = lines.map((line) => {
    const m = line.match(waLineRe);
    if (!m) return line;
    let time = m[2].trim();
    time = time.replace(/^(\d{1,2}:\d{2})(?::\d{2})?\s*([AaPp][Mm.]*)?$/, (_, hm, ap) => hm + (ap ? " " + ap.replace(/\./g, "").toUpperCase() : ""));
    const sender = m[3].trim();
    const text = m[4];
    return `[${time}] ${sender}: ${text}`;
  });
  return converted.join("\n");
}

const SYSTEM_LINE_HINTS = ["end-to-end encrypted", "created this group", "changed the subject", "added you", "missed voice call", "missed video call"];

function detectSenders(convertedText) {
  const re = /^\[\d{1,2}:\d{2}(?:\s?[AaPp][Mm])?\]\s([^:\n]{1,40}):/gm;
  const order = [];
  let m;
  while ((m = re.exec(convertedText)) !== null) {
    const name = m[1].trim();
    if (SYSTEM_LINE_HINTS.some((h) => name.toLowerCase().includes(h))) continue;
    if (!order.includes(name)) order.push(name);
    if (order.length >= 2) break;
  }
  return order;
}

function parseMessages(raw, meLabel, themLabel) {
  const lineRe = new RegExp(
    "^\\s*(?:\\[?(\\d{1,2}:\\d{2}\\s*(?:[AaPp][Mm])?)\\]?\\s*[-\u2013]?\\s*)?(" +
      escapeRe(meLabel) +
      "|" +
      escapeRe(themLabel) +
      ")\\s*:\\s*(.*)$",
    "i"
  );
  const lines = raw.split(/\r?\n/);
  const messages = [];
  for (const line of lines) {
    const m = line.match(lineRe);
    if (m) {
      const sender = m[2].toLowerCase() === meLabel.toLowerCase() ? "me" : "them";
      messages.push({ sender, time: m[1] || null, text: m[3] });
    } else if (messages.length && line.trim()) {
      messages[messages.length - 1].text += " " + line.trim();
    }
  }
  return messages;
}

function computeMetrics(messages) {
  const me = messages.filter((m) => m.sender === "me");
  const them = messages.filter((m) => m.sender === "them");
  const longestOf = (arr) => arr.reduce((a, b) => ((b.text.length > (a ? a.text.length : 0)) ? b : a), null);
  const blockRe = /\bblock(?:ed|ing)?\b/i;

  const hasTimestamps = messages.some((m) => m.time);
  let respMe = [], respThem = [];
  let starterMe = 0, starterThem = 0, starterExamples = [];

  if (hasTimestamps) {
    let prevMin = null, prevSender = null;
    messages.forEach((m, i) => {
      const min = parseTimeToMinutes(m.time);
      if (min != null && prevMin != null) {
        let diff = min - prevMin;
        if (diff < 0) diff += 1440;
        if (diff > 240) {
          if (m.sender === "me") starterMe++; else starterThem++;
          if (starterExamples.length < 3) starterExamples.push(m);
        } else if (prevSender && prevSender !== m.sender) {
          if (m.sender === "me") respMe.push(diff); else respThem.push(diff);
        }
      } else if (i === 0) {
        if (m.sender === "me") starterMe++; else starterThem++;
        starterExamples.push(m);
      }
      if (min != null) { prevMin = min; prevSender = m.sender; }
    });
  } else if (messages[0]) {
    if (messages[0].sender === "me") starterMe++; else starterThem++;
    starterExamples.push(messages[0]);
  }

  const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);

  return {
    countMe: me.length,
    countThem: them.length,
    longestMe: longestOf(me),
    longestThem: longestOf(them),
    firstThem: them[0] || null,
    blockMe: me.filter((m) => blockRe.test(m.text)).length,
    blockThem: them.filter((m) => blockRe.test(m.text)).length,
    topWordsMe: topWords(me.map((m) => m.text).join(" ")),
    topWordsThem: topWords(them.map((m) => m.text).join(" ")),
    hasTimestamps,
    avgRespMe: avg(respMe),
    avgRespThem: avg(respThem),
    starterMe,
    starterThem,
    starterExamples,
  };
}

async function callClaude(system, user) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!response.ok) throw new Error(`API error: ${response.status}`);
  const data = await response.json();
  const textBlock = (data.content || []).find((b) => b.type === "text");
  if (!textBlock) throw new Error("No text response from model");
  return textBlock.text.trim();
}

function stripFences(text) {
  return text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
}

function fmtMin(min) {
  if (min == null) return "—";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export default function ChatAnalyzer() {
  const [stage, setStage] = useState("category");
  const [category, setCategory] = useState(null);
  const [customCategory, setCustomCategory] = useState("");
  const [context, setContext] = useState("");
  const [conversation, setConversation] = useState("");
  const [meLabel, setMeLabel] = useState("Me");
  const [themLabel, setThemLabel] = useState("Them");
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [uploadNote, setUploadNote] = useState("");
  const fileInputRef = useRef(null);

  const catInfo = CATEGORIES.find((c) => c.id === category);
  const selectedCategory = category === "general" && customCategory.trim()
    ? { ...catInfo, label: customCategory.trim() }
    : catInfo;

  async function handleAnalyze() {
    if (!conversation.trim()) return;
    setStage("loading");
    setErrorMsg("");

    const labelForPrompt = category === "general" && customCategory.trim() ? customCategory.trim() : catInfo.label;
    const meL = meLabel.trim() || "Me";
    const themL = themLabel.trim() || "Them";
    const messages = parseMessages(conversation, meL, themL);
    const metrics = computeMetrics(messages);

    const userPrompt = `${context.trim() ? `Context from the user: ${context.trim()}\n\n` : ""}Conversation to analyze (${meL} = the user, ${themL} = the other person):\n"""\n${conversation.trim()}\n"""`;

    const systemA = `You are a thoughtful, emotionally intelligent conversation analyst. You analyze a pasted chat/text conversation between the user and another person, in the context of a "${labelForPrompt}" relationship. Focus your analysis through this lens: ${catInfo.lens}.

Rules:
- Be balanced and non-alarmist. Do not diagnose people or assign clinical labels.
- Do not assume gender, age, or intent beyond what's in the text.
- Every "evidence_quote" MUST be an exact, verbatim substring copied from the conversation provided (same spelling, punctuation, casing) so it can be located programmatically. Keep each quote short (under 12 words).
- Respond with ONLY valid JSON, no markdown fences, no preamble. Use this exact shape:
{
  "tone_summary": "2-3 sentence plain-language summary of the overall tone and dynamic",
  "vibe_word": "one or two word label for the overall vibe",
  "patterns": [
    { "name": "short pattern name", "sentiment": "positive" | "caution" | "neutral", "description": "1-2 sentence explanation", "evidence_quote": "exact substring from the conversation" }
  ],
  "suggestions": ["short, practical, kind suggestion", "..."]
}
Include 3-5 patterns and 2-4 suggestions. Only include an evidence_quote if confident it is verbatim; otherwise omit that pattern.`;

    try {
      const rawA = await callClaude(systemA, userPrompt);
      const parsedA = JSON.parse(stripFences(rawA));

      let deepDive = null;
      if (catInfo.deepDive) {
        const metricsSummary = JSON.stringify({
          message_count_me: metrics.countMe,
          message_count_them: metrics.countThem,
          avg_response_time_me_minutes: metrics.avgRespMe,
          avg_response_time_them_minutes: metrics.avgRespThem,
          who_starts_more: metrics.starterMe === metrics.starterThem ? "even" : metrics.starterMe > metrics.starterThem ? meL : themL,
          block_mentions_by_them: metrics.blockThem,
          block_mentions_by_me: metrics.blockMe,
        });

        const systemB = `You are a thoughtful, emotionally intelligent relationship-pattern analyst, working in the context of a "${labelForPrompt}" relationship. You will read a conversation plus some computed statistics, and produce a tentative, non-clinical read. Never present these as diagnoses or certainties — they are informal pattern reads meant to support the user's own reflection.

Computed stats for grounding (from ${meL} and ${themL}'s actual messages): ${metricsSummary}

Rules:
- "interest_grade.grade" is a letter grade (A+ to F) estimating ${themL}'s level of engagement/interest, grounded in actual behavior (initiation, response consistency, message effort, follow-through) — not just tone.
- "attachment_them" and "attachment_me" give an informal, hedged read using everyday attachment-style language (e.g. secure, anxious, avoidant, disorganized/fearful-avoidant, or "not enough signal") with brief reasoning tied to specific behaviors in the text. Explicitly note this is not a diagnosis.
- "red_flags" lists concrete concerning patterns if present (can be an empty array if none stand out) — avoid manufacturing flags that aren't supported by the text.
- Every "evidence_quote" must be an exact verbatim substring from the conversation, under 12 words.
- Respond with ONLY valid JSON, no markdown fences:
{
  "interest_grade": { "grade": "B+", "reasoning": "1-2 sentences grounded in behavior" },
  "attachment_them": { "style": "e.g. Anxious-leaning (tentative)", "reasoning": "1-2 sentences" },
  "attachment_me": { "style": "e.g. Secure-leaning (tentative)", "reasoning": "1-2 sentences" },
  "red_flags": [ { "flag": "short label", "evidence_quote": "exact substring or empty string" } ]
}`;

        const systemC = `You are a thoughtful relationship-pattern analyst. Write a detailed, grounded behavioral analysis of ${themL} specifically, based only on this conversation, in the context of a "${labelForPrompt}" relationship. Cover: what ${themL} tends to do or has been doing (recurring habits, effort patterns, how they handle tension or requests, consistency between words and actions, warmth vs. withdrawal patterns). Write 3-4 short paragraphs, plain language, no headers, no markdown formatting, no bullet points — just prose. Be specific and grounded in the text, not generic. Avoid clinical or diagnostic language; this is a behavioral pattern read, not a diagnosis. Do not use JSON — respond with plain text only.`;

        const rawB = await callClaude(systemB, userPrompt);
        const parsedB = JSON.parse(stripFences(rawB));
        const rawC = await callClaude(systemC, userPrompt);

        deepDive = { ...parsedB, behavioral_pattern: stripFences(rawC) };
      }

      setResult({
        ...parsedA,
        deepDive,
        deepDiveEnabled: !!catInfo.deepDive,
        metrics,
        meLabel: meL,
        themLabel: themL,
      });
      setStage("results");
    } catch (err) {
      console.error(err);
      setErrorMsg("Something went wrong analyzing this conversation. Please try again.");
      setStage("error");
    }
  }

  function handleFileSelect(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const isTextLike = /\.(txt|csv|log)$/i.test(file.name) || file.type.startsWith("text/");
    if (!isTextLike) {
      setUploadNote("That file type isn't supported yet — export your chat as .txt and upload that instead.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const raw = String(ev.target.result || "");
      const converted = convertChatExport(raw);
      setConversation(converted);
      setUploadedFileName(file.name);

      const senders = detectSenders(converted);
      if (senders.length >= 2) {
        setMeLabel(senders[0]);
        setThemLabel(senders[1]);
        setUploadNote(`Detected "${senders[0]}" and "${senders[1]}" as the two senders — check below that "Your label" is actually you (use the swap button if it's backwards).`);
      } else if (senders.length === 1) {
        setThemLabel(senders[0]);
        setUploadNote(`Detected "${senders[0]}" as a sender. Set "Your label" to match how your own messages are labeled.`);
      } else {
        setUploadNote("Loaded the file, but couldn't auto-detect sender names — set the labels below manually, or check the pasted text matches the label format.");
      }
    };
    reader.onerror = () => setUploadNote("Couldn't read that file — try pasting the conversation instead.");
    reader.readAsText(file);
  }

  function swapLabels() {
    setMeLabel(themLabel);
    setThemLabel(meLabel);
  }

  function clearUpload() {
    setUploadedFileName("");
    setUploadNote("");
    setConversation("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function reset() {
    setStage("category");
    setCategory(null);
    setCustomCategory("");
    setContext("");
    setConversation("");
    setResult(null);
    setErrorMsg("");
  }

  const annotatedSegments = result ? buildAnnotatedText(conversation, result.patterns || []) : [];

  return (
    <div style={styles.appBg}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
        * { box-sizing: border-box; }
        .fade-in { animation: fadeIn 0.4s ease both; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .cat-btn:hover { border-color: #E3A542 !important; background: rgba(227,165,66,0.08) !important; }
        .primary-btn:hover { filter: brightness(1.08); }
        .primary-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        textarea::placeholder, input::placeholder { color: #6B7280; }
        ::selection { background: rgba(227,165,66,0.35); }
      `}</style>

      <div style={styles.shell}>
        <div style={styles.header}>
          <div style={styles.seal}>✎</div>
          <div>
            <div style={styles.eyebrow}>READ BETWEEN THE LINES</div>
            <h1 style={styles.title}>Conversation An
