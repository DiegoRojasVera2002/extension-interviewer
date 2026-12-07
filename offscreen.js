// Offscreen document for audio capture
// This runs in a hidden document context that HAS access to getUserMedia
import { OpenAITranscriber } from './openai-transcriber.js';

let transcriber = null;

console.log("Offscreen document loaded and ready for audio capture.");

// Listen for messages from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log("Offscreen received message:", message);

    if (message.action === 'startAudioCapture') {
        startAudioCapture(message.streamId, message.apiKey, sendResponse);
        return true; // Keep channel open for async response
    }

    if (message.action === 'stopAudioCapture') {
        stopAudioCapture(sendResponse);
        return true;
    }
});

async function startAudioCapture(streamId, apiKey, sendResponse) {
    try {
        console.log("Starting audio capture with stream ID:", streamId);
        console.log("Navigator.mediaDevices available:", !!navigator.mediaDevices);

        // getUserMedia is available here in the offscreen document!
        // Try modern syntax first, fallback to mandatory syntax
        let stream;
        try {
            console.log("Trying modern getUserMedia syntax...");
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    chromeMediaSource: 'tab',
                    chromeMediaSourceId: streamId
                }
            });
        } catch (modernError) {
            console.warn("Modern syntax failed, trying mandatory syntax:", modernError.message);
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    mandatory: {
                        chromeMediaSource: 'tab',
                        chromeMediaSourceId: streamId
                    }
                }
            });
        }

        console.log("Audio stream acquired successfully in offscreen document.");
        console.log("Stream tracks:", stream.getAudioTracks());

        // Create transcriber instance
        transcriber = new OpenAITranscriber(apiKey);

        // Set up callback to send transcriptions back to background
        transcriber.onTranscriptionUpdate = (text) => {
            console.log("Transcription update:", text);
            chrome.runtime.sendMessage({
                action: 'transcriptionUpdate',
                text: text
            });
        };

        // Start transcription
        transcriber.start(stream);
        console.log("Transcription started in offscreen document.");

        sendResponse({ status: 'success' });

    } catch (error) {
        console.error("DETAILED ERROR in offscreen audio capture:");
        console.error("Error name:", error.name);
        console.error("Error message:", error.message);
        console.error("Full error:", error);
        sendResponse({ status: 'error', message: `${error.name}: ${error.message}` });
    }
}

function stopAudioCapture(sendResponse) {
    if (transcriber) {
        transcriber.stop();
        transcriber = null;
        console.log("Audio capture stopped in offscreen document.");
        sendResponse({ status: 'success' });
    } else {
        console.warn("No active transcriber to stop.");
        sendResponse({ status: 'no_active_transcriber' });
    }
}
