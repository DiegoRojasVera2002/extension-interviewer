// Background service worker for the extension
import { DeepgramWorker } from './deepgram-worker.js';

let activeTabId = null;
let deepgramWorker = null;
let fullTranscript = '';

console.log("Background script loaded.");

// --- 1. Sidebar Toggle ---
chrome.action.onClicked.addListener((tab) => {
    console.log("Action icon clicked.");
    // Prevent injection on protected URLs
    if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("https://chrome.google.com/")) {
        console.warn("Cannot inject script into a protected URL:", tab.url);
        return;
    }
    activeTabId = tab.id;
    console.log(`Active tab set to: ${activeTabId}`);

    chrome.scripting.executeScript({
        target: { tabId: activeTabId },
        files: ['content.js']
    }).then(() => {
        console.log("Content script injected.");
        chrome.tabs.sendMessage(activeTabId, { action: 'toggle_sidebar' });
    }).catch(err => console.error('Failed to inject content script:', err));
});

// --- 2. API Communication and Transcription Logic ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log("Message received in background:", message);

    if (message.action === 'saveApiKey') {
        chrome.storage.local.set({ apiKey: message.apiKey }, () => {
            console.log('API Key saved.');
            sendResponse({ status: 'success' });
        });
        return true;
    }

    if (message.action === 'startTranscription') {
        console.log("Start transcription message received.");

        // Get API key from storage first
        chrome.storage.local.get(['apiKey'], async (result) => {
            if (!result.apiKey) {
                console.error("API Key not found in storage.");
                if(activeTabId) chrome.tabs.sendMessage(activeTabId, { action: 'updateTranscription', text: "[Error: Deepgram API Key not set. Please save your API key first.]" });
                sendResponse({ status: 'error', message: 'API Key not found' });
                return;
            }
            console.log("API Key retrieved successfully.");

            try {
                console.log("Background: ===== STARTING TRANSCRIPTION =====");
                console.log("Background: API Key length:", result.apiKey?.length);
                console.log("Background: API Key first 10 chars:", result.apiKey?.substring(0, 10) + '...');

                // Create Deepgram worker and connect
                console.log("Background: Creating DeepgramWorker instance...");
                deepgramWorker = new DeepgramWorker();
                fullTranscript = '';

                // Setup transcript callback
                deepgramWorker.onTranscript = (transcript, isFinal) => {
                    if (isFinal) {
                        fullTranscript += transcript + ' ';
                        console.log('Background: ✅ Final transcript:', transcript);
                        if(activeTabId) chrome.tabs.sendMessage(activeTabId, {
                            action: 'updateTranscription',
                            text: fullTranscript.trim()
                        });
                    } else {
                        const tempTranscript = fullTranscript + '[' + transcript + ']';
                        console.log('Background: ⏳ Interim transcript:', transcript);
                        if(activeTabId) chrome.tabs.sendMessage(activeTabId, {
                            action: 'updateTranscription',
                            text: tempTranscript
                        });
                    }
                };

                // Connect to Deepgram
                console.log("Background: Attempting to connect to Deepgram WebSocket...");

                try {
                    await deepgramWorker.connect(result.apiKey);
                    console.log("Background: ✅✅✅ Connected to Deepgram successfully!");
                } catch (connectError) {
                    console.error("Background: ❌❌❌ FAILED to connect to Deepgram:", connectError);
                    console.error("Background: Error message:", connectError.message);
                    console.error("Background: Error stack:", connectError.stack);
                    throw connectError;
                }

                // Get stream ID for tab audio
                console.log("Attempting to capture tab audio using getMediaStreamId...");
                chrome.tabCapture.getMediaStreamId({ consumerTabId: activeTabId }, (streamId) => {
                    if (chrome.runtime.lastError || !streamId) {
                        console.error("Failed to get media stream ID:", chrome.runtime.lastError?.message);
                        if(activeTabId) chrome.tabs.sendMessage(activeTabId, { action: 'updateTranscription', text: "[Error: Could not get stream ID. Make sure audio is playing in the tab.]" });
                        sendResponse({ status: 'error', message: 'Failed to get stream ID' });
                        return;
                    }
                    console.log(`Got stream ID: ${streamId}`);

                    // Send streamId to content script to start capture
                    chrome.tabs.sendMessage(activeTabId, {
                        action: 'startCapture',
                        streamId: streamId
                    }, (response) => {
                        console.log("Start capture response from content script:", response);
                        sendResponse({ status: 'transcription_started' });
                    });
                });

            } catch (error) {
                console.error("Background: Error connecting to Deepgram:", error);
                if(activeTabId) chrome.tabs.sendMessage(activeTabId, {
                    action: 'updateTranscription',
                    text: `[Error: ${error.message}]`
                });
                sendResponse({ status: 'error', message: error.message });
            }
        });
        return true;
    }

    if (message.action === 'stopTranscription') {
        console.log("Stop transcription message received.");

        // Disconnect Deepgram
        if (deepgramWorker) {
            deepgramWorker.disconnect();
            deepgramWorker = null;
            console.log("Background: Deepgram disconnected");
        }

        // Stop content script capture
        if(activeTabId) {
            chrome.tabs.sendMessage(activeTabId, { action: 'stopCapture' }, (response) => {
                console.log("Stop capture response from content script:", response);
                sendResponse({ status: 'transcription_stopped' });
            });
        }
        return true;
    }

    if (message.action === 'audioChunk') {
        // Receive audio chunk from content script and send to Deepgram
        if (deepgramWorker && message.audioData) {
            const sent = deepgramWorker.sendAudio(message.audioData);
            if (sent) {
                console.log(`Background: Sent audio chunk to Deepgram (${message.audioData.size} bytes)`);
            } else {
                console.warn('Background: Could not send audio - Deepgram not connected');
            }
        }
        return true;
    }

    if (message.action === 'generateAnswer') {
        console.log('Request to generate answer received:', message);

        chrome.storage.local.get(['apiKey'], async (result) => {
            if (!result.apiKey) {
                sendResponse({ error: 'API Key not found. Please save your OpenAI API key first.' });
                return;
            }

            try {
                const systemPrompt = `You are an AI assistant helping a candidate during a job interview for a Software Engineer position.
Your task is to generate professional, concise, and confident answers in English based on:
1. The interviewer's question (transcribed in real-time)
2. The candidate's personal information (CV, skills, experiences)

Guidelines:
- Keep answers between 30-90 seconds when spoken (approximately 75-225 words)
- Be specific and use examples from the candidate's experience when relevant
- Sound natural and conversational, not robotic
- If the candidate's info doesn't directly address the question, provide general software engineering best practices
- Structure technical answers with: concept explanation → example → benefit/outcome
- Show enthusiasm and cultural fit`;

                const userPrompt = `Interviewer's Question: "${message.question}"

My Background Information:
${message.personalInfo || 'No personal information provided yet.'}

Please generate a professional answer in English that I can use to respond to this interview question.`;

                console.log('Calling OpenAI Chat Completions API...');

                const response = await fetch('https://api.openai.com/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${result.apiKey}`
                    },
                    body: JSON.stringify({
                        model: 'gpt-4o-mini',
                        messages: [
                            { role: 'system', content: systemPrompt },
                            { role: 'user', content: userPrompt }
                        ],
                        temperature: 0.7,
                        max_tokens: 500
                    })
                });

                if (!response.ok) {
                    const errorData = await response.json();
                    console.error('OpenAI API error:', errorData);
                    sendResponse({ error: `API Error: ${errorData.error?.message || 'Unknown error'}` });
                    return;
                }

                const data = await response.json();
                const generatedAnswer = data.choices[0]?.message?.content || 'No answer generated.';

                console.log('Answer generated successfully:', generatedAnswer);
                sendResponse({ answer: generatedAnswer });

            } catch (error) {
                console.error('Error generating answer:', error);
                sendResponse({ error: `Failed to generate answer: ${error.message}` });
            }
        });

        return true;
    }

    return true;
});

