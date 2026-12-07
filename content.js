// IIFE to prevent multiple injections and variable re-declarations
(() => {
    // If the script has already been injected, do nothing.
    if (window.hasInjectedInterviewAssistant) {
        return;
    }
    window.hasInjectedInterviewAssistant = true;

    const SIDEBAR_ID = 'interview-assistant-sidebar';

    // Audio capture variables
    let mediaStream = null;
    let mediaRecorder = null;
    let isStreaming = false;
    let audioContext = null;
    let sourceNode = null;

    // Function to toggle the sidebar
    function toggleSidebar() {
        const existingSidebar = document.getElementById(SIDEBAR_ID);
        if (existingSidebar) {
            existingSidebar.remove();
            document.body.style.marginRight = '';
        } else {
            const sidebar = document.createElement('iframe');
            sidebar.id = SIDEBAR_ID;
            sidebar.src = chrome.runtime.getURL('sidebar.html');
            sidebar.style.cssText = `
                position: fixed;
                top: 0;
                right: 0;
                width: 380px;
                height: 100%;
                border: none;
                box-shadow: -2px 0 15px rgba(0,0,0,0.2);
                z-index: 999999;
            `;
            document.body.appendChild(sidebar);
            document.body.style.marginRight = '380px';
        }
    }

    // Start audio capture and send to background script
    async function startCapture(streamId) {
        try {
            console.log('Content script: Starting audio capture with stream ID:', streamId);

            // Get media stream from tab audio
            mediaStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    mandatory: {
                        chromeMediaSource: 'tab',
                        chromeMediaSourceId: streamId
                    }
                }
            });

            console.log('Content script: ✅ Media stream acquired from tab audio');

            // IMPORTANT: Create audio loopback so you can HEAR the audio
            // Chrome silences the tab audio when capturing, so we need to play it back
            audioContext = new AudioContext();
            sourceNode = audioContext.createMediaStreamSource(mediaStream);

            // Connect to audio destination (speakers) so you can hear it
            sourceNode.connect(audioContext.destination);
            console.log('Content script: ✅ Audio loopback enabled - you should hear the audio now!');

            // Check MediaRecorder support
            if (!MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
                throw new Error('audio/webm;codecs=opus format not supported in this browser');
            }

            isStreaming = true;

            // Create MediaRecorder with short intervals for real-time streaming
            mediaRecorder = new MediaRecorder(mediaStream, {
                mimeType: 'audio/webm;codecs=opus',
                audioBitsPerSecond: 16000
            });

            console.log('Content script: MediaRecorder created for streaming');

            // Send audio chunks to background script
            mediaRecorder.addEventListener('dataavailable', async (event) => {
                if (event.data.size > 0) {
                    console.log(`Content script: 🎵 Sending audio chunk to background: ${event.data.size} bytes`);
                    // Send audio chunk to background script
                    chrome.runtime.sendMessage({
                        action: 'audioChunk',
                        audioData: event.data
                    });
                }
            });

            mediaRecorder.addEventListener('stop', () => {
                console.log('Content script: MediaRecorder stopped');
            });

            // Start recording with 250ms intervals for real-time streaming
            mediaRecorder.start(250);
            console.log('Content script: 🎙️ Real-time capture started (250ms intervals)');

            updateTranscription('🎙️ Listening in REAL-TIME...');

        } catch (error) {
            console.error('Error in startCapture:', error);
            updateTranscription(`[Error: ${error.message}]`);
        }
    }

    // Stop audio capture
    function stopCapture() {
        console.log('Content script: Stopping real-time capture');

        isStreaming = false;

        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
            mediaRecorder = null;
        }

        // Disconnect audio loopback
        if (sourceNode) {
            sourceNode.disconnect();
            sourceNode = null;
        }

        if (audioContext) {
            audioContext.close();
            audioContext = null;
        }

        if (mediaStream) {
            mediaStream.getTracks().forEach(track => track.stop());
            mediaStream = null;
        }

        console.log('Content script: Audio capture stopped');
    }

    // Send transcription update to sidebar
    function updateTranscription(text) {
        chrome.runtime.sendMessage({
            action: 'updateTranscription',
            text: text
        });
    }

    // Listen for messages from the background script
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'toggle_sidebar') {
            toggleSidebar();
            sendResponse({ status: 'done' });
        } else if (message.action === 'startCapture') {
            startCapture(message.streamId);
            sendResponse({ status: 'started' });
            return true;
        } else if (message.action === 'stopCapture') {
            stopCapture();
            sendResponse({ status: 'stopped' });
        } else if (message.action === 'updateTranscription') {
            // Forward transcription to sidebar iframe
            const sidebar = document.getElementById(SIDEBAR_ID);
            if (sidebar && sidebar.contentWindow) {
                sidebar.contentWindow.postMessage({
                    action: 'updateTranscription',
                    text: message.text
                }, '*');
            }
            sendResponse({ status: 'forwarded' });
        }
        return true;
    });
})();
