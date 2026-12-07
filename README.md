# Interview Assistant (Chrome extension)

A Chrome extension that transcribes a meeting tab in real time and, on request, drafts an answer to
the last question with an LLM, all in a sidebar injected into the page.

![Chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![Deepgram](https://img.shields.io/badge/STT-Deepgram%20streaming-13EF93)
![OpenAI](https://img.shields.io/badge/OpenAI-Whisper%20%2B%20gpt--4o--mini-412991?logo=openai&logoColor=white)

## How it works

```
service worker: chrome.tabCapture.getMediaStreamId (meeting tab)
   └─▶ content script: getUserMedia(streamId) → tab audio stream
          └─▶ Deepgram WebSocket streaming  ── or ──  OpenAI Whisper chunks
                 └─▶ live transcript in the sidebar
                        └─▶ "Generate answer" → gpt-4o-mini → suggestion in the sidebar
```

Interesting parts:

- **Tab audio in Manifest V3:** MV3 service workers have no audio APIs, so the worker only mints a
  stream ID with `tabCapture.getMediaStreamId` and the content script opens the stream with
  `getUserMedia`. An offscreen-document variant (`offscreen.*`) is kept as an experiment
- **Two speech-to-text backends:** low-latency streaming with Deepgram over WebSocket
  (`deepgram-worker.js`) or chunked transcription with Whisper (`openai-transcriber.js`)
- **Sidebar UI** injected by a content script, toggled from the toolbar icon
- **Bring your own keys** stored in `chrome.storage.local`; nothing is hard-coded

## Install (developer mode)

1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select this folder
2. Open the sidebar from the toolbar icon and save your OpenAI (and optionally Deepgram) key
3. See `DEEPGRAM_SETUP.md` for the streaming setup; `test-audio.html` helps debug capture

## Files

```
manifest.json            # MV3: tabCapture, storage, scripting
background.js            # service worker: keys, capture, LLM calls
offscreen.html/.js       # experimental offscreen capture (not wired in)
deepgram-worker.js       # streaming STT over WebSocket
openai-transcriber.js    # Whisper fallback
content.js, sidebar.*    # injected sidebar UI
```

---

Built by [Diego Rojas](https://github.com/DiegoRojasVera2002).
