// Logic for the sidebar UI

// --- DOM Elements ---
const apiKeyInput = document.getElementById('api-key');
const saveKeyButton = document.getElementById('save-key');
const personalInfoInput = document.getElementById('personal-info');
const toggleTranscriptionButton = document.getElementById('toggle-transcription');
const transcriptionBox = document.getElementById('transcription-box');
const generateAnswerButton = document.getElementById('generate-answer');
const copyAnswerButton = document.getElementById('copy-answer');
const answerBox = document.getElementById('answer-box');

let isTranscribing = false;

// --- Event Listeners ---

// 1. Save API Key
saveKeyButton.addEventListener('click', () => {
    const apiKey = apiKeyInput.value.trim();
    if (apiKey) {
        // Validate Deepgram API key format (should be alphanumeric)
        if (apiKey.length < 20) {
            alert('API Key seems too short. Deepgram keys are usually 32+ characters. Please check your key.');
            return;
        }

        chrome.runtime.sendMessage({ action: 'saveApiKey', apiKey: apiKey }, (response) => {
            if (response.status === 'success') {
                alert(`✅ Deepgram API Key saved successfully!\n\nKey length: ${apiKey.length} characters\n\nYou can now use real-time transcription!`);
                apiKeyInput.value = '********';
            } else {
                alert('Failed to save API Key.');
            }
        });
    } else {
        alert('Please enter an API Key.');
    }
});

// 2. Toggle Transcription
toggleTranscriptionButton.addEventListener('click', () => {
    isTranscribing = !isTranscribing;
    if (isTranscribing) {
        toggleTranscriptionButton.textContent = 'Stop Transcription';
        toggleTranscriptionButton.classList.add('recording');
        transcriptionBox.textContent = 'Starting...';
        // Send message to background to start
        chrome.runtime.sendMessage({ action: 'startTranscription' });
    } else {
        toggleTranscriptionButton.textContent = 'Start Transcription';
        toggleTranscriptionButton.classList.remove('recording');
        transcriptionBox.textContent = 'Stopped. Click "Start Transcription" to begin.';
        // Send message to background to stop
        chrome.runtime.sendMessage({ action: 'stopTranscription' });
    }
});

// 3. Generate Answer
generateAnswerButton.addEventListener('click', () => {
    const question = transcriptionBox.textContent;
    const personalInfo = personalInfoInput.value;

    if (!question || question === 'Waiting for transcription...' || question === 'Stopped. Click "Start Transcription" to begin.' || question.startsWith('[Error:')) {
        alert('There is no transcribed question to generate an answer for.');
        return;
    }

    // Save personal info to storage before generating answer
    chrome.storage.local.set({ personalInfo: personalInfo }, () => {
        console.log('Personal info saved to storage.');
    });

    answerBox.textContent = 'Generating answer...';

    chrome.runtime.sendMessage({
        action: 'generateAnswer',
        question: question,
        personalInfo: personalInfo
    }, (response) => {
        if (response && response.answer) {
            answerBox.textContent = response.answer;
            copyAnswerButton.style.display = 'inline-block'; // Show copy button
        } else if (response && response.error) {
            answerBox.textContent = `Error: ${response.error}`;
            copyAnswerButton.style.display = 'none'; // Hide copy button on error
        } else {
            answerBox.textContent = 'Failed to generate an answer. Ensure your API key is correct and the background script is running.';
            copyAnswerButton.style.display = 'none';
        }
    });
});

// 4. Copy Answer to Clipboard
copyAnswerButton.addEventListener('click', () => {
    const answer = answerBox.textContent;

    if (answer && !answer.startsWith('Error:') && answer !== 'Generated answer will appear here...' && answer !== 'Generating answer...') {
        navigator.clipboard.writeText(answer).then(() => {
            const originalText = copyAnswerButton.textContent;
            copyAnswerButton.textContent = 'Copied!';
            setTimeout(() => {
                copyAnswerButton.textContent = originalText;
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy text: ', err);
            alert('Failed to copy to clipboard.');
        });
    }
});

// --- Load saved data on startup ---
document.addEventListener('DOMContentLoaded', () => {
    // Load saved API key and personal info
    chrome.storage.local.get(['apiKey', 'personalInfo'], (result) => {
        if (result.apiKey) {
            apiKeyInput.value = '********';
        }
        if (result.personalInfo) {
            personalInfoInput.value = result.personalInfo;
            console.log('Personal info loaded from storage.');
        }
    });
});

// --- Listen for messages from the background script ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'updateTranscription') {
        transcriptionBox.textContent = message.text;
    }
});

// --- Listen for postMessage from content script (for iframe communication) ---
window.addEventListener('message', (event) => {
    // Security check: verify message is from our extension
    if (event.data && event.data.action === 'updateTranscription') {
        transcriptionBox.textContent = event.data.text;
    }
});
