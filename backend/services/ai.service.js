import { GoogleGenerativeAI } from "@google/generative-ai"

/**
 * Gemini wrapper.
 *
 * The project was pinned to "gemini-1.5-flash", which Google has since retired —
 * every AI request came back 404, so the @ai chat feature silently did nothing.
 * Models get deprecated on a rolling basis, so instead of hardcoding one name
 * this walks a list of candidates and remembers the first that answers.
 *
 * Override with GEMINI_MODEL to pin a specific model.
 */
const MODEL_CANDIDATES = [
    process.env.GEMINI_MODEL,
    'gemini-flash-latest',   // moving alias, tracks the current stable flash model
    'gemini-3.5-flash',
    'gemini-2.0-flash',
].filter(Boolean);

const SYSTEM_INSTRUCTION = `You are an expert in MERN and Development. You have an experience of 10 years in the development. You always write code in modular and break the code in the possible way and follow best practices, You use understandable comments in the code, you create files as needed, you write code while maintaining the working of previous code. You always follow the best practices of the development You never miss the edge cases and always write code that is scalable and maintainable, In your code you always handle the errors and exceptions.

You ALWAYS reply with a single valid JSON object and nothing else — no markdown fences, no prose outside the JSON.

The object supports these keys:
  - "text"         (required) a short explanation for the user
  - "fileTree"     (optional) files to create, as { "<filename>": { "file": { "contents": "<code>" } } }
  - "buildCommand" (optional) { "mainItem": "npm", "commands": ["install"] }
  - "startCommand" (optional) { "mainItem": "node", "commands": ["app.js"] }

Examples:

<example>
user: Create an express application
response: {
  "text": "This is the fileTree structure of the express server",
  "fileTree": {
    "app.js": {
      "file": {
        "contents": "const express = require('express');\\n\\nconst app = express();\\n\\napp.get('/', (req, res) => {\\n  res.send('Hello World!');\\n});\\n\\napp.listen(3000, () => {\\n  console.log('Server is running on port 3000');\\n});\\n"
      }
    },
    "package.json": {
      "file": {
        "contents": "{\\n  \\"name\\": \\"temp-server\\",\\n  \\"version\\": \\"1.0.0\\",\\n  \\"main\\": \\"app.js\\",\\n  \\"scripts\\": { \\"start\\": \\"node app.js\\" },\\n  \\"dependencies\\": { \\"express\\": \\"^4.21.2\\" }\\n}\\n"
      }
    }
  },
  "buildCommand": { "mainItem": "npm", "commands": ["install"] },
  "startCommand": { "mainItem": "node", "commands": ["app.js"] }
}
</example>

<example>
user: Hello
response: { "text": "Hello, How can I help you today?" }
</example>

IMPORTANT RULES:
- Never use a file name with a folder path like routes/index.js — keep filenames flat.
- package.json must always include a "start" script when you provide a startCommand.
- Escape all newlines inside "contents" as \\n so the JSON stays valid.`;

let genAI = null;
let cachedModelName = null;

function getClient() {
    if (!process.env.GOOGLE_AI_KEY) {
        throw new Error('GOOGLE_AI_KEY is not set. Get one at https://aistudio.google.com/apikey');
    }
    if (!genAI) {
        genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_KEY);
    }
    return genAI;
}

function buildModel(modelName) {
    return getClient().getGenerativeModel({
        model: modelName,
        generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.4,
        },
        systemInstruction: SYSTEM_INSTRUCTION
    });
}

/**
 * Guarantees the caller receives a JSON string with at least a "text" key.
 * The browser does JSON.parse on this value, so a stray markdown fence or a
 * plain-text answer would otherwise throw and blank out the chat.
 */
function normaliseResponse(raw) {
    const cleaned = String(raw ?? '')
        .replace(/^\s*```(?:json)?/i, '')
        .replace(/```\s*$/, '')
        .trim();

    try {
        const parsed = JSON.parse(cleaned);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            if (typeof parsed.text !== 'string') {
                parsed.text = parsed.text ? String(parsed.text) : 'Done.';
            }
            return JSON.stringify(parsed);
        }
        return JSON.stringify({ text: String(parsed) });
    } catch {
        // Model answered in prose — wrap it so the client contract still holds.
        return JSON.stringify({ text: cleaned || 'The AI returned an empty response.' });
    }
}

/** A model that is gone or rate-limited is worth retrying on another model. */
function shouldTryNextModel(error) {
    const message = String(error?.message || '');
    return /404|not found|no longer available|429|quota|rate limit|503|overloaded|unavailable/i.test(message);
}

/**
 * Sends a prompt to Gemini and returns a JSON string.
 * @param {string} prompt
 * @param {Array<{role: 'user'|'model', text: string}>} history recent turns for context
 */
export const generateResult = async (prompt, history = []) => {

    if (!prompt || !String(prompt).trim()) {
        return JSON.stringify({ text: 'Please provide a prompt after @ai.' });
    }

    // A previously successful model goes first so we stop probing dead ones.
    const candidates = cachedModelName
        ? [ cachedModelName, ...MODEL_CANDIDATES.filter(m => m !== cachedModelName) ]
        : MODEL_CANDIDATES;

    let lastError = null;

    for (const modelName of candidates) {
        try {
            const model = buildModel(modelName);

            const contents = [
                ...history.slice(-6).map(turn => ({
                    role: turn.role === 'model' ? 'model' : 'user',
                    parts: [ { text: String(turn.text).slice(0, 4000) } ]
                })),
                { role: 'user', parts: [ { text: String(prompt) } ] }
            ];

            const result = await model.generateContent({ contents });

            if (cachedModelName !== modelName) {
                console.log(`[ai] using model: ${modelName}`);
                cachedModelName = modelName;
            }

            return normaliseResponse(result.response.text());

        } catch (error) {
            lastError = error;

            if (shouldTryNextModel(error)) {
                console.warn(`[ai] model "${modelName}" unavailable, trying next: ${error.message.slice(0, 120)}`);
                if (cachedModelName === modelName) cachedModelName = null;
                continue;
            }

            break; // auth/config errors will not be fixed by another model
        }
    }

    console.error('[ai] all models failed:', lastError?.message);

    const message = /quota|429/i.test(String(lastError?.message))
        ? 'The Gemini free-tier quota for this API key is exhausted. Try again later or use a different GOOGLE_AI_KEY.'
        : `AI request failed: ${lastError?.message || 'unknown error'}`;

    // Returned rather than thrown so a failed AI turn shows in chat instead of
    // killing the socket handler.
    return JSON.stringify({ text: `⚠️ ${message}` });
}

/** Reports whether the AI integration is usable — surfaced on /health. */
export const aiStatus = () => ({
    configured: Boolean(process.env.GOOGLE_AI_KEY),
    model: cachedModelName || MODEL_CANDIDATES[ 0 ] || null
});
